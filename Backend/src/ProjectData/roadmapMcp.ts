import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { applyProjectRoadmapPatch, listGitHubLaunchVersions, RoadmapError, readGitHubLaunchPlan, readProjectRoadmap } from "./roadmapService";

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
      description: "读取当前 Roadmap 与 Launch Plan 文档。",
      inputSchema: z.object({ projectKey: z.string().min(1).describe("项目目录 ID，例如 019-superwork") }),
    },
    async ({ projectKey }) => {
      try {
        const roadmap = await readProjectRoadmap(projectKey, { refreshTags: true });
        return result(roadmap.document);
      }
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
        await applyProjectRoadmapPatch(projectKey, patches);
        return result({ ok: true, changed: patches.map(({ op, path }) => ({ op, path })) });
      }
      catch (error) { return errorResult(error); }
    },
  );
}
