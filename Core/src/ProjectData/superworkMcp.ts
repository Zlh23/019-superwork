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
  type EntityTarget,
  type ExpectedDocumentRevision,
  type ProjectPatch,
} from "@/ProjectData/documentWriteService";

const documentKindSchema = z.enum(["project", "environment", "domain"]);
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
        currentRevision: error.currentRevision,
        action: "重新读取目标实体或项目索引，合并最新修改后重试补丁",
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
      description: "列出本机项目根目录下可读取的项目目录 ID 和显示名称。",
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
      description:
        "返回项目的 Environment、Domain、Data、Feature、Interface 标题与稳定 ID，项目图 Interface 绑定、文档 revisions 和诊断。不会返回完整 JSON 或长段详情。",
      inputSchema: z.object({ projectKey: z.string().min(1).describe("项目目录 ID，例如 019-superwork") }),
    },
    async ({ projectKey }) => {
      try {
        return textResult(await readProjectMap(projectKey));
      } catch (error) {
        return toolError(error);
      }
    },
  );

  server.registerTool(
    "read_entity",
    {
      title: "读取一个项目实体",
      description:
        "按稳定 ID 读取项目、Environment、Domain、Data、Feature 或 Interface。Domain 只返回简介与实体索引；Data、Feature、Interface 返回所选实体详情，并附带其所在文档 revision。",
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
      description:
        "按稳定 ID 修改项目文档，不提交整份 JSON。set_field 更新允许字段；set_external_environments 更新项目图中的外部调用方；set_callback_relations 更新没有对应 Interface 的双向 Domain 关系；add_domain/remove_domain 同步维护 Environment 清单与项目图；upsert_entity/remove_entity 操作 Data、Feature、Interface，Interface 绑定同步项目图。expectedRevisions 必须覆盖已存在且将被修改的文档；新 Domain 由 Environment 与项目文档 revision 保护。所有改动会一起校验并原子提交。",
      inputSchema: z.object({
        projectKey: z.string().min(1),
        expectedRevisions: z.array(z.object({
          kind: documentKindSchema,
          id: z.string().min(1),
          revision: z.string().min(1),
        })).min(1),
        changes: z.array(patchSchema).min(1).max(100),
      }),
    },
    async ({ projectKey, expectedRevisions, changes }) => {
      try {
        return textResult(await applyProjectPatch(
          projectKey,
          expectedRevisions as ExpectedDocumentRevision[],
          changes as ProjectPatch[],
        ));
      } catch (error) {
        return toolError(error);
      }
    },
  );
}
