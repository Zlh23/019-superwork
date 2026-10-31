import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { mkdir, readFile, readdir, realpath, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { loadSuperworkProject, resolveProjectDirectory } from "@/ProjectData/localWorkspaceData";
import { publishProjectRealtimeEvent } from "@/ProjectData/projectEventHub";
import type { TestCaseResult, TestRunReport, TestRunScope, TestRunSummary } from "./testRunContract";

const coreRoot = path.resolve(process.cwd());
const repositoryRoot = path.dirname(coreRoot);
const reportRoot = path.join(coreRoot, "test-results", "superwork-runs");
const keyPattern = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,100}$/u;

function assertProjectKey(value: string): void {
  if (!keyPattern.test(value)) throw new Error("projectKey 格式无效");
}

function reportDirectory(projectKey: string): string {
  assertProjectKey(projectKey);
  return path.join(reportRoot, projectKey);
}

function isTestRunScope(value: unknown): value is TestRunScope {
  if (!value || typeof value !== "object") return false;
  const scope = value as { kind?: unknown; id?: unknown };
  if (scope.kind === "project") return !Object.hasOwn(scope, "id");
  return ["environment", "domain", "interface"].includes(typeof scope.kind === "string" ? scope.kind : "")
    && typeof scope.id === "string" && scope.id.length > 0;
}

function isReport(value: unknown): value is TestRunReport {
  if (!value || typeof value !== "object") return false;
  const report = value as Partial<TestRunReport>;
  return report.schemaVersion === 3 && typeof report.runId === "string" && typeof report.projectKey === "string"
    && isTestRunScope(report.scope)
    && typeof report.commit === "string" && Array.isArray(report.cases) && typeof report.complete === "boolean"
    && report.cases.every(item => typeof item.testId === "string" && ["passed", "failed", "untested"].includes(item.state)
      && typeof item.expectedOutput === "string" && item.expectedOutput.trim().length > 0
      && typeof item.actualOutput === "string" && item.actualOutput.trim().length > 0)
    && Boolean(report.summary && ["total", "passed", "failed", "untested"].every(key => Number.isInteger(report.summary?.[key as keyof TestRunReport["summary"]])));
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

function targetIdsInText(text: string): string[] {
  return [...text.matchAll(/(?:Interface|Domain|Environment|Project)\s+`([^`]+)`/gu)].map(match => match[1]);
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
  const scopeIds = new Set<string>([scope.id]);
  if (scope.kind === "environment") {
    const environment = snapshot.environments.find(item => item.id === scope.id);
    if (!environment) throw new Error(`找不到 Environment：${scope.id}`);
    for (const domain of environment.domains) {
      scopeIds.add(domain.id);
      for (const contract of domain.interfaces) scopeIds.add(contract.id);
    }
  } else if (scope.kind === "domain") {
    const domain = snapshot.environments.flatMap(item => item.domains).find(item => item.id === scope.id);
    if (!domain) throw new Error(`找不到 Domain：${scope.id}`);
    for (const contract of domain.interfaces) scopeIds.add(contract.id);
  } else if (!snapshot.environments.some(environment => environment.domains.some(domain => domain.interfaces.some(contract => contract.id === scope.id)))) {
    throw new Error(`找不到 Interface：${scope.id}`);
  }

  const catalogPath = path.join(projectDirectory, ".Superwork", "domains", "project-validation.json");
  const catalog = JSON.parse(await readFile(catalogPath, "utf8")) as { features?: Array<{ id?: string; sections?: Array<{ title?: string; contentMarkdown?: string }> }> };
  if (!Array.isArray(catalog.features)) throw new Error("ProjectValidation 测试目录格式无效");
  const selected = new Set<string>();
  for (const feature of catalog.features) {
    if (!feature.id?.startsWith("test-")) continue;
    const targetText = feature.sections?.find(section => section.title === "关联目标")?.contentMarkdown || "";
    if (!targetIdsInText(targetText).some(id => scopeIds.has(id))) continue;
    const validation = feature.sections?.find(section => section.title === "验证方法")?.contentMarkdown || "";
    for (const match of validation.matchAll(/(?:Core\/)?test\/[\w./-]+\.test\.mjs/gu)) {
      selected.add(match[0].replace(/^Core\//u, ""));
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

async function save(report: TestRunReport): Promise<void> {
  assertProjectKey(report.projectKey);
  if (!/^[a-f0-9]{7,40}$/iu.test(report.commit)) throw new Error("commit 必须是 Git SHA");
  const directory = reportDirectory(report.projectKey);
  await mkdir(directory, { recursive: true });
  const destination = path.join(directory, `${report.runId}.json`);
  const temporary = `${destination}.${randomUUID()}.tmp`;
  await writeFile(temporary, `${JSON.stringify(report, null, 2)}\n`, { flag: "wx", mode: 0o600 });
  await rename(temporary, destination);
  publishProjectRealtimeEvent(report.projectKey, ["tests"]);
}

export async function ingestTestRun(value: unknown): Promise<{ runId: string; stored: true }> {
  if (!isReport(value)) throw new Error("测试运行报告格式无效");
  if (!/^[a-zA-Z0-9-]{16,80}$/u.test(value.runId)) throw new Error("runId 格式无效");
  await resolveProjectDirectory(value.projectKey);
  await save(value);
  return { runId: value.runId, stored: true };
}

export async function listProjectTestRuns(projectKey: string, limit = 30): Promise<TestRunSummary[]> {
  await resolveProjectDirectory(projectKey);
  const directory = reportDirectory(projectKey);
  let files: string[];
  try { files = (await readdir(directory)).filter(file => file.endsWith(".json")); }
  catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return []; throw error; }
  const reports = await Promise.all(files.map(async file => {
    try {
      const parsed: unknown = JSON.parse(await readFile(path.join(directory, file), "utf8"));
      return isReport(parsed) && parsed.projectKey === projectKey ? parsed : null;
    } catch { return null; }
  }));
  return reports.filter((item): item is TestRunReport => item !== null)
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt)).slice(0, Math.max(1, Math.min(100, limit)))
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
  const report = await readProjectTestRun(input.projectKey, input.runId);
  const testCase = report.cases.find(item => item.testId === input.testId);
  if (!testCase) throw new Error("找不到指定的 testId");
  if (!testCase.requiresReview) throw new Error("此测试项不需要语义审查");
  if (!input.rationale.trim() || !input.evidence.trim()) throw new Error("语义审查必须包含理由与证据");
  testCase.review = { state: input.decision, rationale: input.rationale, evidence: input.evidence, decidedAt: new Date().toISOString() };
  await save(report);
  return testCase;
}
