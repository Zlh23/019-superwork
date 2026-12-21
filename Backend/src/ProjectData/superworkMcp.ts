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
  readProjectTests,
  type ProjectMapScope,
  type EntityTarget,
  type ProjectPatch,
} from "./documentWriteService";
import { readTaskContext, recordedRelations } from "./agentContext";
import { loadSuperworkProject } from "./localWorkspaceData";
import { readProjectRoadmap, RoadmapError } from "./roadmapService";
import { decisionSources, findProjectWork, projectSearchTypes, searchProject } from "./projectSearch";

const entityTargetSchema = z.union([
  z.object({ kind: z.literal("project"), id: z.literal("project") }),
  z.object({ kind: z.literal("test"), id: z.string().min(1) }),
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
const deploymentConfigSchema = z.object({
  id: z.string().trim().min(1).max(100),
  name: z.string().trim().min(1).max(200),
  platform: z.string().trim().min(1).max(100),
  architecture: z.string().trim().min(1).max(100),
  runtimeRequirements: z.array(z.string().trim().min(1)).max(100),
  setupMarkdown: z.string(),
  launchMarkdown: z.string(),
}).strict();
const patchSchema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("set_field"), target: entityTargetSchema, field: z.string().min(1), value: z.unknown().describe("字段值；传 null 会移除该字段") }),
  z.object({ op: z.literal("replace_test_catalog"), testCatalog: z.object({
    features: z.array(z.unknown()).optional(), interfaces: z.array(z.unknown()), domains: z.array(z.unknown()), environments: z.array(z.unknown()), project: z.array(z.unknown()),
  }).strict() }).strict(),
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
      deploymentConfigs: z.array(deploymentConfigSchema).max(100),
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
    deploymentConfigs: z.array(deploymentConfigSchema).max(100),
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
  if (error instanceof RoadmapError || error instanceof DocumentConflictError) {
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
  const projectKeySchema = z.string().min(1);
  const id = z.string().min(1);
  server.registerTool("read_task_context", {
    title: "读取任务上下文",
    description: "按 ID 读取任务、里程碑状态和关联 ID。按需展开文档、测试或验收证据。",
    inputSchema: z.object({ projectKey: projectKeySchema, taskId: id, include: z.array(z.enum(["documents", "tests", "evidence"])).max(3).optional() }).strict(),
  }, async ({ projectKey, taskId, include }) => {
    try { return textResult(await readTaskContext(projectKey, taskId, include)); }
    catch (error) { return toolError(error); }
  });

  server.registerTool("find_project_work", {
    title: "定位项目任务",
    description: "按请求描述定位当前 Plan 的任务、所属里程碑状态及相关项目文档。已知任务 ID 请直接读取任务上下文。",
    inputSchema: z.object({ projectKey: projectKeySchema, query: z.string().trim().min(1).max(500) }).strict(),
  }, async ({ projectKey, query }) => {
    try { return textResult(await findProjectWork(projectKey, query)); }
    catch (error) { return toolError(error); }
  });

  server.registerTool("read_document_relations", {
    title: "查询文档关系",
    description: "查询显式任务引用和接口调用方向。Feature 的绑定仅表示所属 Domain 的关系。depth 为查询跳数，默认 1。",
    inputSchema: z.object({ projectKey: projectKeySchema, depth: z.number().int().min(1).max(5).default(1),
      target: z.union([
        z.object({ kind: z.literal("domain"), id }).strict(),
        z.object({ kind: z.enum(["feature", "interface"]), domainId: id, id }).strict(),
        z.object({ kind: z.literal("interface"), externalEnvironmentId: id, id }).strict(),
      ]),
    }).strict(),
  }, async ({ projectKey, target, depth }) => {
    try {
      const snapshot = await loadSuperworkProject({ projectName: projectKey, includeSourceLineCounts: false });
      const { document } = await readProjectRoadmap(projectKey, { localOnly: true });
      return textResult(recordedRelations(snapshot, document, target, depth));
    } catch (error) { return toolError(error); }
  });

  server.registerTool("query_decision_sources", {
    title: "查证设计决策",
    description: "按问题关键词或实体 ID 查当前文档和本地版本计划原文。区分提议、历史决定和当前约定，缺少理由时明确说明。",
    inputSchema: z.object({ projectKey: projectKeySchema, query: z.string().trim().min(1).max(500),
      offset: z.number().int().min(0).default(0), limit: z.number().int().min(1).max(20).default(5) }).strict(),
  }, async ({ projectKey, query, offset, limit }) => {
    try { return textResult(await decisionSources(projectKey, query, offset, limit)); }
    catch (error) { return toolError(error); }
  });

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
      description: "读取项目、Environment、Domain 与实体 ID 索引；默认不含测试目录和关系图。scope 可限定 Environment 或 Domain；测试目录、关系图及诊断明细通过显式选项请求。",
      inputSchema: z.object({
        projectKey: z.string().min(1).describe("项目目录 ID，例如 019-superwork"),
        scope: projectMapScopeSchema.optional(),
        includeGraph: z.boolean().optional(),
        includeDiagnostics: z.boolean().optional(),
        includeTestCatalog: z.boolean().optional(),
      }).strict(),
    },
    async ({ projectKey, scope, includeGraph, includeDiagnostics, includeTestCatalog }) => {
      try {
        return textResult(await readProjectMap(projectKey, {
          scope: scope as ProjectMapScope | undefined,
          includeGraph: includeGraph === true,
          includeDiagnostics: includeDiagnostics === true,
          includeTestCatalog: includeTestCatalog === true,
        }));
      } catch (error) {
        return toolError(error);
      }
    },
  );

  server.registerTool(
    "read_project_tests",
    {
      title: "分页读取项目测试条目",
      description: "按 ID 在 read_entity 中读取单条测试；此工具可按 Environment、Domain、Interface 或目录分组筛选并分页列出测试条目。",
      inputSchema: z.object({
        projectKey: z.string().min(1),
        group: z.enum(["features", "interfaces", "domains", "environments", "project"]).optional(),
        environmentId: z.string().min(1).optional(),
        domainId: z.string().min(1).optional(),
        interfaceId: z.string().min(1).optional(),
        offset: z.number().int().min(0).optional(),
        limit: z.number().int().min(1).max(100).optional(),
      }).strict(),
    },
    async ({ projectKey, ...options }) => {
      try { return textResult(await readProjectTests(projectKey, options)); }
      catch (error) { return toolError(error); }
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
