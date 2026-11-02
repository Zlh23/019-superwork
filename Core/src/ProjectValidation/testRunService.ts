import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { mkdir, readFile, readdir, realpath, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { loadSuperworkProject, resolveProjectDirectory } from "@/ProjectData/localWorkspaceData";
import { publishProjectRealtimeEvent } from "@/ProjectData/projectEventHub";
import { testRunReportSchema, testRunScopeSchema, type CurrentTestStatus, type TestCaseResult, type TestRunReport, type TestRunScope, type TestRunSummary } from "./testRunContract";
import { captureTestSourceFingerprints, isTestCaseFresh, type TestSourceFingerprints } from "./testSourceState";

const coreRoot = path.resolve(process.cwd());
const repositoryRoot = path.dirname(coreRoot);
const reportRoot = path.join(coreRoot, "test-results", "superwork-runs");
const keyPattern = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,100}$/u;
const writeQueues = new Map<string, Promise<unknown>>();

type TestRunIndex = {
  schemaVersion: 3;
  runs: Array<{ runId: string; startedAt: string }>;
  ignoredRunIds: string[];
  latestCases: Record<string, { runId: string; startedAt: string }>;
};

async function withProjectWriteQueue<T>(projectKey: string, operation: () => Promise<T>): Promise<T> {
  const previous = writeQueues.get(projectKey) ?? Promise.resolve();
  const current = previous.catch(() => undefined).then(operation);
  writeQueues.set(projectKey, current);
  try { return await current; }
  finally { if (writeQueues.get(projectKey) === current) writeQueues.delete(projectKey); }
}

function assertProjectKey(value: string): void {
  if (!keyPattern.test(value)) throw new Error("projectKey 格式无效");
}

function reportDirectory(projectKey: string): string {
  assertProjectKey(projectKey);
  return path.join(reportRoot, projectKey);
}

function isTestRunScope(value: unknown): value is TestRunScope {
  return testRunScopeSchema.safeParse(value).success;
}

function isReport(value: unknown): value is TestRunReport {
  return testRunReportSchema.safeParse(value).success;
}

async function discoverTestFiles(): Promise<string[]> {
  const testRoot = path.join(coreRoot, "test");
  const files: string[] = [];
  const visit = async (directory: string): Promise<void> => {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      if (entry.isSymbolicLink()) continue;
      const absolute = path.join(directory, entry.name);
      if (entry.isDirectory()) await visit(absolute);
      else if (entry.isFile() && entry.name.endsWith(".test.mjs")) files.push(path.relative(coreRoot, absolute).split(path.sep).join("/"));
    }
  };
  await visit(testRoot);
  return files.sort((left, right) => left.localeCompare(right));
}

export async function resolveTestScopeFiles(projectKey: string, scope: TestRunScope): Promise<string[]> {
  assertProjectKey(projectKey);
  if (!isTestRunScope(scope)) throw new Error("测试目标格式无效");
  const projectDirectory = await resolveProjectDirectory(projectKey);
  if (path.resolve(projectDirectory) !== repositoryRoot) {
    throw new Error(`当前 Core 测试包只覆盖其所在项目「${path.basename(repositoryRoot)}」，不能运行「${projectKey}」的项目代码测试`);
  }
  if (scope.kind === "project") return discoverTestFiles();

  const snapshot = await loadSuperworkProject({ root: projectDirectory });
  const scopeTargets = new Set<string>([`${scope.kind}:${scope.id}`]);
  if (scope.kind === "environment") {
    const environment = snapshot.environments.find(item => item.id === scope.id);
    if (!environment) throw new Error(`找不到 Environment：${scope.id}`);
    for (const domain of environment.domains) {
      scopeTargets.add(`domain:${domain.id}`);
      for (const contract of domain.interfaces) scopeTargets.add(`interface:${contract.id}`);
    }
  } else if (scope.kind === "domain") {
    const domain = snapshot.environments.flatMap(item => item.domains).find(item => item.id === scope.id);
    if (!domain) throw new Error(`找不到 Domain：${scope.id}`);
    for (const contract of domain.interfaces) scopeTargets.add(`interface:${contract.id}`);
  } else if (!snapshot.environments.some(environment => environment.domains.some(domain => domain.interfaces.some(contract => contract.id === scope.id)))) {
    throw new Error(`找不到 Interface：${scope.id}`);
  }

  const validationDomain = snapshot.environments.flatMap(item => item.domains).find(item => item.id === "project-validation");
  const catalog = validationDomain?.testCatalog;
  if (!catalog) throw new Error("ProjectValidation 缺少结构化测试目录");
  const selected = new Set<string>();
  for (const entry of [...catalog.interfaces, ...catalog.domains, ...catalog.environments, ...catalog.project]) {
    if (entry.execution !== "automated" || !entry.targets.some(target => scopeTargets.has(`${target.kind}:${target.id}`))) continue;
    for (const file of entry.files) {
      selected.add(file);
    }
  }

  if (!selected.size) throw new Error(`目标「${scope.id}」没有登记对应的自动化测试文件`);
  const testRoot = await realpath(path.join(coreRoot, "test"));
  const files = await Promise.all([...selected].map(async relative => {
    const absolute = await realpath(path.resolve(coreRoot, relative));
    if (!absolute.startsWith(`${testRoot}${path.sep}`) || !absolute.endsWith(".test.mjs")) throw new Error(`拒绝执行测试目录以外的文件：${relative}`);
    return path.relative(coreRoot, absolute).split(path.sep).join("/");
  }));
  return [...new Set(files)].sort((left, right) => left.localeCompare(right));
}

export async function runProjectTests(projectKey: string, scope: TestRunScope): Promise<TestRunReport> {
  const files = await resolveTestScopeFiles(projectKey, scope);
  if (!files.length) throw new Error("项目测试目录中没有可运行的测试文件");
  const runId = randomUUID();
  const runScript = path.join(coreRoot, "test", "run-tests.mjs");
  let stdout = "";
  let stderr = "";
  const appendTail = (existing: string, chunk: Buffer) => `${existing}${chunk.toString("utf8")}`.slice(-20_000);
  const exit = await new Promise<{ code: number | null; signal: NodeJS.Signals | null }>((resolve, reject) => {
    const child = spawn(process.execPath, [runScript, "--scope-json", JSON.stringify(scope), "--files-json", JSON.stringify(files)], {
      cwd: coreRoot,
      env: { ...process.env, SUPERWORK_TEST_RUN_ID: runId, SUPERWORK_PROJECT_KEY: projectKey },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let timedOut = false;
    const timeout = setTimeout(() => {
      timedOut = true;
      child.kill("SIGTERM");
      setTimeout(() => child.kill("SIGKILL"), 1500).unref();
    }, 75_000);
    child.stdout.on("data", (chunk: Buffer) => { stdout = appendTail(stdout, chunk); });
    child.stderr.on("data", (chunk: Buffer) => { stderr = appendTail(stderr, chunk); });
    child.once("error", error => { clearTimeout(timeout); reject(error); });
    child.once("close", (code, signal) => {
      clearTimeout(timeout);
      if (timedOut) reject(new Error("测试运行超过 75 秒，已终止"));
      else resolve({ code, signal });
    });
  });

  try { return await readProjectTestRun(projectKey, runId); }
  catch (error) {
    const detail = [stderr.trim(), stdout.trim()].filter(Boolean).join("\n").slice(-4000);
    throw new Error(`测试进程退出（${exit.code ?? exit.signal ?? "未知状态"}），没有生成可读取报告。${detail ? `\n${detail}` : error instanceof Error ? `\n${error.message}` : ""}`);
  }
}

function testRunIndexPath(projectKey: string): string {
  return path.join(reportDirectory(projectKey), "index.json");
}

function isTestRunIndex(value: unknown): value is TestRunIndex {
  if (!value || typeof value !== "object") return false;
  const index = value as Partial<TestRunIndex>;
  return index.schemaVersion === 3 && Array.isArray(index.runs) && Array.isArray(index.ignoredRunIds)
    && Boolean(index.latestCases) && typeof index.latestCases === "object" && !Array.isArray(index.latestCases)
    && index.runs.every(item => item && /^[a-zA-Z0-9-]{16,80}$/u.test(item.runId)
      && typeof item.startedAt === "string" && Number.isFinite(Date.parse(item.startedAt)))
    && index.ignoredRunIds.every(runId => typeof runId === "string" && /^[a-zA-Z0-9-]{16,80}$/u.test(runId))
    && Object.entries(index.latestCases).every(([testId, item]) => testId.length > 0 && item && /^[a-zA-Z0-9-]{16,80}$/u.test(item.runId)
      && typeof item.startedAt === "string" && Number.isFinite(Date.parse(item.startedAt)))
    && new Set([...index.runs.map(item => item.runId), ...index.ignoredRunIds]).size === index.runs.length + index.ignoredRunIds.length;
}

function sortRunIndex(index: TestRunIndex): TestRunIndex {
  index.runs.sort((a, b) => b.startedAt.localeCompare(a.startedAt) || b.runId.localeCompare(a.runId));
  return index;
}

async function writeJsonAtomically(destination: string, value: unknown): Promise<void> {
  const temporary = `${destination}.${randomUUID()}.tmp`;
  await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, { flag: "wx", mode: 0o600 });
  await rename(temporary, destination);
}

async function rebuildTestRunIndex(projectKey: string): Promise<TestRunIndex> {
  const directory = reportDirectory(projectKey);
  let files: string[];
  try { files = (await readdir(directory)).filter(file => /^[a-zA-Z0-9-]{16,80}\.json$/u.test(file)); }
  catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return { schemaVersion: 3, runs: [], ignoredRunIds: [], latestCases: {} }; throw error; }
  const runs: TestRunIndex["runs"] = [];
  const ignoredRunIds: string[] = [];
  const latestCases: TestRunIndex["latestCases"] = {};
  for (let offset = 0; offset < files.length; offset += 16) {
    const batch = await Promise.all(files.slice(offset, offset + 16).map(async file => {
      try {
        const report: unknown = JSON.parse(await readFile(path.join(directory, file), "utf8"));
        return isReport(report) && report.projectKey === projectKey
          ? { runId: report.runId, startedAt: report.startedAt, report, ignored: false as const }
          : { runId: file.slice(0, -5), ignored: true as const };
      } catch { return { runId: file.slice(0, -5), ignored: true as const }; }
    }));
    for (const item of batch) {
      if (item.ignored) ignoredRunIds.push(item.runId);
      else {
        runs.push({ runId: item.runId, startedAt: item.startedAt! });
        for (const testCase of item.report.cases) {
          const previous = latestCases[testCase.testId];
          if (!previous || item.startedAt! > previous.startedAt || (item.startedAt === previous.startedAt && item.runId > previous.runId)) {
            latestCases[testCase.testId] = { runId: item.runId, startedAt: item.startedAt! };
          }
        }
      }
    }
  }
  const index = sortRunIndex({ schemaVersion: 3, runs, ignoredRunIds: ignoredRunIds.sort(), latestCases });
  await mkdir(directory, { recursive: true });
  await writeJsonAtomically(testRunIndexPath(projectKey), index);
  return index;
}

async function loadTestRunIndexUnlocked(projectKey: string): Promise<TestRunIndex> {
  const directory = reportDirectory(projectKey);
  let files: string[];
  try { files = (await readdir(directory)).filter(file => /^[a-zA-Z0-9-]{16,80}\.json$/u.test(file)); }
  catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return { schemaVersion: 3, runs: [], ignoredRunIds: [], latestCases: {} }; throw error; }

  try {
    const parsed: unknown = JSON.parse(await readFile(testRunIndexPath(projectKey), "utf8"));
    if (isTestRunIndex(parsed)) {
      const indexedFiles = new Set([...parsed.runs.map(item => `${item.runId}.json`), ...parsed.ignoredRunIds.map(runId => `${runId}.json`)]);
      if (indexedFiles.size === files.length && files.every(file => indexedFiles.has(file))) return parsed;
    }
  } catch { /* Rebuild a missing or invalid derived index from stored reports. */ }
  return rebuildTestRunIndex(projectKey);
}

async function persistReportUnlocked(report: TestRunReport): Promise<void> {
  assertProjectKey(report.projectKey);
  if (!/^[a-f0-9]{7,40}$/iu.test(report.commit)) throw new Error("commit 必须是 Git SHA");
  const directory = reportDirectory(report.projectKey);
  await mkdir(directory, { recursive: true });
  const index = await loadTestRunIndexUnlocked(report.projectKey);
  const destination = path.join(directory, `${report.runId}.json`);
  await writeJsonAtomically(destination, report);
  index.ignoredRunIds = index.ignoredRunIds.filter(runId => runId !== report.runId);
  const existing = index.runs.find(item => item.runId === report.runId);
  if (existing) existing.startedAt = report.startedAt;
  else index.runs.push({ runId: report.runId, startedAt: report.startedAt });
  for (const testCase of report.cases) {
    const previous = index.latestCases[testCase.testId];
    if (!previous || report.startedAt > previous.startedAt || (report.startedAt === previous.startedAt && report.runId > previous.runId)) {
      index.latestCases[testCase.testId] = { runId: report.runId, startedAt: report.startedAt };
    }
  }
  sortRunIndex(index);
  await writeJsonAtomically(testRunIndexPath(report.projectKey), index);
  publishProjectRealtimeEvent(report.projectKey, ["tests"]);
}

export async function ingestTestRun(value: unknown): Promise<{ runId: string; stored: true }> {
  if (!isReport(value)) throw new Error("测试运行报告格式无效");
  await resolveProjectDirectory(value.projectKey);
  await withProjectWriteQueue(value.projectKey, () => persistReportUnlocked(value));
  return { runId: value.runId, stored: true };
}

export async function listProjectTestRuns(projectKey: string, limit = 30): Promise<TestRunSummary[]> {
  await resolveProjectDirectory(projectKey);
  const index = await withProjectWriteQueue(projectKey, () => loadTestRunIndexUnlocked(projectKey));
  const directory = reportDirectory(projectKey);
  const selected = index.runs.slice(0, Math.max(1, Math.min(100, limit)));
  const reports = await Promise.all(selected.map(async item => {
    try {
      const parsed: unknown = JSON.parse(await readFile(path.join(directory, `${item.runId}.json`), "utf8"));
      return isReport(parsed) && parsed.projectKey === projectKey ? parsed : null;
    } catch { return null; }
  }));
  return reports.filter((item): item is TestRunReport => item !== null)
    .map(({ cases, ...item }) => ({ ...item, caseCount: cases.length }));
}

export async function readProjectTestRun(projectKey: string, runId: string): Promise<TestRunReport> {
  assertProjectKey(projectKey);
  if (!/^[a-zA-Z0-9-]{16,80}$/u.test(runId)) throw new Error("runId 格式无效");
  await resolveProjectDirectory(projectKey);
  const report = JSON.parse(await readFile(path.join(reportDirectory(projectKey), `${runId}.json`), "utf8")) as unknown;
  if (!isReport(report) || report.projectKey !== projectKey || report.runId !== runId) throw new Error("找不到指定的测试运行");
  return report;
}

export async function readCurrentProjectTestStatus(projectKey: string): Promise<CurrentTestStatus> {
  assertProjectKey(projectKey);
  const [{ fingerprints, revision }, index] = await Promise.all([
    captureTestSourceFingerprints(projectKey),
    withProjectWriteQueue(projectKey, () => loadTestRunIndexUnlocked(projectKey)),
  ]);
  const runIds = [...new Set(Object.values(index.latestCases).map(item => item.runId))];
  const reports = await Promise.all(runIds.map(async runId => {
    try { return await readProjectTestRun(projectKey, runId); }
    catch { return null; }
  }));
  const latestCases = new Map<string, { result: TestCaseResult; report: TestRunReport }>();
  for (const report of reports) {
    if (!report) continue;
    for (const testCase of report.cases) {
      const pointer = index.latestCases[testCase.testId];
      if (pointer?.runId === report.runId) latestCases.set(testCase.testId, { result: testCase, report });
    }
  }

  const observedAt = new Date().toISOString();
  const cases = [...latestCases.values()].map(({ result, report }) => resolveCurrentTestCase(result, report.sourceFingerprints, fingerprints, observedAt))
    .sort((left, right) => left.testId.localeCompare(right.testId));
  const summary = { total: cases.length, passed: 0, failed: 0, untested: 0 };
  for (const testCase of cases) summary[testCase.state] += 1;
  const state = summary.failed > 0 ? "failed" : summary.total === 0 || summary.untested > 0 ? "untested" : "passed";
  return { projectKey, observedAt, sourceRevision: revision, state, summary, cases };
}

export function resolveCurrentTestCase(result: TestCaseResult, recorded: TestSourceFingerprints, current: TestSourceFingerprints, observedAt: string): TestCaseResult {
  if (isTestCaseFresh(result.sourceScopes, recorded, current)) return structuredClone(result);
  const reason = "自本次证据采集后，关联源码或测试目标发生变化；此前结果保留在运行历史中，当前状态已重置为未测。";
  return {
    ...structuredClone(result),
    state: "untested",
    actualOutput: reason,
    ...(result.requiresReview ? { review: { state: "pending" } } : {}),
    events: [...result.events, { type: "test:invalidated", message: reason, at: observedAt }],
  };
}

export function selectCurrentTestStatus(
  status: CurrentTestStatus,
  options: { targetIds?: string[]; offset?: number; limit?: number } = {},
) {
  const targetIds = options.targetIds ? new Set(options.targetIds) : null;
  const filtered = targetIds ? status.cases.filter(testCase => testCase.targetIds.some(id => targetIds.has(id))) : status.cases;
  const offset = Math.max(0, options.offset ?? 0);
  const limit = Math.max(1, Math.min(50, options.limit ?? 20));
  const summary = targetIds ? {
    total: filtered.length,
    passed: filtered.filter(item => item.state === "passed").length,
    failed: filtered.filter(item => item.state === "failed").length,
    untested: filtered.filter(item => item.state === "untested").length,
  } : status.summary;
  const state = summary.failed > 0 ? "failed" : summary.total === 0 || summary.untested > 0 ? "untested" : "passed";
  const cases = filtered.slice(offset, offset + limit).map(item => {
    const expected = previewTestOutput(item.expectedOutput);
    const actual = previewTestOutput(item.actualOutput);
    const { events, ...summary } = item;
    return {
      ...summary,
      expectedOutput: expected.text,
      expectedOutputTruncated: expected.truncated,
      actualOutput: actual.text,
      actualOutputTruncated: actual.truncated,
      eventCount: events.length,
    };
  });
  return {
    projectKey: status.projectKey,
    observedAt: status.observedAt,
    sourceRevision: status.sourceRevision,
    state,
    summary,
    targetIds: options.targetIds,
    totalCases: filtered.length,
    offset,
    nextOffset: offset + cases.length < filtered.length ? offset + cases.length : null,
    cases,
  };
}

const DEFAULT_TEST_OUTPUT_PREVIEW_CHARS = 800;
const DEFAULT_FAILURE_PREVIEW_CHARS = 400;
const MAX_FAILURE_CASE_PREVIEWS = 5;

export function previewTestOutput(value: string, limit = DEFAULT_TEST_OUTPUT_PREVIEW_CHARS): { text: string; truncated: boolean } {
  if (value.length <= limit) return { text: value, truncated: false };
  let omitted = value.length - limit;
  let marker = "";
  let contentLimit = 0;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    marker = `\n…省略 ${omitted} 个字符…\n`;
    contentLimit = Math.max(0, limit - marker.length);
    const nextOmitted = value.length - contentLimit;
    if (nextOmitted === omitted) break;
    omitted = nextOmitted;
  }
  marker = `\n…省略 ${omitted} 个字符…\n`;
  contentLimit = Math.max(0, limit - marker.length);
  const prefixLength = Math.floor(contentLimit * 0.75);
  const suffixLength = contentLimit - prefixLength;
  return {
    text: `${value.slice(0, prefixLength)}${marker}${suffixLength ? value.slice(-suffixLength) : ""}`,
    truncated: true,
  };
}

export function summarizeNonPassingTestCases(cases: TestCaseResult[]) {
  const nonPassing = cases.filter(item => item.state !== "passed");
  return {
    nonPassingCases: nonPassing.slice(0, MAX_FAILURE_CASE_PREVIEWS).map(item => {
      const expected = previewTestOutput(item.expectedOutput, DEFAULT_FAILURE_PREVIEW_CHARS);
      const actual = previewTestOutput(item.actualOutput, DEFAULT_FAILURE_PREVIEW_CHARS);
      return {
        testId: item.testId,
        title: item.title,
        state: item.state,
        targetIds: item.targetIds,
        expectedOutput: expected.text,
        expectedOutputTruncated: expected.truncated,
        actualOutput: actual.text,
        actualOutputTruncated: actual.truncated,
      };
    }),
    omittedNonPassingCases: Math.max(0, nonPassing.length - MAX_FAILURE_CASE_PREVIEWS),
  };
}

export function selectProjectTestRunDetails(
  report: TestRunReport,
  options: { testId?: string; offset?: number; limit?: number; includeRaw?: boolean } = {},
) {
  const filtered = options.testId ? report.cases.filter(item => item.testId === options.testId) : report.cases;
  if (options.testId && filtered.length === 0) throw new Error(`找不到测试项: ${options.testId}`);
  const offset = options.testId ? 0 : Math.max(0, options.offset ?? 0);
  const limit = Math.max(1, Math.min(50, options.limit ?? 5));
  const cases = filtered.slice(offset, offset + limit).map(item => {
    if (options.includeRaw) return { ...item, eventCount: item.events.length };
    const expected = previewTestOutput(item.expectedOutput);
    const actual = previewTestOutput(item.actualOutput);
    const { events, ...summary } = item;
    return {
      ...summary,
      expectedOutput: expected.text,
      expectedOutputTruncated: expected.truncated,
      actualOutput: actual.text,
      actualOutputTruncated: actual.truncated,
      eventCount: events.length,
    };
  });
  const run = {
    schemaVersion: report.schemaVersion,
    runId: report.runId,
    projectKey: report.projectKey,
    scope: report.scope,
    commit: report.commit,
    startedAt: report.startedAt,
    finishedAt: report.finishedAt,
    state: report.state,
    exitCode: report.exitCode,
    complete: report.complete,
    summary: report.summary,
  };
  return {
    run,
    totalCases: filtered.length,
    offset,
    nextOffset: offset + cases.length < filtered.length ? offset + cases.length : null,
    cases,
  };
}

export async function resolveTestReview(input: {
  projectKey: string; runId: string; testId: string; decision: "accepted" | "rejected"; rationale: string; evidence: string;
}): Promise<TestCaseResult> {
  return withProjectWriteQueue(input.projectKey, async () => {
    const report = await readProjectTestRun(input.projectKey, input.runId);
    const testCase = report.cases.find(item => item.testId === input.testId);
    if (!testCase) throw new Error("找不到指定的 testId");
    if (!testCase.requiresReview) throw new Error("此测试项不需要语义审查");
    if (!input.rationale.trim() || !input.evidence.trim()) throw new Error("语义审查必须包含理由与证据");
    testCase.review = { state: input.decision, rationale: input.rationale, evidence: input.evidence, decidedAt: new Date().toISOString() };
    await persistReportUnlocked(report);
    return testCase;
  });
}
