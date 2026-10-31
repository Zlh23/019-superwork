import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import {
  DocumentConflictError,
  DocumentPathError,
  DocumentValidationError,
  applyProjectPatch,
  listProjectsForMcp,
  readEntity,
  readProjectMap,
  type ProjectMapScope,
  type EntityTarget,
  type ProjectPatch,
} from "@/ProjectData/documentWriteService";

const entityTargetSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("project"), id: z.literal("project") }),
  z.object({ kind: z.literal("environment"), id: z.string().min(1) }),
  z.object({ kind: z.literal("domain"), id: z.string().min(1) }),
  z.object({ kind: z.literal("data"), domainId: z.string().min(1), id: z.string().min(1) }),
  z.object({ kind: z.literal("feature"), domainId: z.string().min(1), id: z.string().min(1) }),
  z.object({ kind: z.literal("interface"), domainId: z.string().min(1), id: z.string().min(1) }),
]);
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
    externalEnvironments: z.array(z.object({ id: z.string().min(1), name: z.string().min(1) }).strict()),
  }),
  z.object({
    op: z.literal("set_callback_relations"),
    callbackRelations: z.array(z.object({
      id: z.string().min(1),
      domainIds: z.tuple([z.string().min(1), z.string().min(1)]),
      callbacks: z.array(z.string().min(1)).min(1),
    }).strict()),
  }),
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

function textResult(payload: unknown, isError = false) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(payload, null, 2) }],
    isError,
  };
}

function toolError(error: unknown) {
  if (error instanceof DocumentConflictError) {
    return textResult(
      {
        error: error.message,
        code: error.code,
        action: "文件在提交期间被外部修改；重新读取目标实体后重新生成补丁",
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
    "list_projects",
    {
      title: "列出 Superwork 项目",
      description: "列出项目目录 ID 与显示名称。",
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
      description: "默认只返回 Environment/Domain 名称与诊断；scope 才展开目标实体索引，includeGraph=true 才返回关系图。",
      inputSchema: z.object({
        projectKey: z.string().min(1).describe("项目目录 ID，例如 019-superwork"),
        scope: projectMapScopeSchema.optional(),
        includeGraph: z.boolean().optional(),
      }).strict(),
    },
    async ({ projectKey, scope, includeGraph }) => {
      try {
        return textResult(await readProjectMap(projectKey, { scope: scope as ProjectMapScope | undefined, includeGraph: includeGraph === true }));
      } catch (error) {
        return toolError(error);
      }
    },
  );

  server.registerTool(
    "read_entity",
    {
      title: "读取一个项目实体",
      description: "按稳定 ID 读取指定项目实体。",
      inputSchema: z.object({
        projectKey: z.string().min(1),
        target: entityTargetSchema,
      }),
    },
    async ({ projectKey, target }) => {
      try {
        return textResult(await readEntity(projectKey, target as EntityTarget));
      } catch (error) {
        return toolError(error);
      }
    },
  );

  server.registerTool(
    "apply_project_patch",
    {
      title: "应用项目文档补丁",
      description: "按稳定 ID 提交局部文档补丁；Core 校验并原子提交，且同步 Interface 图绑定。",
      inputSchema: z.object({
        projectKey: z.string().min(1),
        changes: z.array(patchSchema).min(1).max(100),
      }).strict(),
    },
    async ({ projectKey, changes }) => {
      try {
        return textResult(await applyProjectPatch(
          projectKey,
          changes as ProjectPatch[],
        ));
      } catch (error) {
        return toolError(error);
      }
    },
  );


}
