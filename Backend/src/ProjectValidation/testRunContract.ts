import { testOwnerSchema } from "../ProjectData/acceptanceContract";
import { z } from "zod";

export const testCaseStateSchema = z.enum(["passed", "failed", "review", "untested"]);
export type TestCaseState = z.infer<typeof testCaseStateSchema>;

export const testReviewSchema = z.object({
  state: z.enum(["not-required", "pending", "accepted", "rejected"]),
  rationale: z.string().optional(),
  evidence: z.string().optional(),
  decidedAt: z.string().datetime().optional(),
}).strict().superRefine((review, context) => {
  if (["accepted", "rejected"].includes(review.state)
    && (!review.rationale?.trim() || !review.evidence?.trim() || !review.decidedAt)) {
    context.addIssue({ code: "custom", message: "已完成的语义审查必须包含理由、证据与决定时间" });
  }
});
export type TestReview = z.infer<typeof testReviewSchema>;

export const testRunEventSchema = z.object({
  type: z.string().min(1),
  message: z.string().optional(),
  error: z.unknown().optional(),
  at: z.string().datetime().optional(),
}).strict();

export const testCaseResultSchema = z.object({
  previousActualOutput: z.string().optional(),
  latestRunId: z.string().optional(),
  finishedAt: z.string().datetime().optional(),
  freshness: z.enum(["current","stale","never","not-run"]).optional(),
  testId: z.string().min(1),
  title: z.string().min(1),
  file: z.string().min(1).optional(),
  line: z.number().int().positive().optional(),
  state: testCaseStateSchema,
  expectedOutput: z.string().trim().min(1),
  actualOutput: z.string().trim().min(1),
  durationMs: z.number().finite().nonnegative().optional(),
  targetIds: z.array(z.string().min(1)),
  sourceScopes: z.array(z.string().min(1)).min(1),
  requiresReview: z.boolean(),
  review: testReviewSchema,
  events: z.array(testRunEventSchema),
}).strict().superRefine((testCase, context) => {
  if ((testCase.state === "review") !== (testCase.review.state === "pending")
    || (testCase.review.state === "accepted" && testCase.state !== "passed")
    || (testCase.review.state === "rejected" && testCase.state !== "failed")) {
    context.addIssue({ code: "custom", message: "测试状态与复核结论不一致" });
  }
  if (!testCase.requiresReview && testCase.review.state !== "not-required") {
    context.addIssue({ code: "custom", path: ["review", "state"], message: "无需语义审查的用例必须使用 not-required 状态" });
  }
  if (testCase.requiresReview && testCase.review.state === "not-required") {
    context.addIssue({ code: "custom", path: ["review", "state"], message: "需要语义审查的用例不能使用 not-required 状态" });
  }
});
export type TestCaseResult = z.infer<typeof testCaseResultSchema>;

export const testRunScopeSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("project") }).strict(),
  z.object({ kind: z.literal("environment"), id: z.string().min(1) }).strict(),
  z.object({ kind: z.literal("domain"), id: z.string().min(1) }).strict(),
  z.object({ kind: z.literal("interface"), id: z.string().min(1) }).strict(),
]);
export type TestRunScope = z.infer<typeof testRunScopeSchema>;

export const reportScopeSchema = z.union([
  testRunScopeSchema,
  z.object({ kind: z.literal("tests"), ids: z.array(z.string().min(1)).min(1) }).strict(),
  z.object({ kind: z.literal("task"), id: z.string().min(1) }).strict(),
  z.object({ kind: z.literal("milestone"), id: z.string().min(1) }).strict(),
]);
export type ReportScope = z.infer<typeof reportScopeSchema>;

export const testStatusCountsSchema = z.object({
  total: z.number().int().nonnegative(),
  passed: z.number().int().nonnegative(),
  failed: z.number().int().nonnegative(),
  untested: z.number().int().nonnegative(),
  review: z.number().int().nonnegative(),
}).strict();

export const testRunReportSchema = z.object({
  schemaVersion: z.literal(5),
  runId: z.string().regex(/^[a-zA-Z0-9-]{16,80}$/u),
  projectKey: z.string().min(1),
  scope: reportScopeSchema,
  commit: z.string().regex(/^[a-f0-9]{7,40}$/iu).nullable(),
  startedAt: z.string().datetime(),
  finishedAt: z.string().datetime(),
  state: testCaseStateSchema,
  exitCode: z.number().int().nullable(),
  complete: z.boolean(),
  summary: testStatusCountsSchema,
  sourceFingerprints: z.record(z.string().min(1), z.string().regex(/^[a-f0-9]{64}$/u)),
  cases: z.array(testCaseResultSchema),
  interruption: z.string().min(1).optional(),
}).strict().superRefine((report, context) => {
  const counts = { total: report.cases.length, passed: 0, failed: 0, review: 0, untested: 0 };
  for (const [index, testCase] of report.cases.entries()) {
    counts[testCase.state] += 1;
    for (const [scopeIndex, scope] of testCase.sourceScopes.entries()) {
      if (!report.sourceFingerprints[scope]) context.addIssue({ code: "custom", path: ["cases", index, "sourceScopes", scopeIndex], message: `测试项缺少对应源码状态快照：${scope}` });
    }
  }
  for (const key of ["total", "passed", "failed", "review", "untested"] as const) {
    if (report.summary[key] !== counts[key]) {
      context.addIssue({ code: "custom", path: ["summary", key], message: `汇总 ${key} 必须与 cases 一致` });
    }
  }

  if (report.complete && (!report.cases.length || report.exitCode === null)) {
    context.addIssue({ code: "custom", path: ["complete"], message: "完整报告必须包含用例和运行器退出码" });
  }
  const expectedState: TestCaseState = !report.complete ? "untested"
    : counts.failed > 0 || report.exitCode !== 0 ? "failed"
      : counts.untested > 0 ? "untested" : counts.review > 0 ? "review" : "passed";
  if (report.state !== expectedState) {
    context.addIssue({ code: "custom", path: ["state"], message: `整体状态应为 ${expectedState}` });
  }
});
export type TestRunReport = z.infer<typeof testRunReportSchema>;
export type TestRunSummary = Omit<TestRunReport, "cases"> & { caseCount: number };

export const currentTestStatusSchema = z.object({
  projectKey: z.string().min(1),
  observedAt: z.string().datetime(),
  sourceRevision: z.string().regex(/^[a-f0-9]{64}$/u),
  state: testCaseStateSchema,
  summary: testStatusCountsSchema,
  cases: z.array(testCaseResultSchema),
  ownedTests: z.array(z.object({ id: z.string(), title: z.string(), owner: testOwnerSchema, verification: z.string(), expectedOutput: z.string(), judge: z.enum(["exit-code", "json"]), prototype: z.boolean().optional() })).optional(),
}).strict();
export type CurrentTestStatus = z.infer<typeof currentTestStatusSchema>;
