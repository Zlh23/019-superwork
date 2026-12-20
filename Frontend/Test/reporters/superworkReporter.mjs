import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";

function safeError(error) {
  if (!error) return undefined;
  return {
    name: error.name,
    message: error.message,
    stack: error.stack,
    cause: error.cause ? safeError(error.cause) : undefined,
    actual: error.actual,
    expected: error.expected,
    operator: error.operator,
  };
}

function identifier(file, title) {
  const relative = file ? path.relative(process.cwd(), file).split(path.sep).join("/") : "unknown";
  return `${relative}#${title}`;
}

function registeredMetadata(file, title) {
  const registry = process.env.SUPERWORK_TEST_REGISTRY;
  if (!registry) return undefined;
  try {
    const normalizedFile = path.resolve(file || "");
    const entries = readFileSync(registry, "utf8").split(/\r?\n/u).filter(Boolean).map(line => JSON.parse(line));
    return entries.find(entry => path.resolve(entry.file) === normalizedFile && entry.title === title)
      || (entries.filter(entry => entry.title === title).length === 1 ? entries.find(entry => entry.title === title) : undefined);
  } catch { return undefined; }
}

function documentedCoverageByFile() {
  try {
    const projectRoot = path.dirname(process.cwd());
    const document = JSON.parse(readFileSync(path.join(projectRoot, ".Superwork", "test.json"), "utf8"));
    const coverage = new Map();
    const catalog = document.testCatalog;
    if (!catalog) return { coverage, sourceScopesByTestId: new Map() };
    const sourceScopesByTestId = new Map();
    for (const entry of Object.values(catalog).flat()) {
      const targetIds = entry.targets.map(target => target.id);
      const sourceScopes = entry.targets.map(target => `${target.kind}:${target.id}`);
      sourceScopes.push("suite:" + entry.id);
      if (entry.owner) sourceScopes.push(entry.owner.kind === "interface" ? "interface:" + entry.owner.id : "domain:" + entry.owner.domainId);
      sourceScopesByTestId.set(entry.id, [...new Set(sourceScopes)]);
      for (const relativeFile of entry.files) {
        const existing = coverage.get(relativeFile) || { targetIds: [], expectations: [], sourceScopes: [] };
        existing.targetIds = [...new Set([...existing.targetIds, ...targetIds])];
        existing.sourceScopes = [...new Set([...existing.sourceScopes, ...sourceScopes])];
        existing.expectations.push(`${entry.title}：${entry.expectedOutput.trim()}`);
        coverage.set(relativeFile, existing);
      }
    }
    return { coverage, sourceScopesByTestId };
  } catch { return { coverage: new Map(), sourceScopesByTestId: new Map() }; }
}

export default async function* superworkReporter(source) {
  const startedAt = process.env.SUPERWORK_TEST_STARTED_AT || new Date().toISOString();
  const cases = [];
  const pendingEvents = new Map();
  const { coverage: coverageByFile, sourceScopesByTestId } = documentedCoverageByFile();
  const now = () => new Date().toISOString();

  for await (const event of source) {
    const data = event.data || {};
    const file = data.file || "";
    const eventKey = `${file}:${data.line || ""}`;
    if (["test:diagnostic", "test:stdout", "test:stderr"].includes(event.type)) {
      const queue = pendingEvents.get(eventKey) || [];
      queue.push({ type: event.type, message: data.message, at: now() });
      pendingEvents.set(eventKey, queue);
    }

    if (event.type === "test:complete" && data.details?.type !== "suite" && !(file && data.name === path.relative(process.cwd(), file).split(path.sep).join("/"))) {
      const title = data.name || "未命名测试";
      const metadata = registeredMetadata(file, title);
      const targetFile = metadata?.file ? path.relative(process.cwd(), metadata.file).split(path.sep).join("/") : file ? path.relative(process.cwd(), file).split(path.sep).join("/") : "";
      const resultState = data.details?.skip || data.details?.todo ? "untested" : data.details?.passed ? "passed" : "failed";
      const documentedCoverage = coverageByFile.get(targetFile);
      const targetIds = metadata?.targetIds || documentedCoverage?.targetIds || [];
      const sourceScopes = sourceScopesByTestId.get(metadata?.testId)
        || documentedCoverage?.sourceScopes
        || [`project:${process.env.SUPERWORK_PROJECT_ID || process.env.SUPERWORK_PROJECT_KEY || "unknown"}`];
      const expectedOutput = metadata?.expectedOutput || [
        `用例：${title}`,
        ...(documentedCoverage?.expectations || []),
      ].join("\n\n");
      const duration = Number.isFinite(data.details?.duration_ms) ? `${Math.round(data.details.duration_ms)} ms` : "";
      const error = data.details?.error ? safeError(data.details.error) : undefined;
      const capturedEvents = pendingEvents.get(`${file}:${data.line || ""}`) || [];
      const capturedOutput = capturedEvents
        .filter(item => item.message)
        .map(item => `${item.type}: ${item.message}`)
        .join("\n");
      const actualOutput = resultState === "passed"
        ? `断言通过${duration ? `（${duration}）` : ""}。${capturedOutput ? `\n捕获的诊断与输出：\n${capturedOutput}` : "\n没有额外诊断或 stdout/stderr；Node.js 测试运行器确认用例完成且断言通过。"}`
        : resultState === "untested"
          ? `本次运行未执行该用例${data.details?.skip ? `：${String(data.details.skip)}` : data.details?.todo ? "：标记为 todo" : "。"}`
          : error?.stack || error?.message || "Node.js 测试运行器报告用例失败，但没有返回异常详情。";
      const events = [
        ...capturedEvents,
        ...(error ? [{ type: "test:fail", error, at: now() }] : []),
        { type: "test:result", message: actualOutput, at: now() },
      ];
      cases.push({
        testId: metadata?.testId || identifier(file, title),
        title,
        file: metadata?.file ? path.relative(process.cwd(), metadata.file).split(path.sep).join("/") : file ? path.relative(process.cwd(), file).split(path.sep).join("/") : undefined,
        line: data.line,
        state: resultState === "passed" && metadata?.requiresReview ? "review" : resultState,
        expectedOutput: expectedOutput.trim() || `用例：${title}`,
        actualOutput,
        durationMs: data.details?.duration_ms,
        targetIds,
        sourceScopes,
        requiresReview: resultState === "passed" && Boolean(metadata?.requiresReview),
        review: { state: resultState === "passed" && metadata?.requiresReview ? "pending" : "not-required" },
        events,
      });
      pendingEvents.delete(`${file}:${data.line || ""}`);
    }
  }

  const tally = { total: cases.length, passed: 0, failed: 0, review: 0, untested: 0 };
  for (const item of cases) tally[item.state] += 1;
  const report = {
    schemaVersion: 5,
    runId: process.env.SUPERWORK_TEST_RUN_ID || randomUUID(),
    projectKey: process.env.SUPERWORK_PROJECT_KEY || "019-superwork",
    scope: JSON.parse(process.env.SUPERWORK_TEST_SCOPE || '{"kind":"project"}'),
    commit: process.env.SUPERWORK_TEST_COMMIT || "",
    startedAt,
    finishedAt: now(),
    state: tally.failed ? "failed" : tally.untested ? "untested" : tally.review ? "review" : "passed",
    exitCode: null,
    complete: true,
    summary: tally,
    sourceFingerprints: JSON.parse(process.env.SUPERWORK_TEST_SOURCE_FINGERPRINTS || "{}"),
    cases,
  };
  yield `${JSON.stringify(report)}\n`;
}
