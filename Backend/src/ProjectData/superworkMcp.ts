import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import {
  DocumentConflictError,
  DocumentPathError,
  DocumentValidationError,
  applyProjectPatch,
  initializeProjectDocuments,
  listProjectsForMcp,
  readEntity,
  readEntityContext,
  readProjectMap,
  type ProjectMapScope,
  type EntityTarget,
  type ProjectPatch,
} from "./documentWriteService";
import { projectSearchTypes, searchProject } from "./projectSearch";
import { projectAgentService } from "./projectAgentService";

const entityTargetSchema = z.union([
  z.object({ kind: z.literal("project"), id: z.literal("project") }),
  z.object({ kind: z.literal("environment"), id: z.string().min(1) }),
  z.object({ kind: z.literal("domain"), id: z.string().min(1) }),
  z.object({ kind: z.literal("data"), domainId: z.string().min(1), id: z.string().min(1) }),
  z.object({ kind: z.literal("feature"), domainId: z.string().min(1), id: z.string().min(1) }),
  z.object({ kind: z.literal("interface"), domainId: z.string().min(1), id: z.string().min(1) }).strict(),
  z.object({ kind: z.literal("interface"), externalEnvironmentId: z.string().min(1), id: z.string().min(1) }).strict(),
]).refine(value => !("domainId" in value && "externalEnvironmentId" in value), { message: "Interface 必须只指定一个归属位置" });
const callerSchema = z.object({
  domainId: z.string().min(1).optional(),
  externalEnvironmentId: z.string().min(1).optional(),
}).strict().refine(value => Boolean(value.domainId) !== Boolean(value.externalEnvironmentId), {
  message: "每个 Interface 调用方必须且只能填写 domainId 或 externalEnvironmentId",
});
const patchSchema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("set_field"), target: entityTargetSchema, field: z.string().min(1), value: z.unknown() }),
  z.object({
    op: z.literal("set_entity_item_fields"),
    domainId: z.string().min(1),
    entityKind: z.enum(["data", "feature", "interface"]),
    entityId: z.string().min(1),
    collection: z.enum(["fields", "sections", "operations"]),
    itemKey: z.string().min(1),
    changes: z.record(z.string(), z.unknown()).refine(value => Object.keys(value).length > 0),
  }).strict(),
  z.object({
    op: z.literal("set_external_environments"),
    externalEnvironments: z.array(z.object({ id: z.string().min(1), name: z.string().min(1), interfaces: z.array(z.unknown()) }).strict()),
  }),
  z.object({
    op: z.literal("set_callback_relations"),
    callbackRelations: z.array(z.object({
      id: z.string().min(1),
      domainIds: z.tuple([z.string().min(1), z.string().min(1)]),
      callbacks: z.array(z.string().min(1)).min(1),
    }).strict()),
  }),
  z.object({
    op: z.literal("add_environment"),
    environment: z.object({
      id: z.string().min(1),
      name: z.string().min(1),
      introduction: z.string().min(1),
      dependencies: z.array(z.string()),
    }).strict(),
  }).strict(),
  z.object({ op: z.literal("remove_environment"), environmentId: z.string().min(1) }).strict(),
  z.object({ op: z.literal("move_domain"), domainId: z.string().min(1), environmentId: z.string().min(1) }).strict(),
  z.object({ op: z.literal("add_domain"), environmentId: z.string().min(1), domain: z.unknown(), accent: z.string().min(1) }),
  z.object({ op: z.literal("remove_domain"), domainId: z.string().min(1) }),
  z.object({
    op: z.literal("upsert_entity"),
    domainId: z.string().min(1),
    entityKind: z.enum(["data", "feature", "interface"]),
    entity: z.unknown(),
    interfaceBinding: z.object({
      definitionDomainId: z.string().min(1),
      callers: z.array(callerSchema),
      bidirectional: z.boolean().optional(),
    }).strict().refine(value => {
      return value.callers.length > 0;
    }, {
      message: "内部 Domain 定义的 Interface 必须声明至少一个调用方；外部 Environment 提供的 Interface 应登记在该外部 Environment 下",
    }).optional(),
  }),
  z.object({
    op: z.literal("remove_entity"),
    domainId: z.string().min(1),
    entityKind: z.enum(["data", "feature", "interface"]),
    entityId: z.string().min(1),
  }),
]);
const projectMapScopeSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("environment"), id: z.string().min(1) }).strict(),
  z.object({ kind: z.literal("domain"), id: z.string().min(1) }).strict(),
]);
const projectSearchScopeSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("environment"), id: z.string().min(1) }).strict(),
  z.object({ kind: z.literal("domain"), id: z.string().min(1) }).strict(),
]);
const projectInitializationSchema = z.object({
  projectKey: z.string().trim().min(1).max(200).describe("已存在的项目目录名"),
  name: z.string().trim().min(1).max(200),
  purposeMarkdown: z.string().trim().min(1),
  startupInstructionsMarkdown: z.string().trim().min(1),
  environments: z.array(z.object({
    id: z.string().trim().min(1).max(100),
    name: z.string().trim().min(1).max(100),
    introduction: z.string().trim().min(1),
    dependencies: z.array(z.string().trim().min(1)).max(100),
    domains: z.array(z.object({
      id: z.string().trim().min(1).max(100),
      name: z.string().trim().min(1).max(100),
      intro: z.string().trim().min(1),
      accent: z.string().regex(/^#[0-9a-f]{6}$/iu),
    }).strict()).max(100),
  }).strict()).min(1).max(50),
  externalEnvironments: z.array(z.object({ id: z.string().trim().min(1).max(100), name: z.string().trim().min(1).max(200) }).strict()).max(100).optional(),
}).strict();

function textResult(payload: unknown, isError = false) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(payload) }],
    isError,
  };
}

function toolError(error: unknown) {
  if (error instanceof DocumentConflictError) {
    return textResult(
      {
        error: error.message,
        code: error.code,
      },
      true,
    );
  }
  if (error instanceof DocumentValidationError || error instanceof DocumentPathError) {
    return textResult({ error: error.message, code: error.code }, true);
  }
  return textResult({ error: error instanceof Error ? error.message : String(error), code: "INTERNAL_ERROR" }, true);
}

export function registerSuperworkMcpTools(server: McpServer): void {
  server.registerTool(
    "initialize_project_documents",
    {
      title: "初始化 Superwork 项目文档",
      description: "为已有源码目录且尚无 .Superwork/project.json 的项目，一次性串行创建 Project、Environment、Domain 文档及空 Roadmap。Backend 会先在临时目录校验完整文档集，再原子提交；已初始化项目不会被覆盖。Data、Feature、Interface 可在初始化后通过 apply_project_patch 添加。",
      inputSchema: projectInitializationSchema,
    },
    async (input) => {
      try {
        return textResult(await initializeProjectDocuments(input));
      } catch (error) {
        return toolError(error);
      }
    },
  );

  server.registerTool(
    "list_projects",
    {
      title: "列出 Superwork 项目",
      description: "列出可用项目 ID 与名称。",
      inputSchema: z.object({}),
    },
    async () => {
      try {
        const projects = await listProjectsForMcp();
        return textResult({ projects });
      } catch (error) {
        return toolError(error);
      }
    },
  );

  server.registerTool(
    "read_project_map",
    {
      title: "读取项目索引",
      description: "读取项目索引；scope 限定范围。诊断明细和接口图按需返回。",
      inputSchema: z.object({
        projectKey: z.string().min(1).describe("项目目录 ID，例如 019-superwork"),
        scope: projectMapScopeSchema.optional(),
        includeGraph: z.boolean().optional(),
        includeDiagnostics: z.boolean().optional(),
      }).strict(),
    },
    async ({ projectKey, scope, includeGraph, includeDiagnostics }) => {
      try {
        return textResult(await readProjectMap(projectKey, {
          scope: scope as ProjectMapScope | undefined,
          includeGraph: includeGraph === true,
          includeDiagnostics: includeDiagnostics === true,
        }));
      } catch (error) {
        return toolError(error);
      }
    },
  );

  server.registerTool(
    "read_entity",
    {
      title: "读取一个项目实体",
      description: "按 ID 读取项目实体；includeContext 可附带相关接口绑定和诊断。",
      inputSchema: z.object({
        projectKey: z.string().min(1),
        target: entityTargetSchema,
        includeContext: z.boolean().optional(),
      }).strict(),
    },
    async ({ projectKey, target, includeContext }) => {
      try {
        if (includeContext) {
          const response = await readEntityContext(projectKey, target as EntityTarget);
          return textResult({ entity: response.entity, context: response.context });
        }
        const response = await readEntity(projectKey, target as EntityTarget);
        return textResult({ entity: response.entity });
      } catch (error) {
        return toolError(error);
      }
    },
  );

  server.registerTool(
    "send_project_agent_message",
    {
      title: "委派任务给项目 Agent",
      description: "把主对话中的当前 Plan 任务发送到该任务专属的持久 Codex CLI thread，并等待该轮答复。thread 按 projectKey 和 taskId 隔离。",
      inputSchema: z.object({
        projectKey: z.string().min(1).max(200).describe("项目目录 ID，例如 019-superwork"),
        taskId: z.string().min(1).max(200).describe("当前 Plan 任务的稳定 ID"),
        message: z.string().trim().min(1).max(20_000).describe("交给该项目 Agent 的任务与必要上下文"),
      }).strict(),
    },
    async ({ projectKey, taskId, message }) => {
      try {
        return textResult(await projectAgentService.sendMessage(projectKey, taskId, message));
      } catch (error) {
        return toolError(error);
      }
    },
  );

  server.registerTool(
    "apply_project_patch",
    {
      title: "应用项目文档补丁",
      description: "批量补丁项目文档；Backend 校验、原子写入并同步接口绑定。",
      inputSchema: z.object({
        projectKey: z.string().min(1),
        changes: z.array(patchSchema).min(1).max(100),
      }).strict(),
    },
    async ({ projectKey, changes }) => {
      try {
        const result = await applyProjectPatch(
          projectKey,
          changes as ProjectPatch[],
        );
        return textResult({
          ok: true,
          changed: result.updated,
          operations: result.applied.length,
          diagnostics: { errors: result.diagnostics.errors.length, warnings: result.diagnostics.warnings.length },
        });
      } catch (error) {
        return toolError(error);
      }
    },
  );

  server.registerTool(
    "search_project",
    {
      title: "搜索项目文档",
      description: "以关键词和语义检索项目文档及计划；范围可筛选，返回有限摘录。源码正文按需读取，搜索不请求 GitHub。",
      inputSchema: z.object({
        projectKey: z.string().min(1).describe("项目目录 ID，例如 019-superwork"),
        query: z.string().trim().min(1).max(500).describe("中文或英文自然语言、实体 ID、方法名或源码路径，最多 500 字符"),
        types: z.array(z.enum(projectSearchTypes)).max(projectSearchTypes.length).optional().describe("可选实体类型过滤"),
        scope: projectSearchScopeSchema.optional().describe("可选的 Environment 或 Domain 范围"),
        planScope: z.enum(["all", "roadmap", "current", "published"]).optional().describe("计划范围；published 只查本地已有 Tag Roadmap 快照"),
        limit: z.number().int().min(1).max(20).default(8).describe("返回条数，默认 8，最多 20"),
      }).strict(),
    },
    async (request) => {
      try {
        return textResult(await searchProject(request));
      } catch (error) {
        return toolError(error);
      }
    },
  );


}
