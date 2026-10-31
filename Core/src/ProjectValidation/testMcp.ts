import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { listProjectTestRuns, readProjectTestRun, resolveTestReview, runProjectTests, selectProjectTestRunDetails, summarizeNonPassingTestCases } from "@/ProjectValidation/testRunService";
import type { TestRunScope } from "@/ProjectValidation/testRunContract";

const testScopeSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("project") }).strict(),
  z.object({ kind: z.literal("environment"), id: z.string().min(1) }).strict(),
  z.object({ kind: z.literal("domain"), id: z.string().min(1) }).strict(),
  z.object({ kind: z.literal("interface"), id: z.string().min(1) }).strict(),
]);

function textResult(payload: unknown, isError = false) {
  return { content: [{ type: "text" as const, text: JSON.stringify(payload, null, 2) }], isError };
}

function toolError(error: unknown) {
  return textResult({ error: error instanceof Error ? error.message : String(error), code: "INTERNAL_ERROR" }, true);
}

export function registerProjectValidationTestTools(server: McpServer): void {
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
