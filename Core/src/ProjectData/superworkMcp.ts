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
import { listProjectTestRuns, readProjectTestRun, resolveTestReview, runProjectTests, selectProjectTestRunDetails, summarizeNonPassingTestCases } from "@/ProjectValidation/testRunService";
import type { TestRunScope } from "@/ProjectValidation/testRunContract";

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
const testScopeSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("project") }).strict(),
  z.object({ kind: z.literal("environment"), id: z.string().min(1) }).strict(),
  z.object({ kind: z.literal("domain"), id: z.string().min(1) }).strict(),
  z.object({ kind: z.literal("interface"), id: z.string().min(1) }).strict(),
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

  server.registerTool(
    "run_project_tests",
    {
      title: "按项目层级运行测试",
      description: "直接运行本机 019 Superwork 的测试包。Project 运行全部测试；Environment、Domain、Interface 按稳定 ID 选择已登记的测试文件。返回三态汇总和至多 5 个未通过用例预览；使用 read_project_test_run 按用例读取证据。",
      inputSchema: z.object({ projectKey: z.string().min(1), target: testScopeSchema }).strict(),
    },
    async ({ projectKey, target }) => {
      try {
        const report = await runProjectTests(projectKey, target as TestRunScope);
        return textResult({
          runId: report.runId,
          projectKey: report.projectKey,
          scope: report.scope,
          commit: report.commit,
          state: report.state,
          complete: report.complete,
          startedAt: report.startedAt,
          finishedAt: report.finishedAt,
          summary: report.summary,
          ...summarizeNonPassingTestCases(report.cases),
          detailTool: "read_project_test_run",
        });
      } catch (error) { return toolError(error); }
    },
  );

  server.registerTool(
    "list_project_test_runs",
    {
      title: "列出项目测试运行",
      description: "读取最近测试运行摘要；每项包含三态数量、commit、完整性和运行时间。",
      inputSchema: z.object({ projectKey: z.string().min(1), limit: z.number().int().min(1).max(100).optional() }).strict(),
    },
    async ({ projectKey, limit }) => {
      try { return textResult({ runs: await listProjectTestRuns(projectKey, limit ?? 10) }); }
      catch (error) { return toolError(error); }
    },
  );

  server.registerTool(
    "read_project_test_run",
    {
      title: "读取测试运行详情",
      description: "默认分页返回至多 5 个用例，输出限长并省略原始事件；可用 testId 读取单项。只有指定 testId 并设置 includeRaw=true 时才返回完整输出与事件。",
      inputSchema: z.object({
        projectKey: z.string().min(1), runId: z.string().min(16), testId: z.string().min(1).optional(),
        offset: z.number().int().min(0).optional(), limit: z.number().int().min(1).max(50).optional(), includeRaw: z.boolean().optional(),
      }).strict().refine(value => value.includeRaw !== true || Boolean(value.testId), { message: "读取原始输出时必须指定 testId" }),
    },
    async ({ projectKey, runId, testId, offset, limit, includeRaw }) => {
      try {
        const report = await readProjectTestRun(projectKey, runId);
        return textResult(selectProjectTestRunDetails(report, { testId, offset, limit, includeRaw }));
      }
      catch (error) { return toolError(error); }
    },
  );

  server.registerTool(
    "resolve_test_review",
    {
      title: "提交测试语义审查结论",
      description: "为 requiresReview 测试项提交带理由与证据的结论。",
      inputSchema: z.object({
        projectKey: z.string().min(1), runId: z.string().min(16), testId: z.string().min(1),
        decision: z.enum(["accepted", "rejected"]), rationale: z.string().min(1), evidence: z.string().min(1),
      }).strict(),
    },
    async input => {
      try {
        const testCase = await resolveTestReview(input);
        return textResult({ testCase: { testId: testCase.testId, state: testCase.state, review: testCase.review } });
      }
      catch (error) { return toolError(error); }
    },
  );
}
