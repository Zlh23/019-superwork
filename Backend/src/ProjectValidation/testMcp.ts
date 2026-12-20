import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { discoverSuites } from "./acceptance";
import { unfinishedTests, testScopeIds, listProjectTestRuns, readCurrentProjectTestStatus, readProjectTestRun, resolveTestReview, runProjectTests, selectCurrentTestStatus, selectProjectTestRunDetails, summarizeNonPassingTestCases } from "./testRunService";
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
  server.registerTool(
    "read_current_project_test_status",
    {
      title: "读取当前测试状态",
      description: "按当前源码和测试定义读取统一结果。freshness 区分 current、stale、never 和 not-run，review 表示需复核。",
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
      title: "执行项目测试",
      description: "三选一：testIds 指定测试，selection 为 all 或 unfinished，target 按层级执行。unfinished 仅跑未测、过期及失败项，已有待复核证据返回原 Run ID。仅返回汇总和异常。",
      inputSchema: z.object({
        projectKey: z.string().trim().min(1),
        testIds: z.array(z.string().trim().min(1)).min(1).optional(),
        selection: z.enum(["all", "unfinished"]).optional(),
        target: z.union([testScopeSchema,
          z.object({kind: z.literal("task"), id: z.string().min(1)}).strict(),
          z.object({kind: z.literal("milestone"), id: z.string().min(1)}).strict(),
        ]).optional(),
      }).strict().refine(input => [input.testIds, input.selection, input.target].filter(Boolean).length === 1,
        "必须且只能指定 testIds、selection 或 target 之一"),
    },
    async ({ projectKey, testIds, selection, target }) => {
      try {
        const current = selection === "unfinished" ? await unfinishedTests(projectKey) : undefined;
        const pendingReviews = current?.pendingReviews ?? [];
        const ids = current?.ids ?? testIds;
        if (ids?.length === 0) {
          return textResult({ runId: null, executed: 0, state: current?.state, summary: current?.summary, pendingReviews, exceptions: [] });
        }
        const report = await runProjectTests(projectKey, target ?? (ids
          ? { kind: "tests", ids: [...new Set(ids)] } : { kind: "project" }));
        return textResult({
          executed: report.cases.length,
          pendingReviews,
          exceptions: report.cases.filter(item => item.state !== "passed")
            .map(({ testId, state }) => ({ testId, state })),
          runId: report.runId,
          scope: report.scope.kind === "tests" ? { kind: "tests", count: report.scope.ids.length } : report.scope,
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
