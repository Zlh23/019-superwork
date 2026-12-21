import { z } from "zod";
import { randomUUID } from "node:crypto";
import { spawn, spawnSync } from "node:child_process";
import { mkdir, readFile, readdir, realpath, rename, stat, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { loadSuperworkProject, resolveProjectDirectory } from "../ProjectData/localWorkspaceData";
import { readProjectRoadmap } from "../ProjectData/roadmapService";
import { publishProjectRealtimeEvent } from "../ProjectData/projectEventHub";
import { testRunReportSchema, testRunScopeSchema, type CurrentTestStatus, type TestCaseResult, type TestRunReport, type TestRunScope, type ReportScope, type TestRunSummary } from "./testRunContract";
import { captureTestSourceFingerprints, isTestCaseFresh, type TestSourceFingerprints } from "./testSourceState";

const runtimeRoot = path.resolve(process.cwd());
const reportRoot = path.resolve(process.env.SUPERWORK_TEST_RESULTS_ROOT || path.join(runtimeRoot, "test-results"), "superwork-runs");
const writeQueues = new Map<string, Promise<unknown>>();

type TestRunIndex = {
  schemaVersion: 3;
  runs: Array<{ runId: string; startedAt: string }>;
  ignoredRunIds: string[];
  latestCases: Record<string, { runId: string; startedAt: string }>;
};

type RetainedVersionCommits = { current: Set<string>; previous: Set<string> };

async function withProjectWriteQueue<T>(projectKey: string, operation: () => Promise<T>): Promise<T> {
  const previous = writeQueues.get(projectKey) ?? Promise.resolve();
  const current = previous.catch(() => undefined).then(operation);
  writeQueues.set(projectKey, current);
  try { return await current; }
  finally { if (writeQueues.get(projectKey) === current) writeQueues.delete(projectKey); }
}

function assertProjectKey(value: string): void {
  if (!value || value === "." || value === ".." || value.startsWith(".") || value.length > 255 || /[\\/\0]/u.test(value)) {
    throw new Error("projectKey 必须是项目根目录下的直接子目录名");
  }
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

export function selectLatestGeneratedIdsByFile(reports: Array<TestRunReport | null>, currentGeneratedFiles: Set<string>): Map<string, Set<string>> {
  const generatedInventoryReportsByFile = new Map<string, TestRunReport>();
  for (const report of reports) {
    if (!report?.complete) continue;
    for (const testCase of report.cases) {
      if (!testCase.file || !testCase.title || testCase.testId !== `${testCase.file}#${testCase.title}`) continue;
      const previous = generatedInventoryReportsByFile.get(testCase.file);
      if (!previous || report.startedAt > previous.startedAt || (report.startedAt === previous.startedAt && report.runId > previous.runId)) {
        generatedInventoryReportsByFile.set(testCase.file, report);
      }
    }
  }

  const latestProjectInventory = reports
    .filter((report): report is TestRunReport => Boolean(report?.complete && report.scope.kind === "project"))
    .sort((left, right) => right.startedAt.localeCompare(left.startedAt) || right.runId.localeCompare(left.runId))[0];
  if (latestProjectInventory) {
    for (const registeredFile of currentGeneratedFiles) {
      const matchingFiles = new Set(reports.flatMap(report => report?.cases ?? [])
        .filter(testCase => testCase.file && (testCase.file === registeredFile
          || testCase.file.endsWith(`/${registeredFile}`)
          || registeredFile.endsWith(`/${testCase.file}`)))
        .map(testCase => testCase.file!));
      for (const file of matchingFiles) generatedInventoryReportsByFile.set(file, latestProjectInventory);
      // A complete Project run is authoritative even when a registered file
      // now reports only stable Superwork IDs rather than generated IDs.
      generatedInventoryReportsByFile.set(registeredFile, latestProjectInventory);
    }
  }

  return new Map([...generatedInventoryReportsByFile].map(([file, report]) => [
    file,
    new Set(report.cases
      .filter(testCase => testCase.file === file && testCase.title && testCase.testId === `${file}#${testCase.title}`)
      .map(testCase => testCase.testId)),
  ]));
}

function isWithinDirectory(root: string, candidate: string): boolean {
  return candidate === root || candidate.startsWith(`${root}${path.sep}`);
}

export async function isGeneratedTestFilePresent(projectDirectory: string, file: string, workingDirectories: string[]): Promise<boolean> {
  const root = await realpath(projectDirectory);
  const normalizedFile = file.replaceAll("\\", "/");
  if (!normalizedFile || path.isAbsolute(normalizedFile) || normalizedFile.split("/").includes("..")) return false;

  const bases = [root];
  for (const workingDirectory of workingDirectories) {
    const normalizedWorkingDirectory = workingDirectory.replaceAll("\\", "/");
    if (path.isAbsolute(normalizedWorkingDirectory) || normalizedWorkingDirectory.split("/").includes("..")) continue;
    const candidate = path.resolve(root, normalizedWorkingDirectory);
    if (!isWithinDirectory(root, candidate)) continue;
    try {
      const resolved = await realpath(candidate);
      if (isWithinDirectory(root, resolved)) bases.push(resolved);
    } catch (error) {
      if (!error || typeof error !== "object" || !("code" in error) || !["ENOENT", "ENOTDIR"].includes(String(error.code))) throw error;
    }
  }

  for (const base of new Set(bases)) {
    const candidate = path.resolve(base, normalizedFile);
    if (!isWithinDirectory(root, candidate)) continue;
    try {
      const resolved = await realpath(candidate);
      if (!isWithinDirectory(root, resolved)) continue;
      if ((await stat(resolved)).isFile()) return true;
    } catch (error) {
      if (!error || typeof error !== "object" || !("code" in error) || !["ENOENT", "ENOTDIR"].includes(String(error.code))) throw error;
    }
  }
  return false;
}

type ResolvedCatalogEntry = NonNullable<ReturnType<typeof testCatalogEntries>[number]>;

function testCatalogEntries(snapshot: Awaited<ReturnType<typeof loadSuperworkProject>>) {
  if (snapshot.testCatalogError) throw new Error(snapshot.testCatalogError);
  const catalog = snapshot.testCatalog;
  if (!catalog) return [];
  const entries = Object.values(catalog).flat();
  return entries;
}

export function selectTaskTests(
  snapshot: Awaited<ReturnType<typeof loadSuperworkProject>>,
  task: Awaited<ReturnType<typeof readProjectRoadmap>>["document"]["launchPlans"]["current"]["tasks"][number],
  strict = false,
) {
  const validDomains = new Set(snapshot.environments.flatMap(environment => environment.domains.map(domain => domain.id)));
  const validInterfaces = new Set([
    ...snapshot.environments.flatMap(environment => environment.domains.flatMap(domain => domain.interfaces.map(item => item.id))),
    ...snapshot.project.projectGraph.externalEnvironments.flatMap(environment => environment.interfaces.map(item => item.id)),
  ]);
  if (strict) for (const target of task.testTargets) {
    if (target.kind === "domain" && !validDomains.has(target.id)) throw new Error("任务复测范围必须是有效的 Domain");
    if (target.kind === "interface" && !validInterfaces.has(target.id)) throw new Error("任务复测范围必须是有效的 Interface");
    if (target.kind !== "domain" && target.kind !== "interface") throw new Error("任务复测范围必须是有效的 Domain 或 Interface");
  }
  const interfaceIds = new Set(task.testTargets.flatMap(target => {
    if (target.kind === "interface" && validInterfaces.has(target.id)) return [target.id];
    return [];
  }));
  const domainIds = new Set(task.testTargets.flatMap(target => {
    if (target.kind === "domain" && validDomains.has(target.id)) return [target.id];
    return [];
  }));
  return testCatalogEntries(snapshot).filter(entry => {
    if (!entry.owner) return false;
    const owner = entry.owner;
    if ("externalEnvironmentId" in owner) {
      if (interfaceIds.has(owner.id)) return true;
      const external = snapshot.project.projectGraph.externalEnvironments.find(item => item.id === owner.externalEnvironmentId);
      const contract = external?.interfaces.find(item => item.id === owner.id);
      return Boolean(contract?.callers.some(caller => domainIds.has(caller.domainId)));
    }
    return domainIds.has(owner.domainId) || (owner.kind === "interface" && interfaceIds.has(owner.id));
  });
}

async function resolveTestScopeEntries(projectKey: string, scope: Exclude<ReportScope, {kind:"task"}>): Promise<{ projectDirectory: string; entries: ResolvedCatalogEntry[] }> {
  assertProjectKey(projectKey);
  if (scope.kind !== "milestone" && scope.kind !== "tests" && !isTestRunScope(scope)) throw new Error("测试目标格式无效");
  const projectDirectory = await resolveProjectDirectory(projectKey);
  const snapshot = await loadSuperworkProject({ root: projectDirectory });
  if (scope.kind === "tests") {
    const catalog = new Map(testCatalogEntries(snapshot).map(entry => [entry.id, entry]));
    const entries = [...new Set(scope.ids)].map(id => {
      const entry = catalog.get(id);
      if (!entry) throw new Error("未登记的测试 ID：" + id);
      return entry;
    });
    return { projectDirectory, entries };
  }
  const scopeTargets = new Set<string>();
  if (scope.kind === "project") {
    // Project scope includes every registered test entry.
  } else if (scope.kind === "environment") {
    scopeTargets.add(`${scope.kind}:${scope.id}`);
    const environment = snapshot.environments.find(item => item.id === scope.id);
    if (!environment) throw new Error(`找不到 Environment：${scope.id}`);
    for (const domain of environment.domains) {
      scopeTargets.add(`domain:${domain.id}`);
      for (const contract of domain.interfaces) scopeTargets.add(`interface:${contract.id}`);
    }
  } else if (scope.kind === "domain" || scope.kind === "milestone") {
    const domainIds = new Set<string>();
    if (scope.kind === "domain") {
      domainIds.add(scope.id);
    } else {
      const { document } = await readProjectRoadmap(projectKey, { localOnly: true });
      if (!document.roadmap.milestones.some(milestone => milestone.id === scope.id)) {
        throw new Error(`找不到里程碑：${scope.id}`);
      }
      for (const task of document.launchPlans.current.tasks) {
        if (!task.milestoneIds.includes(scope.id)) continue;
        for (const target of task.testTargets) {
          if (target.kind === "domain") domainIds.add(target.id);
        }
      }
    }
    const domains = new Map(snapshot.environments.flatMap(item => item.domains.map(domain => [domain.id, domain] as const)));
    for (const id of domainIds) {
      const domain = domains.get(id);
      if (!domain) throw new Error(`找不到 Domain：${id}`);
      scopeTargets.add(`domain:${id}`);
      for (const contract of domain.interfaces) scopeTargets.add(`interface:${contract.id}`);
    }
  } else {
    scopeTargets.add(`${scope.kind}:${scope.id}`);
    const internal = snapshot.environments.some(environment => environment.domains.some(domain => domain.interfaces.some(contract => contract.id === scope.id)));
    const external = snapshot.project.projectGraph.externalEnvironments.some(environment => environment.interfaces.some(contract => contract.id === scope.id));
    if (!internal && !external) {
      throw new Error(`找不到 Interface：${scope.id}`);
    }
  }

  const selected = testCatalogEntries(snapshot).filter(entry => scope.kind === "project"
    || entry.targets.some(target => scopeTargets.has(`${target.kind}:${target.id}`)));
  return { projectDirectory, entries: selected };
}

export async function resolveTestScopeFiles(projectKey: string, scope: TestRunScope): Promise<string[]> {
  const { entries } = await resolveTestScopeEntries(projectKey, scope);
  return [...new Set(entries.flatMap(entry => entry.files.map(file => path.posix.join(entry.workingDirectory, file))))]
    .sort((left, right) => left.localeCompare(right));
}

const MAX_RUN_MS = 100_000;
const MAX_ENTRY_MS = 75_000;
const MAX_OUTPUT_CHARS = 10_000;

/** Internal execution limits; the MCP operation always uses the bounded production defaults. */
export type ProjectTestExecutionLimits = { maxRunMs?: number; maxEntryMs?: number };

function appendOutput(current: string, chunk: Buffer): string {
  return `${current}${chunk.toString("utf8")}`.slice(-MAX_OUTPUT_CHARS);
}

function stopChildProcess(child: ReturnType<typeof spawn>, signal: NodeJS.Signals): void {
  if (!child.pid) return;
  try { process.kill(process.platform === "win32" ? child.pid : -child.pid, signal); }
  catch (error) {
    if (!error || typeof error !== "object" || !("code" in error) || error.code !== "ESRCH") throw error;
  }
}

async function executeCatalogEntry(projectDirectory: string, projectKey: string, runId: string, entry: ResolvedCatalogEntry, timeoutMs: number): Promise<{
  exitCode: number | null; signal: NodeJS.Signals | null; stdout: string; stderr: string; timedOut: boolean; durationMs: number; error?: string;
}> {
  const startedAt = Date.now();
  const root = await realpath(projectDirectory);
  const workingDirectory = await realpath(path.resolve(root, entry.workingDirectory));
  if (workingDirectory !== root && !workingDirectory.startsWith(`${root}${path.sep}`)) {
    throw new Error(`${entry.id}: workingDirectory 越出项目根目录`);
  }
  for (const file of entry.files) {
    const absolute = await realpath(path.resolve(workingDirectory, file));
    if (absolute !== root && !absolute.startsWith(`${root}${path.sep}`)) throw new Error(`${entry.id}: 测试文件越出项目根目录：${file}`);
  }

  let stdout = "";
  let stderr = "";
  let timedOut = false;
  const executable = entry.command[0];
  const args = [...entry.command.slice(1), ...entry.files];
  const result = await new Promise<{ exitCode: number | null; signal: NodeJS.Signals | null }>((resolve, reject) => {
      const child = spawn(executable, args, {
        cwd: workingDirectory,
        shell: false,
        detached: process.platform !== "win32",
        stdio: ["ignore", "pipe", "pipe"],
        env: {
          ...process.env,
          SUPERWORK_TEST_PROJECT_KEY: projectKey,
          SUPERWORK_TEST_RUN_ID: runId,
        },
      });
      let settled = false;
      let forceKill: NodeJS.Timeout | undefined;
      const timer = setTimeout(() => {
        timedOut = true;
        stopChildProcess(child, "SIGTERM");
        forceKill = setTimeout(() => stopChildProcess(child, "SIGKILL"), 1500);
        forceKill.unref();
      }, timeoutMs);
      child.stdout.on("data", (chunk: Buffer) => { stdout = appendOutput(stdout, chunk); });
      child.stderr.on("data", (chunk: Buffer) => { stderr = appendOutput(stderr, chunk); });
      child.once("error", error => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (forceKill) clearTimeout(forceKill);
        reject(error);
      });
      child.once("close", (code, signal) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (forceKill) clearTimeout(forceKill);
        resolve({ exitCode: code, signal });
      });
    });
  return { ...result, stdout, stderr, timedOut, durationMs: Date.now() - startedAt };
}

const verdictSchema = z.object({
  state: z.enum(["passed", "failed", "review"]),
  reason: z.string().trim().min(1).max(4000),
  evidence: z.string().trim().min(1).max(4000).optional(),
}).strict();

function judgeResult(judge: ResolvedCatalogEntry["judge"], result: Awaited<ReturnType<typeof executeCatalogEntry>>,
  noTests: boolean): { state: TestCaseResult["state"]; detail?: string } {
  if (result.exitCode !== 0 || result.timedOut) return { state: "failed" };
  if (noTests) return { state: "failed", detail: "命令未发现任何测试" };
  if (judge === "exit-code") return { state: "passed" };
  try {
    const verdict = verdictSchema.parse(JSON.parse(result.stdout.trimEnd().split("\n").at(-1) ?? ""));
    return { state: verdict.state, detail: [verdict.reason, verdict.evidence].filter(Boolean).join("\n") };
  } catch {
    return { state: "failed", detail: "判定程序没有输出有效的 JSON 结论" };
  }
}

/** Only catalog IDs are executable. Native reporter subcases remain drill-down evidence. */
export async function unfinishedTests(projectKey: string) {
  const status = await readCurrentProjectTestStatus(projectKey);
  const snapshot = await loadSuperworkProject({ projectName: projectKey, includeSourceLineCounts: false });
  const registered = new Set(testCatalogEntries(snapshot).map(entry => entry.id));
  const items = status.cases.filter(item => registered.has(item.testId));
  const pendingReviews = status.cases.filter(item => item.state === "review")
    .map(item => ({ testId: item.testId, runId: item.latestRunId }));
  const ids = items.filter(item => item.state === "failed" || item.state === "untested").map(item => item.testId);
  return { ids, pendingReviews, summary: status.summary, state: status.state };
}

// A gate retry must not overwrite the decision it just requested.
export async function runAcceptanceGate(projectKey: string, scope: { kind: "project" } | { kind: "milestone"; id: string }) {
  const { projectDirectory, entries } = await resolveTestScopeEntries(projectKey, scope);
  if (entries.length) {
    const index = await withProjectWriteQueue(projectKey, () => loadTestRunIndexUnlocked(projectKey));
    const runId = index.latestCases[entries[0].id]?.runId;
    if (runId && entries.every(entry => index.latestCases[entry.id]?.runId === runId)) {
      const previous = await readTestRunReportFile(projectKey, runId).catch(() => null);
      if (previous?.complete && previous.scope.kind === scope.kind &&
          (scope.kind === "project" || (previous.scope.kind === "milestone" && previous.scope.id === scope.id)) &&
          previous.cases.length === entries.length && previous.cases.some(item => item.requiresReview) &&
          previous.cases.every(item => item.state === "passed" || item.state === "review") &&
          previous.commit === gitOutput(projectDirectory, ["rev-parse", "HEAD"])) {
        const { fingerprints } = await captureTestSourceFingerprints(projectKey);
        if (previous.cases.every(item => isTestCaseFresh(item.sourceScopes, previous.sourceFingerprints, fingerprints))) {
          return previous;
        }
      }
    }
  }
  return runProjectTests(projectKey, scope);
}

export async function runProjectTests(projectKey: string, scope: ReportScope, limits: ProjectTestExecutionLimits = {}): Promise<TestRunReport> {
  const { projectDirectory, entries } = scope.kind === "task"
    ? await (async () => {
      const { document } = await readProjectRoadmap(projectKey, { localOnly: true });
      const task = document.launchPlans.current.tasks.find(item => item.id === scope.id);
      if (!task) throw new Error("找不到当前任务");
      const projectDirectory = await resolveProjectDirectory(projectKey);
      const snapshot = await loadSuperworkProject({ root: projectDirectory, includeSourceLineCounts: false });
      return { projectDirectory, entries: selectTaskTests(snapshot, task, true) };
    })()
    : await resolveTestScopeEntries(projectKey, scope);
  if (!entries.length) throw new Error("所选范围没有登记测试项");
  const sourceState = await captureTestSourceFingerprints(projectKey);
  const runId = randomUUID();
  const startedAt = new Date().toISOString();
  const git = spawnSync("git", ["rev-parse", "HEAD"], { cwd: projectDirectory, encoding: "utf8", timeout: 2000 });
  const commit = git.status === 0 && /^[a-f0-9]{7,40}$/iu.test(git.stdout.trim()) ? git.stdout.trim() : null;
  const cases: TestCaseResult[] = [];
  const maxRunMs = limits.maxRunMs ?? MAX_RUN_MS;
  const maxEntryMs = limits.maxEntryMs ?? MAX_ENTRY_MS;
  const runDeadline = Date.now() + maxRunMs;
  let timedOut = false;
  const executions = new Map<string, Awaited<ReturnType<typeof executeCatalogEntry>>>();
  for (const entry of entries) {
    const ownerScope = entry.owner && (entry.owner.kind === "interface" ? "interface:" + entry.owner.id : "domain:" + entry.owner.domainId);
    const sourceScopes = [...new Set([...(ownerScope ? [ownerScope] : []),
      ...entry.targets.map(target => target.kind + ":" + target.id), "suite:" + entry.id])];
    const invocation = JSON.stringify([path.normalize(entry.workingDirectory), ...entry.command, ...entry.files]);
    const cached = executions.get(invocation);
    const remaining = runDeadline - Date.now();
    if (!cached && remaining <= 0) {
      timedOut = true;
      cases.push({
        testId: entry.id, title: entry.title, state: "untested", expectedOutput: entry.expectedOutput,
        actualOutput: "全局测试运行时限已到；该测试条目未启动。", targetIds: entry.targets.map(target => target.id),
        sourceScopes, requiresReview: false, review: { state: "not-required" },
        events: [{ type: "test:untested", message: "全局测试运行时限已到；该测试条目未启动。", at: new Date().toISOString() }],
      });
      continue;
    }
    let result: Awaited<ReturnType<typeof executeCatalogEntry>>;
    try {
      result = cached ?? await executeCatalogEntry(projectDirectory, projectKey, runId, entry, Math.min(maxEntryMs, remaining));
    } catch (error) {
      result = {
        exitCode: 126, signal: null, stdout: "", stderr: "", timedOut: false,
        durationMs: 0,
        error: error instanceof Error ? error.message : String(error),
      };
    }
    executions.set(invocation, result);
    const noTests = entry.command.includes("--test") && /^(?:ℹ |# )?tests 0\s*$/mu.test(result.stdout);
    const { state, detail } = judgeResult(entry.judge, result, noTests);
    const output = [
      `工作目录：${entry.workingDirectory}`,
      `命令参数：${JSON.stringify([...entry.command, ...entry.files])}`,
      `退出码：${result.exitCode ?? result.signal ?? "unknown"}${result.timedOut ? "（超时终止）" : ""}`,
      result.error ? `启动错误：${result.error}` : "",
      result.stdout.trim() ? `stdout:\n${result.stdout.trim()}` : "",
      result.stderr.trim() ? `stderr:\n${result.stderr.trim()}` : "",
      detail,
    ].filter(Boolean).join("\n\n").slice(-20_500);
    cases.push({
      testId: entry.id, title: entry.title, file: entry.files.length === 1 ? `${entry.workingDirectory}/${entry.files[0]}` : undefined,
      state, expectedOutput: entry.expectedOutput, actualOutput: output, durationMs: cached ? 0 : result.durationMs,
      targetIds: entry.targets.map(target => target.id), sourceScopes, requiresReview: state === "review",
      review: { state: state === "review" ? "pending" : "not-required" },
      events: [
        ...(result.stdout.trim() ? [{ type: "test:stdout", message: result.stdout.trim() }] : []),
        ...(result.stderr.trim() ? [{ type: "test:stderr", message: result.stderr.trim() }] : []),
        ...(result.error ? [{ type: "test:spawn-error", message: result.error }] : []),
        { type: state === "passed" ? "test:pass" : state === "failed" ? "test:fail" : state === "review" ? "test:review" : "test:untested", message: output, at: new Date().toISOString() },
      ],
    });
  }

  const summary = { total: cases.length, passed: 0, failed: 0, review: 0, untested: 0 };
  for (const item of cases) summary[item.state] += 1;
  const complete = !timedOut;
  const report: TestRunReport = {
    schemaVersion: 5,
    runId,
    projectKey,
    scope,
    commit,
    startedAt,
    finishedAt: new Date().toISOString(),
    state: !complete ? "untested" : summary.failed ? "failed" : summary.untested ? "untested" : summary.review ? "review" : "passed",
    exitCode: complete ? (summary.failed ? 1 : 0) : 124,
    complete,
    summary,
    sourceFingerprints: sourceState.fingerprints,
    cases,
  };
  await ingestTestRun(report);
  return report;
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

function gitOutput(projectDirectory: string, args: string[]): string | null {
  const result = spawnSync("git", args, { cwd: projectDirectory, encoding: "utf8", timeout: 4000 });
  return result.status === 0 ? result.stdout.trim() : null;
}

function localTagCommit(projectDirectory: string, tag: string): string | null {
  if (!/^alpha-\d+\.\d+$/u.test(tag)) return null;
  const commit = gitOutput(projectDirectory, ["rev-parse", "--verify", `refs/tags/${tag}^{commit}`]);
  return commit && /^[a-f0-9]{7,40}$/iu.test(commit) ? commit : null;
}

function nearestAncestorReleaseTag(projectDirectory: string, revision: string): { tag: string; commit: string } | null {
  const tag = gitOutput(projectDirectory, ["describe", "--tags", "--abbrev=0", "--match", "alpha-[0-9]*", revision]);
  if (!tag || !/^alpha-\d+\.\d+$/u.test(tag)) return null;
  const commit = localTagCommit(projectDirectory, tag);
  return commit ? { tag, commit } : null;
}

function commitsInRange(projectDirectory: string, upper: string, lower?: string): Set<string> {
  const args = ["rev-list", upper];
  if (lower) args.push(`^${lower}`);
  const output = gitOutput(projectDirectory, args);
  return new Set((output ?? "").split(/\s+/u).filter(commit => /^[a-f0-9]{7,40}$/iu.test(commit)));
}

function containsRetainedCommit(retained: RetainedVersionCommits, commit: string): boolean {
  if (retained.current.has(commit) || retained.previous.has(commit)) return true;
  let matches = 0;
  for (const candidate of [...retained.current, ...retained.previous]) {
    if (candidate.startsWith(commit) && ++matches > 1) return false;
  }
  return matches === 1;
}

async function retainedVersionCommits(projectKey: string): Promise<RetainedVersionCommits | null> {
  const projectDirectory = await resolveProjectDirectory(projectKey);
  const head = gitOutput(projectDirectory, ["rev-parse", "HEAD"]);
  if (!head || !/^[a-f0-9]{7,40}$/iu.test(head)) return null;
  const roadmap = await readProjectRoadmap(projectKey);
  const plannedTag = roadmap.document.launchPlans.current.tag ?? "";
  const plannedCommit = localTagCommit(projectDirectory, plannedTag);
  const headHasPlannedTag = Boolean(plannedCommit && gitOutput(projectDirectory, ["merge-base", "--is-ancestor", plannedCommit, head]) === "");
  const currentAnchor = headHasPlannedTag
    ? { tag: plannedTag, commit: plannedCommit! }
    : nearestAncestorReleaseTag(projectDirectory, head);
  if (!currentAnchor) return null;

  const previousAnchor = nearestAncestorReleaseTag(projectDirectory, `${currentAnchor.tag}^`);
  const olderPreviousAnchor = previousAnchor
    ? nearestAncestorReleaseTag(projectDirectory, `${previousAnchor.tag}^`)
    : null;
  const current = commitsInRange(projectDirectory, head, headHasPlannedTag ? previousAnchor?.commit : currentAnchor.commit);
  const previous = headHasPlannedTag
    ? (previousAnchor ? commitsInRange(projectDirectory, previousAnchor.commit, olderPreviousAnchor?.commit) : new Set<string>())
    : commitsInRange(projectDirectory, currentAnchor.commit, previousAnchor?.commit);
  return { current, previous };
}

async function pruneExpiredReports(projectKey: string): Promise<void> {
  const directory = reportDirectory(projectKey);
  let files: string[];
  try { files = (await readdir(directory)).filter(file => /^[a-zA-Z0-9-]{16,80}\.json$/u.test(file)); }
  catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return; throw error; }
  const retained = await retainedVersionCommits(projectKey);
  if (!retained) return;
  for (const file of files) {
    let report: unknown;
    try { report = JSON.parse(await readFile(path.join(directory, file), "utf8")); }
    catch { continue; }
    const runId = file.slice(0, -5);
    const parsedReport = isReport(report) && report.projectKey === projectKey && report.runId === runId ? report : null;
    if (!parsedReport) continue;
    const keep = Boolean(parsedReport.commit && containsRetainedCommit(retained, parsedReport.commit));
    if (!keep) await unlink(path.join(directory, file)).catch(() => undefined);
  }
}

async function writeJsonAtomically(destination: string, value: unknown): Promise<void> {
  const temporary = `${destination}.${randomUUID()}.tmp`;
  await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, { flag: "wx", mode: 0o600 });
  await rename(temporary, destination);
}

async function rebuildTestRunIndex(projectKey: string): Promise<TestRunIndex> {
  await pruneExpiredReports(projectKey);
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
  await pruneExpiredReports(projectKey);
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
  if (report.commit !== null && !/^[a-f0-9]{7,40}$/iu.test(report.commit)) throw new Error("commit 必须是 Git SHA 或 null");
  const directory = reportDirectory(report.projectKey);
  await mkdir(directory, { recursive: true });
  await pruneExpiredReports(report.projectKey);
  const retained = await retainedVersionCommits(report.projectKey);
  if (retained && report.commit === null) {
    throw new Error("测试报告缺少 Git commit，无法归入当前 Plan 或上一已发布版本");
  }
  if (report.commit !== null && retained && !containsRetainedCommit(retained, report.commit)) {
    throw new Error("测试报告 commit 不在当前 Plan 与上一已发布版本的保留窗口内");
  }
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

async function readTestRunReportFile(projectKey: string, runId: string): Promise<TestRunReport> {
  assertProjectKey(projectKey);
  if (!/^[a-zA-Z0-9-]{16,80}$/u.test(runId)) throw new Error("runId 格式无效");
  await resolveProjectDirectory(projectKey);
  const report = JSON.parse(await readFile(path.join(reportDirectory(projectKey), `${runId}.json`), "utf8")) as unknown;
  if (!isReport(report) || report.projectKey !== projectKey || report.runId !== runId) throw new Error("找不到指定的测试运行");
  return report;
}

export async function readProjectTestRun(projectKey: string, runId: string): Promise<TestRunReport> {
  assertProjectKey(projectKey);
  await withProjectWriteQueue(projectKey, () => loadTestRunIndexUnlocked(projectKey));
  return readTestRunReportFile(projectKey, runId);
}

export async function readCurrentProjectTestStatus(projectKey: string): Promise<CurrentTestStatus> {
  assertProjectKey(projectKey);
  const projectDirectory = await resolveProjectDirectory(projectKey);
  const [{ fingerprints, revision }, index, snapshot] = await Promise.all([
    captureTestSourceFingerprints(projectKey),
    withProjectWriteQueue(projectKey, () => loadTestRunIndexUnlocked(projectKey)),
    loadSuperworkProject({ root: projectDirectory }),
  ]);
  const runIds = [...new Set(Object.values(index.latestCases).map(item => item.runId))];
  const reports = await Promise.all(runIds.map(async runId => {
    try { return await readTestRunReportFile(projectKey, runId); }
    catch { return null; }
  }));
  const supersededGeneratedIds = new Set<string>();
  const retiredGeneratedIds = new Set<string>();
  const generatedFilePresence = new Map<string, Promise<boolean>>();
  const catalogEntries = testCatalogEntries(snapshot);
  const currentCatalogIds = new Set(catalogEntries.map(entry => entry.id));
  const currentGeneratedFiles = new Set(catalogEntries
    .flatMap(entry => entry.files.map(file => path.posix.join(entry.workingDirectory.replaceAll("\\", "/"), file).replace(/^\.\//u, ""))));
  const isCurrentCatalogCase = (testCase: TestCaseResult): boolean => {
    if (currentCatalogIds.has(testCase.testId)) return true;
    if (!testCase.file || !testCase.title || testCase.testId !== `${testCase.file}#${testCase.title}`) return false;
    return [...currentGeneratedFiles].some(registeredFile => registeredFile === testCase.file
      || registeredFile.endsWith(`/${testCase.file}`)
      || testCase.file!.endsWith(`/${registeredFile}`));
  };
  const currentWorkingDirectories = [...new Set(catalogEntries
    .map(entry => entry.workingDirectory))];
  for (const report of reports) {
    if (!report) continue;
    for (const testCase of report.cases) {
      if (!testCase.file || !testCase.title) continue;
      const generatedIdForCase = `${testCase.file}#${testCase.title}`;
      if (testCase.testId !== generatedIdForCase) supersededGeneratedIds.add(generatedIdForCase);
      else {
        if (!generatedFilePresence.has(testCase.file)) {
          generatedFilePresence.set(testCase.file, isGeneratedTestFilePresent(projectDirectory, testCase.file, currentWorkingDirectories));
        }
        if (!await generatedFilePresence.get(testCase.file)) retiredGeneratedIds.add(testCase.testId);
      }
    }
  }
  const latestCases = new Map<string, { result: TestCaseResult; report: TestRunReport }>();
  const currentSourceScopes = new Set([
    `project:${snapshot.project.id}`,
    ...snapshot.project.projectGraph.externalEnvironments.flatMap(e => e.interfaces.map(i => "interface:" + i.id)),
    ...snapshot.environments.map(environment => `environment:${environment.id}`),
    ...snapshot.environments.flatMap(environment => environment.domains.map(domain => `domain:${domain.id}`)),
    ...snapshot.environments.flatMap(environment => environment.domains.flatMap(domain => domain.interfaces.map(contract => `interface:${contract.id}`))),
  ]);
  const latestGeneratedIdsByFile = selectLatestGeneratedIdsByFile(reports, currentGeneratedFiles);
  for (const report of reports) {
    if (!report) continue;
    for (const testCase of report.cases) {
      if (!isCurrentCatalogCase(testCase)) continue;
      if (supersededGeneratedIds.has(testCase.testId)) continue;
      if (retiredGeneratedIds.has(testCase.testId)) continue;
      if (testCase.sourceScopes.length > 0 && !testCase.sourceScopes.some(scope => currentSourceScopes.has(scope))) continue;
      const generatedFile = testCase.file && testCase.title && testCase.testId === `${testCase.file}#${testCase.title}`
        ? testCase.file
        : null;
      const currentIdsInFile = generatedFile ? latestGeneratedIdsByFile.get(generatedFile) : undefined;
      if (currentIdsInFile && !currentIdsInFile.has(testCase.testId)) continue;
      const pointer = index.latestCases[testCase.testId];
      if (pointer?.runId === report.runId) latestCases.set(testCase.testId, { result: testCase, report });
    }
  }

  const observedAt = new Date().toISOString();
  const cases: TestCaseResult[] = [...latestCases.values()].map(({ result, report }) => ({ ...resolveCurrentTestCase(result, report.sourceFingerprints, fingerprints, observedAt), latestRunId: report.runId, finishedAt: report.finishedAt }));
  for (const entry of catalogEntries) {
    if (latestCases.has(entry.id)) continue;
    cases.push({ testId: entry.id, title: entry.title, state: "untested", freshness: "never",
      expectedOutput: entry.expectedOutput, actualOutput: "暂无该套件的运行记录", targetIds: entry.targets.map(t => t.id),
      sourceScopes: entry.targets.map(t => t.kind + ":" + t.id), requiresReview: false, review: { state: "not-required" }, events: [] });
  }
  cases.sort((a,b) => a.testId.localeCompare(b.testId));
  const summary = { total: cases.length, passed: 0, failed: 0, review: 0, untested: 0 };
  for (const testCase of cases) summary[testCase.state] += 1;
  const state = summary.failed > 0 ? "failed" : summary.total === 0 || summary.untested > 0 ? "untested" : summary.review ? "review" : "passed";
  const ownedTests = catalogEntries.flatMap(({ id, title, owner, verification, expectedOutput, judge }) =>
    owner ? [{ id, title, owner, verification, expectedOutput, judge }] : []);
  return { projectKey, observedAt, sourceRevision: revision, state, summary, cases, ownedTests };
}

export function resolveCurrentTestCase(result: TestCaseResult, recorded: TestSourceFingerprints, current: TestSourceFingerprints, observedAt: string): TestCaseResult {
  if (isTestCaseFresh(result.sourceScopes, recorded, current)) return { ...structuredClone(result), freshness: result.state === "untested" ? "not-run" : "current" };
  const reason = "自本次证据采集后，关联源码或测试目标发生变化；此前结果保留在运行历史中，当前状态已重置为未测。";
  return {
    ...structuredClone(result),
    state: "untested",
    freshness: "stale", actualOutput: reason, previousActualOutput: result.actualOutput,
    requiresReview: false, review: { state: "not-required" },
    events: [...result.events, { type: "test:invalidated", message: reason, at: observedAt }],
  };
}

export async function readTaskTestTargets(projectKey: string, snapshot: Awaited<ReturnType<typeof loadSuperworkProject>>, targets: TestRunScope[], selectedIds: string[] = []) {
  if (!targets.length && !selectedIds.length) return { targets: [] };
  try {
    const status = await readCurrentProjectTestStatus(projectKey);
    const tests = status.cases.filter(entry => selectedIds.includes(entry.testId))
      .map(({ testId, state, freshness }) => ({ testId, state, freshness }));
    return { observedAt: status.observedAt, sourceRevision: status.sourceRevision, tests, targets: targets.map(target => {
      try {
        const { state, summary } = selectCurrentTestStatus(status, { targetIds: testScopeIds(snapshot, target), limit: 1 });
        return { target, state, summary };
      } catch (error) { return { target, error: String(error) }; }
    }) };
  } catch (error) { return { error: String(error), targets }; }
}

export function testScopeIds(snapshot: Awaited<ReturnType<typeof loadSuperworkProject>>, target: TestRunScope) {
  if (target.kind === "project") return undefined;
  if (target.kind === "environment") {
    const environment = snapshot.environments.find(item => item.id === target.id);
    if (!environment) throw new Error(`找不到 Environment：${target.id}`);
    return [environment.id, ...environment.domains.flatMap(domain => [domain.id, ...domain.interfaces.map(item => item.id)])];
  } else if (target.kind === "domain") {
    const domain = snapshot.environments.flatMap(item => item.domains).find(item => item.id === target.id);
    if (!domain) throw new Error(`找不到 Domain：${target.id}`);
    return [domain.id, ...domain.interfaces.map(item => item.id)];
  } else {
    const found = snapshot.environments.some(environment => environment.domains.some(domain => domain.interfaces.some(item => item.id === target.id)));
    if (!found && !snapshot.project.projectGraph.externalEnvironments.some(e => e.interfaces.some(i => i.id === target.id))) throw new Error(`找不到 Interface：${target.id}`);
    return [target.id];
  }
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
    review: filtered.filter(item => item.state === "review").length,
    untested: filtered.filter(item => item.state === "untested").length,
  } : status.summary;
  const state = summary.failed > 0 ? "failed" : summary.total === 0 || summary.untested > 0 ? "untested" : summary.review ? "review" : "passed";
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
    const index = await loadTestRunIndexUnlocked(input.projectKey);
    const report = await readTestRunReportFile(input.projectKey, input.runId);
    const testCase = report.cases.find(item => item.testId === input.testId);
    if (!testCase) throw new Error("找不到指定的 testId");
    if (testCase.state !== "review" || testCase.review.state !== "pending") throw new Error("此项不处于待复核状态");
    const current = await captureTestSourceFingerprints(input.projectKey);
    if (index.latestCases[input.testId]?.runId !== input.runId ||
        !isTestCaseFresh(testCase.sourceScopes, report.sourceFingerprints, current.fingerprints)) {
      throw new Error("测试证据已过期，请重新运行");
    }
    if (!input.rationale.trim() || !input.evidence.trim()) throw new Error("语义审查必须包含理由与证据");
    testCase.review = { state: input.decision, rationale: input.rationale, evidence: input.evidence, decidedAt: new Date().toISOString() };
    testCase.state = input.decision === "accepted" ? "passed" : "failed";
    report.summary.review--;
    report.summary[testCase.state]++;
    if (report.complete) {
      report.exitCode = report.summary.failed ? 1 : 0;
      report.state = report.summary.failed ? "failed" : report.summary.untested ? "untested" : report.summary.review ? "review" : "passed";
    }
    await persistReportUnlocked(testRunReportSchema.parse(report));
    return testCase;
  });
}
