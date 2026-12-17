import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { discoverSuites, observationInput } from "./acceptance";
import { recordObservation, testScopeIds, listProjectTestRuns, readCurrentProjectTestStatus, readProjectTestRun, resolveTestReview, runProjectTests, selectCurrentTestStatus, selectProjectTestRunDetails, summarizeNonPassingTestCases } from "./testRunService";
import { reportScopeSchema } from "./testRunContract";
import { resolveProjectDirectory, loadSuperworkProject } from "../ProjectData/localWorkspaceData";

const testScopeSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("project") }).strict(),
  z.object({ kind: z.literal("environment"), id: z.string().min(1) }).strict(),
  z.object({ kind: z.literal("domain"), id: z.string().min(1) }).strict(),
  z.object({ kind: z.literal("interface"), id: z.string().min(1) }).strict(),
]);

function textResult(payload: unknown, isError = false) {
  return { content: [{ type: "text" as const, text: JSON.stringify(payload) }], isError };
}

function toolError(error: unknown) {
  return textResult({ error: error instanceof Error ? error.message : String(error), code: "INTERNAL_ERROR" }, true);
}

export function registerProjectValidationTestTools(server: McpServer): void {
  server.registerTool("discover_test_suites", {
    description: "只读发现项目根和 Environment 的 npm test 入口，不执行、不自动登记。",
    inputSchema: z.object({ projectKey: z.string().min(1) }).strict(),
  }, async ({ projectKey }) => {
    try {
      const root = await resolveProjectDirectory(projectKey);
      return textResult({ candidates: await discoverSuites(root, await loadSuperworkProject({ root, includeSourceLineCounts: false })) });
    } catch (error) { return toolError(error); }
  });
  server.registerTool("record_acceptance_observation", {
    description: "记录实际人工、Agent 操作或设备验证。先读当前状态，传入验证时的 sourceRevision、环境、实测和证据定位。不会修改自动报告。",
    inputSchema: observationInput,
  }, async input => {
    try { return textResult(await recordObservation(input)); }
    catch (error) { return toolError(error); }
  });
  server.registerTool(
    "read_current_project_test_status",
    {
      title: "读取当前测试状态",
      description: "从项目 .Superwork/test.json 读取测试目录，按当前源码快照核对最新自动化结果；freshness 区分 stale、never、not-run 和 current，manualEntries 含验收测试及独立证据，历史运行保留。没有测试目录时返回未测和 0 个自动用例；人工条目单独返回。可按项目层级分页读取。",
      inputSchema: z.object({
        projectKey: z.string().min(1),
        target: testScopeSchema.optional(),
        offset: z.number().int().min(0).optional(),
        limit: z.number().int().min(1).max(50).optional(),
      }).strict(),
    },
    async ({ projectKey, target, offset, limit }) => {
      try {
        const status = await readCurrentProjectTestStatus(projectKey);
        const targetIds = target && target.kind !== "project"
          ? testScopeIds(await loadSuperworkProject({ projectName: projectKey, includeSourceLineCounts: false }), target)
          : undefined;
        return textResult(selectCurrentTestStatus(status, { targetIds, offset, limit }));
      } catch (error) { return toolError(error); }
    },
  );

  server.registerTool(
    "run_project_tests",
    {
      title: "按项目层级运行测试",
      description: "运行指定范围的自动化测试；任务范围按登记 Domain 的测试归属选择，返回汇总与未通过预览；人工条目不进入自动报告。所选范围没有自动化条目时返回清楚说明，不生成伪运行报告。用 read_project_test_run 查看证据。",
      inputSchema: z.object({ projectKey: z.string().min(1), target: reportScopeSchema }).strict(),
    },
    async ({ projectKey, target }) => {
      try {
        const report = await runProjectTests(projectKey, target);
        return textResult({
          runId: report.runId,
          scope: report.scope,
          commit: report.commit,
          state: report.state,
          complete: report.complete,
          summary: report.summary,
          ...summarizeNonPassingTestCases(report.cases),
        });
      } catch (error) { return toolError(error); }
    },
  );

  server.registerTool(
    "list_project_test_runs",
    {
      title: "列出项目测试运行",
      description: "列出最近测试运行的摘要。",
      inputSchema: z.object({ projectKey: z.string().min(1), limit: z.number().int().min(1).max(100).optional() }).strict(),
    },
    async ({ projectKey, limit }) => {
      try {
        const runs = await listProjectTestRuns(projectKey, limit ?? 10);
        return textResult({ runs: runs.map(({ runId, scope, commit, state, complete, summary, startedAt }) => ({ runId, scope, commit, state, complete, summary, startedAt })) });
      }
      catch (error) { return toolError(error); }
    },
  );

  server.registerTool(
    "read_project_test_run",
    {
      title: "读取测试运行详情",
      description: "分页读取测试证据；指定 testId 读取单项，includeRaw=true 才返回原始事件。",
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
      description: "提交待审测试项的接受或拒绝结论及依据。",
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
