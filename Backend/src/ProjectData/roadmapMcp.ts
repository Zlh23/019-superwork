import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { applyProjectRoadmapPatch, listGitHubLaunchVersions, publishProjectRelease, RoadmapError, readGitHubLaunchPlan, readProjectRoadmap, readProjectMilestone, readProjectTask, listProjectRoadmapTasks } from "./roadmapService";
import { projectMilestoneSchema, launchPlanTaskSchema } from "./roadmapContract";
import { runAcceptanceGate, runProjectTests } from "../ProjectValidation/testRunService";
import type { TestRunReport } from "../ProjectValidation/testRunContract";
import { resolveProjectDirectory } from "./localWorkspaceData";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const projectsSavingCheckpoint = new Set<string>();

export async function completeTaskWithTestReport(projectKey: string, taskId: string, report: TestRunReport) {
  const { document } = await readProjectRoadmap(projectKey, { localOnly: true });
  const task = document.launchPlans.current.tasks.find(item => item.id === taskId);
  if (!task) throw new RoadmapError(`找不到任务：${taskId}`, "NOT_FOUND");
  if (task.status === "completed") throw new RoadmapError("任务已完成");
  if (report.scope.kind !== "task" || report.scope.id !== taskId) throw new RoadmapError("测试报告范围与当前任务不一致");
  if (!report.complete || report.state !== "passed" || report.summary.total < 1
    || report.summary.passed !== report.summary.total || report.summary.failed || report.summary.review || report.summary.untested) {
    throw new RoadmapError("任务测试未全部通过，任务保持未完成");
  }
  await applyProjectRoadmapPatch(projectKey, [
    { op: "set_task_status", taskId, status: "completed" },
  ], { allowTaskCompletion: true, taskCompletionEvidence: `任务测试全部通过。Run ID ${report.runId}` });
  return { taskId, status: "completed" as const, runId: report.runId, summary: report.summary };
}

const taskFieldsSchema = launchPlanTaskSchema.omit({ id: true }).partial().strict().refine(value => Object.keys(value).length > 0, "fields 不能为空");
const milestoneFieldsSchema = projectMilestoneSchema.omit({ id: true }).partial().strict().refine(value => Object.keys(value).length > 0, "fields 不能为空");
const roadmapEntityOperationSchema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("add_task"), task: launchPlanTaskSchema }).strict(),
  z.object({ op: z.literal("reorder_tasks"), taskIds: z.array(z.string().min(1)).min(1) }).strict(),
  z.object({ op: z.literal("update_task"), taskId: z.string().min(1), fields: taskFieldsSchema }).strict(),
  z.object({ op: z.literal("set_task_status"), taskId: z.string().min(1), status: z.enum(["planned", "in_progress", "completed"]) }).strict(),
  z.object({ op: z.literal("append_task_evidence"), taskId: z.string().min(1), evidence: z.array(z.string().min(1)).min(1) }).strict(),
  z.object({ op: z.literal("merge_tasks"), sourceTaskIds: z.array(z.string().min(1)).min(2), targetTask: launchPlanTaskSchema }).strict(),
  z.object({ op: z.literal("remove_task"), taskId: z.string().min(1) }).strict(),
  z.object({ op: z.literal("add_milestone"), milestone: projectMilestoneSchema }).strict(),
  z.object({ op: z.literal("update_milestone"), milestoneId: z.string().min(1), fields: milestoneFieldsSchema }).strict(),
  z.object({ op: z.literal("remove_milestone"), milestoneId: z.string().min(1) }).strict(),
]);

function result(value: unknown, isError = false) {
  return { content: [{ type: "text" as const, text: JSON.stringify(value) }], isError };
}

function errorResult(error: unknown) {
  if (error instanceof RoadmapError) return result({ error: error.message, code: error.code }, true);
  return result({ error: error instanceof Error ? error.message : String(error), code: "INTERNAL_ERROR" }, true);
}

export function registerProjectRoadmapMcpTools(server: McpServer): void {
  server.registerTool("publish_project_release", {
    title: "发布当前版本",
    description: "用户要求发布时，验收当前本地候选提交并推送当前 Plan 的 GitHub Tag。远端核对通过后推进本地小版本并清理已归档的完成记录。",
    inputSchema: z.object({ projectKey: z.string().min(1) }).strict(),
  }, async ({ projectKey }) => {
    if (projectsSavingCheckpoint.has(projectKey)) return errorResult(new RoadmapError("项目正在执行 Git 保存操作"));
    projectsSavingCheckpoint.add(projectKey);
    try { return result(await publishProjectRelease(projectKey)); }
    catch (error) { return errorResult(error); }
    finally { projectsSavingCheckpoint.delete(projectKey); }
  });
  server.registerTool(
    "complete_project_milestone",
    {
      title: "测试并保存已完成里程碑",
      description: "关联任务完成且 Domain 本机测试通过后，将项目工作区改动以里程碑名称提交，并推送核对 GitHub 存档点。",
      inputSchema: z.object({ projectKey: z.string().min(1), milestoneId: z.string().min(1) }).strict(),
    },
    async ({ projectKey, milestoneId }) => {
      if (projectsSavingCheckpoint.has(projectKey)) return errorResult(new RoadmapError("项目正在保存里程碑存档点"));
      projectsSavingCheckpoint.add(projectKey);
      let previousStatus: "current" | "planned" | "paused" | undefined;
      let createdCommit = "";
      let projectDir = "";
      try {
        const { document } = await readProjectRoadmap(projectKey, { localOnly: true });
        const milestone = document.roadmap.milestones.find(item => item.id === milestoneId);
        if (!milestone) throw new RoadmapError(`找不到里程碑：${milestoneId}`, "NOT_FOUND");
        if (milestone.status === "completed") throw new RoadmapError("里程碑已完成，返工后可再次保存");
        const tasks = document.launchPlans.current.tasks.filter(task => task.milestoneIds.includes(milestoneId));
        if (!tasks.length || tasks.some(task => task.status !== "completed")) throw new RoadmapError("必须先完成里程碑的所有任务");
        projectDir = await resolveProjectDirectory(projectKey);
        const branch = (await execFileAsync("git", ["branch", "--show-current"], { cwd: projectDir })).stdout.trim();
        if (!branch) throw new RoadmapError("无法确定当前 Git 分支");
        const report = await runAcceptanceGate(projectKey, { kind: "milestone", id: milestoneId });
        if (report.state !== "passed") {
          return result({ error: "里程碑本机验收未全部通过", runId: report.runId, summary: report.summary }, true);
        }
        await applyProjectRoadmapPatch(projectKey, [
          { op: "update_milestone", milestoneId, fields: { status: "completed" } },
        ], { allowCompletion: true, completionEvidence: `里程碑本机验收通过。Run ID ${report.runId}` });
        previousStatus = milestone.status;
        await execFileAsync("git", ["add", "-A", "--", "."], { cwd: projectDir });
        await execFileAsync("git", ["commit", "-m", milestone.title], { cwd: projectDir });
        const commit = (await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: projectDir })).stdout.trim();
        createdCommit = commit;
        await execFileAsync("git", ["push", "--no-follow-tags", "origin", `HEAD:refs/heads/${branch}`], { cwd: projectDir });
        const remote = (await execFileAsync("git", ["ls-remote", "--exit-code", "origin", `refs/heads/${branch}`], { cwd: projectDir })).stdout.trim().split(/\s+/u)[0];
        if (remote !== commit) throw new RoadmapError("GitHub 分支未指向本次里程碑提交");
        return result({ milestoneId, status: "completed", runId: report.runId, summary: report.summary, commit, branch });
      } catch (error) {
        const rollbackErrors = [];
        if (createdCommit && projectDir) {
          try {
            const head = (await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: projectDir })).stdout.trim();
            if (head === createdCommit) await execFileAsync("git", ["reset", "--soft", "HEAD^"], { cwd: projectDir });
          } catch (rollbackError) { rollbackErrors.push(rollbackError instanceof Error ? rollbackError.message : String(rollbackError)); }
        }
        if (previousStatus && projectDir) {
          try {
            await applyProjectRoadmapPatch(projectKey, [{ op: "update_milestone", milestoneId, fields: { status: previousStatus } }]);
            await execFileAsync("git", ["add", "--", ".Superwork/roadmap.json"], { cwd: projectDir });
          } catch (rollbackError) { rollbackErrors.push(rollbackError instanceof Error ? rollbackError.message : String(rollbackError)); }
        }
        return errorResult(rollbackErrors.length
          ? new Error(`${error instanceof Error ? error.message : String(error)}；恢复未完成状态失败：${rollbackErrors.join("；")}`)
          : error);
      } finally {
        projectsSavingCheckpoint.delete(projectKey);
      }
    },
  );
  server.registerTool(
    "complete_project_task",
    {
      title: "测试并完成任务",
      description: "运行任务登记的测试范围；仅所有测试通过时才写入 completed，并保存测试 Run ID。失败、待复核、未测试或无测试范围都会阻止完成。",
      inputSchema: z.object({ projectKey: z.string().min(1), taskId: z.string().min(1) }).strict(),
    },
    async ({ projectKey, taskId }) => {
      if (projectsSavingCheckpoint.has(projectKey)) return errorResult(new RoadmapError("项目正在执行另一个完成或保存操作"));
      projectsSavingCheckpoint.add(projectKey);
      try {
        const { document } = await readProjectRoadmap(projectKey, { localOnly: true });
        const task = document.launchPlans.current.tasks.find(item => item.id === taskId);
        if (!task) throw new RoadmapError(`找不到任务：${taskId}`, "NOT_FOUND");
        if (task.status === "completed") throw new RoadmapError("任务已完成");
        if (!task.testTargets.length) throw new RoadmapError("任务没有登记测试范围，不能完成");
        let report;
        try { report = await runProjectTests(projectKey, { kind: "task", id: taskId }); }
        catch (error) { throw new RoadmapError(`任务测试未能完成，任务保持未完成：${error instanceof Error ? error.message : String(error)}`); }
        try { return result(await completeTaskWithTestReport(projectKey, taskId, report)); }
        catch (error) { return result({ error: error instanceof Error ? error.message : String(error), taskId, status: task.status, runId: report.runId, state: report.state, summary: report.summary }, true); }
      } catch (error) { return errorResult(error); }
      finally { projectsSavingCheckpoint.delete(projectKey); }
    },
  );
  server.registerTool(
    "list_project_launch_versions",
    {
      title: "列出 Launch Plan 版本",
      description: "列出已发布 Tags 与 Launch Plan 概述；结果缓存在 Frontend 进程内存，refresh=true 强制更新。",
      inputSchema: z.object({ projectKey: z.string().min(1).describe("项目目录 ID，例如 019-superwork"), refresh: z.boolean().optional() }),
    },
    async ({ projectKey, refresh }) => {
      try {
        const data = await listGitHubLaunchVersions(projectKey, refresh);
        return result({ versions: data.versions });
      }
      catch (error) { return errorResult(error); }
    },
  );

  server.registerTool(
    "read_project_launch_plan",
    {
      title: "读取历史 Launch Plan",
      description: "读取指定 Tag 的 Launch Plan 快照。",
      inputSchema: z.object({ projectKey: z.string().min(1), tag: z.string().min(1).max(200) }).strict(),
    },
    async ({ projectKey, tag }) => {
      try {
        const plan = await readGitHubLaunchPlan(projectKey, tag);
        return result({
          tag: plan.tag,
          commit: plan.commit,
          plan: plan.launchPlan,
        });
      }
      catch (error) { return errorResult(error); }
    },
  );

  server.registerTool(
    "read_project_roadmap",
    {
      title: "读取 Roadmap",
      description: "默认返回里程碑和任务状态索引，不含完整任务正文及验收证据；includeFull=true 显式读取完整文档。单项请使用 read_project_milestone/read_project_task。",
      inputSchema: z.object({ projectKey: z.string().min(1).describe("项目目录 ID，例如 019-superwork"), includeFull: z.boolean().optional() }).strict(),
    },
    async ({ projectKey, includeFull }) => {
      try {
        const roadmap = await readProjectRoadmap(projectKey);
        const document = roadmap.document;
        return result(includeFull ? document : {
          projectKey,
          milestones: document.roadmap.milestones.map(({ id, title, status }) => ({ id, title, status })),
          current: {
            tag: document.launchPlans.current.tag,
            summary: document.launchPlans.current.summary,
            milestoneIds: document.launchPlans.current.milestoneIds,
            tasks: document.launchPlans.current.tasks.map(({ id, title, status, milestoneIds }) => ({ id, title, status, milestoneIds })),
          },
        });
      }
      catch (error) { return errorResult(error); }
    },
  );

  server.registerTool(
    "read_project_milestone",
    {
      title: "读取单个路线图里程碑",
      description: "按稳定里程碑 ID 返回一个里程碑及其正文。",
      inputSchema: z.object({ projectKey: z.string().min(1), milestoneId: z.string().min(1) }).strict(),
    },
    async ({ projectKey, milestoneId }) => {
      try { return result(await readProjectMilestone(projectKey, milestoneId)); }
      catch (error) { return errorResult(error); }
    },
  );

  server.registerTool(
    "read_project_task",
    {
      title: "读取单个路线图任务",
      description: "按稳定任务 ID 读取任务。默认省略历史验收证据；可选择摘要或分页读取证据。",
      inputSchema: z.object({
        projectKey: z.string().min(1), taskId: z.string().min(1),
        evidence: z.enum(["omit", "summary", "full", "page"]).optional(),
        evidenceOffset: z.number().int().min(0).optional(), evidenceLimit: z.number().int().min(1).max(100).optional(),
      }).strict(),
    },
    async ({ projectKey, taskId, evidence, evidenceOffset, evidenceLimit }) => {
      try { return result(await readProjectTask(projectKey, taskId, { evidence, evidenceOffset, evidenceLimit })); }
      catch (error) { return errorResult(error); }
    },
  );

  server.registerTool(
    "list_project_tasks",
    {
      title: "筛选和分页读取路线图任务",
      description: "可按里程碑筛选并分页读取任务；验收证据默认省略。",
      inputSchema: z.object({
        projectKey: z.string().min(1), milestoneId: z.string().min(1).optional(),
        offset: z.number().int().min(0).optional(), limit: z.number().int().min(1).max(100).optional(),
        evidence: z.enum(["omit", "summary", "full", "page"]).optional(),
        evidenceOffset: z.number().int().min(0).optional(), evidenceLimit: z.number().int().min(1).max(100).optional(),
      }).strict(),
    },
    async ({ projectKey, ...options }) => {
      try { return result(await listProjectRoadmapTasks(projectKey, options)); }
      catch (error) { return errorResult(error); }
    },
  );

  server.registerTool(
    "apply_project_roadmap_changes",
    {
      title: "按 ID 原子修改路线图",
      description: "按稳定实体 ID 批量修改任务和里程碑。整批操作先在内存应用并通过完整结构和引用校验，再原子写入；返回变更 ID 与字段摘要。",
      inputSchema: z.object({ projectKey: z.string().min(1), changes: z.array(roadmapEntityOperationSchema).min(1).max(100) }).strict(),
    },
    async ({ projectKey, changes }) => {
      if (projectsSavingCheckpoint.has(projectKey)) return errorResult(new RoadmapError("项目正在执行完成或保存操作"));
      try { return result(await applyProjectRoadmapPatch(projectKey, changes)); }
      catch (error) { return errorResult(error); }
    },
  );

  server.registerTool(
    "apply_project_roadmap_patch",
    {
      title: "修改 Roadmap",
      description: "用 JSON Patch 批量修改当前 Roadmap；返回变更路径，不回显补丁值。",
      inputSchema: z.object({
        projectKey: z.string().min(1),
        patches: z.array(z.discriminatedUnion("op", [
          z.object({ op: z.literal("add"), path: z.string(), value: z.unknown() }).strict(),
          z.object({ op: z.literal("replace"), path: z.string(), value: z.unknown() }).strict(),
          z.object({ op: z.literal("remove"), path: z.string() }).strict(),
        ])).min(1).max(50),
      }).strict(),
    },
    async ({ projectKey, patches }) => {
      if (projectsSavingCheckpoint.has(projectKey)) return errorResult(new RoadmapError("项目正在执行完成或保存操作"));
      try {
        return result(await applyProjectRoadmapPatch(projectKey, patches));
      }
      catch (error) { return errorResult(error); }
    },
  );
}
