export type TestCaseState = "passed" | "failed" | "untested";
export type TestReview = {
  state: "not-required" | "pending" | "accepted" | "rejected";
  rationale?: string;
  evidence?: string;
  decidedAt?: string;
};
export type TestCaseResult = {
  testId: string;
  title: string;
  file?: string;
  line?: number;
  state: TestCaseState;
  expectedOutput: string;
  actualOutput: string;
  durationMs?: number;
  targetIds: string[];
  requiresReview: boolean;
  review: TestReview;
  events: Array<{ type: string; message?: string; error?: unknown; at?: string }>;
};
export type TestRunScope =
  | { kind: "project" }
  | { kind: "environment" | "domain" | "interface"; id: string };
export type TestRunReport = {
  schemaVersion: 3;
  runId: string;
  projectKey: string;
  scope: TestRunScope;
  commit: string;
  startedAt: string;
  finishedAt: string;
  state: "passed" | "failed" | "untested";
  exitCode: number | null;
  complete: boolean;
  summary: { total: number; passed: number; failed: number; untested: number };
  cases: TestCaseResult[];
};
export type TestRunSummary = Omit<TestRunReport, "cases"> & { caseCount: number };
