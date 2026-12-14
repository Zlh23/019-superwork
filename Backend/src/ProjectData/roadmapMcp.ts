import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { applyProjectRoadmapPatch, listGitHubLaunchVersions, RoadmapError, readGitHubLaunchPlan, readProjectRoadmap, readProjectMilestone, readProjectTask, listProjectRoadmapTasks } from "./roadmapService";
import { projectMilestoneSchema, launchPlanTaskSchema } from "./roadmapContract";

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
      try {
        return result(await applyProjectRoadmapPatch(projectKey, patches));
      }
      catch (error) { return errorResult(error); }
    },
  );
}
