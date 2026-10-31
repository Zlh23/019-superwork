import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { applyProjectRoadmapPatch, listGitHubLaunchVersions, RoadmapError, readGitHubLaunchPlan, readProjectRoadmap } from "@/ProjectData/roadmapService";

function result(value: unknown, isError = false) {
  return { content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }], isError };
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
      description: "读取项目 GitHub origin 上已推送的 Tags，返回 Tag、commit SHA、GitHub 页面链接和该 Tag 快照中的 Launch Plan summary（最多 12 个字符）。没有历史快照时 summary 为空字符串。Launch Plan 只将远端 Tag 作为已发布版本。",
      inputSchema: z.object({ projectKey: z.string().min(1).describe("项目目录 ID，例如 019-superwork"), refresh: z.boolean().optional() }),
    },
    async ({ projectKey, refresh }) => {
      try { return result(await listGitHubLaunchVersions(projectKey, refresh)); }
      catch (error) { return errorResult(error); }
    },
  );

  server.registerTool(
    "read_project_launch_plan",
    {
      title: "读取历史 Launch Plan",
      description: "读取指定 GitHub Tag 指向的 commit 中保存的 .Superwork/roadmap.json 快照，并返回该版本的结构化 Launch Plan（含 12 字以内的 summary）。",
      inputSchema: z.object({ projectKey: z.string().min(1), tag: z.string().min(1).max(200) }).strict(),
    },
    async ({ projectKey, tag }) => {
      try {
        const plan = await readGitHubLaunchPlan(projectKey, tag);
        return result({
          projectKey: plan.projectKey,
          tag: plan.tag,
          commit: plan.commit,
          url: plan.url,
          launchPlan: plan.launchPlan,
          hasSnapshot: plan.hasSnapshot,
          hasLaunchPlan: plan.hasLaunchPlan,
        });
      }
      catch (error) { return errorResult(error); }
    },
  );

  server.registerTool(
    "read_project_roadmap",
    {
      title: "读取 Roadmap",
      description: "读取项目 .Superwork/roadmap.json v3 结构。Roadmap 包含项目定位和带稳定 id、标题、详情、planned/in_progress/completed 状态的项目级任务；Launch Plan 含不超过 12 个字符的 summary、当前版本功能更新、前序已发布版本遗留问题的修复、执行步骤与验证证据。debugAndFixes 只记录从前序版本带入的问题，不记录本版本实施过程中临时发现并解决的调试问题。文件不存在时返回带 schemaVersion 的空结构。",
      inputSchema: z.object({ projectKey: z.string().min(1).describe("项目目录 ID，例如 019-superwork") }),
    },
    async ({ projectKey }) => {
      try {
        const roadmap = await readProjectRoadmap(projectKey);
        return result({ projectKey: roadmap.projectKey, path: roadmap.path, document: roadmap.document });
      }
      catch (error) { return errorResult(error); }
    },
  );

  server.registerTool(
    "apply_project_roadmap_patch",
    {
      title: "修改 Roadmap",
      description: "用 JSON Patch 的 add、replace、remove 操作更新 .Superwork/roadmap.json。path 使用 JSON Pointer，例如 /roadmap/purpose、/roadmap/tasks/-、/roadmap/tasks/0/status、/launchPlans/current/summary、/launchPlans/current/steps/0/completed；最多 50 项，服务端按项目串行应用，无需 revision。Roadmap 任务结构为 {id, title, details, status}，status 只能是 planned、in_progress、completed；Launch Plan 的 summary 必须在 12 个字符以内，执行事项结构为 {text, completed}。featureUpdates 记录本版本功能更新；debugAndFixes 仅记录修复前序已发布版本遗留的问题，不记录本版本开发中临时发现并解决的调试问题；steps 记录本版本执行步骤。",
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
        const updated = await applyProjectRoadmapPatch(projectKey, patches);
        return result({ projectKey: updated.projectKey, path: updated.path, applied: updated.applied });
      }
      catch (error) { return errorResult(error); }
    },
  );
}
