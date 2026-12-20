import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const environmentRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const projectRoot = path.dirname(environmentRoot);
const projectKey = process.env.SUPERWORK_PROJECT_KEY || path.basename(projectRoot);
process.env.TSX_TSCONFIG_PATH = path.join(environmentRoot, "tsconfig.json");
const { register } = await import("tsx/esm/api");
register();
const { captureTestSourceFingerprints } = await import("../../Backend/src/ProjectValidation/testSourceState.ts");
const sourceState = await captureTestSourceFingerprints(projectKey);
const runId = process.env.SUPERWORK_TEST_RUN_ID || randomUUID();
const startedAt = new Date().toISOString();
const artifactDirectory = path.join(environmentRoot, "test-results", "superwork-runs", path.basename(projectRoot));
const reporterOutput = path.join(environmentRoot, "test-results", `superwork-${runId}.json`);
const registryFile = path.join(environmentRoot, "test-results", `superwork-${runId}.jsonl`);
const argumentsByName = new Map();
for (let index = 2; index < process.argv.length; index += 2) {
  const name = process.argv[index];
  const value = process.argv[index + 1];
  if (!["--files-json", "--scope-json"].includes(name) || !value || argumentsByName.has(name)) {
    throw new Error(`无效测试运行参数: ${name || "（缺失）"}`);
  }
  argumentsByName.set(name, value);
}
const selectedFiles = argumentsByName.has("--files-json") ? JSON.parse(argumentsByName.get("--files-json")) : null;
if (selectedFiles !== null) {
  if (!Array.isArray(selectedFiles) || selectedFiles.length === 0 || selectedFiles.some(file => typeof file !== "string" || !/^Test\/[\w./-]+\.test\.mjs$/u.test(file))) {
    throw new Error("测试文件选择无效；路径必须位于 Test/ 下并以 .test.mjs 结尾");
  }
}
const scope = argumentsByName.has("--scope-json") ? JSON.parse(argumentsByName.get("--scope-json")) : { kind: "project" };
if (!scope || !["project", "environment", "domain", "interface"].includes(scope.kind)
    || (scope.kind === "project" ? Object.hasOwn(scope, "id") : typeof scope.id !== "string" || !scope.id.trim())) {
  throw new Error("测试目标必须为 project，或包含稳定 ID 的 environment、domain、interface");
}
await mkdir(artifactDirectory, { recursive: true });
await writeFile(registryFile, "", { flag: "wx" });
const commit = spawnSync("git", ["rev-parse", "HEAD"], { cwd: projectRoot, encoding: "utf8" }).stdout.trim();
if (!/^[a-f0-9]{7,40}$/iu.test(commit)) throw new Error("无法取得 Superwork 测试运行的 Git commit");
await rm(reporterOutput, { force: true });
const child = spawn(process.execPath, [
  "--max-old-space-size=512",
  "--import",
  import.meta.resolve("tsx"),
  "--import",
  "./Test/support/css-module-loader.mjs",
  "--test",
  "--test-concurrency=1",
  "--test-timeout=120000",
  "--test-force-exit",
  "--test-reporter=spec",
  "--test-reporter=./Test/reporters/superworkReporter.mjs",
  "--test-reporter-destination=stdout",
  `--test-reporter-destination=${reporterOutput}`,
  ...(selectedFiles || ["Test/**/*.test.mjs"]),
], {
  cwd: environmentRoot,
  stdio: "inherit",
  detached: process.platform !== "win32",
  env: {
    ...process.env,
    NODE_OPTIONS: [process.env.NODE_OPTIONS, "--max-old-space-size=512"].filter(Boolean).join(" "),
    TSX_TSCONFIG_PATH: path.join(environmentRoot, "tsconfig.json"),
    SUPERWORK_TEST_RUN_ID: runId,
    SUPERWORK_TEST_STARTED_AT: startedAt,
    SUPERWORK_TEST_COMMIT: commit,
    SUPERWORK_PROJECT_KEY: projectKey,
    SUPERWORK_PROJECT_ID: sourceState.projectId,
    SUPERWORK_TEST_SCOPE: JSON.stringify(scope),
    SUPERWORK_TEST_REGISTRY: registryFile,
    SUPERWORK_TEST_SOURCE_FINGERPRINTS: JSON.stringify(sourceState.fingerprints),
  },
});

let timedOut = false;
let killTimeout;
const hardTimeout = setTimeout(() => {
  timedOut = true;
  stopProcessTree("SIGTERM");
  killTimeout = setTimeout(() => stopProcessTree("SIGKILL"), 1500);
  killTimeout.unref();
}, 300_000);

function stopProcessTree(signal) {
  if (!child.pid) return;
  try {
    process.kill(process.platform === "win32" ? child.pid : -child.pid, signal);
  } catch (error) {
    if (error.code !== "ESRCH") throw error;
  }
}

child.once("error", (error) => {
  clearTimeout(hardTimeout);
  clearTimeout(killTimeout);
  console.error("Failed to start the bounded UI test runner:", error);
  process.exitCode = 1;
  void finalizeReport(1, "spawn-error");
});

child.once("exit", (code, signal) => {
  clearTimeout(hardTimeout);
  clearTimeout(killTimeout);
  if (process.platform !== "win32") stopProcessTree("SIGTERM");
  const exitCode = timedOut ? 124 : (code ?? (signal ? 1 : 0));
  if (timedOut) {
    console.error("UI tests exceeded the 300-second hard limit; terminated the test process group.");
    process.exitCode = 124;
  } else {
    process.exitCode = exitCode;
  }
  void finalizeReport(exitCode, signal);
});

async function finalizeReport(exitCode, signal) {
  let report;
  try { report = JSON.parse(await readFile(reporterOutput, "utf8")); }
  catch {
    report = {
      schemaVersion: 5,
      runId,
      projectKey: path.basename(projectRoot),
      scope,
      commit,
      startedAt,
      finishedAt: new Date().toISOString(),
      state: "untested",
      exitCode,
      complete: false,
      summary: { total: 0, passed: 0, failed: 0, review: 0, untested: 0 },
      sourceFingerprints: sourceState.fingerprints,
      cases: [],
      interruption: signal || (timedOut ? "timeout" : "reporter-output-missing"),
    };
  }
  report.exitCode = exitCode;
  report.complete = Number.isInteger(exitCode) && !timedOut && !signal && Boolean(report.cases?.length);
  report.finishedAt = new Date().toISOString();
  report.state = !report.complete ? "untested"
    : report.cases.some(item => item.state === "failed") || exitCode !== 0 ? "failed"
      : report.cases.some(item => item.state === "untested") ? "untested" : report.summary.review ? "review" : "passed";
  const reportPath = path.join(artifactDirectory, `${runId}.json`);
  const tempPath = `${reportPath}.tmp`;
  await writeFile(tempPath, `${JSON.stringify(report, null, 2)}\n`, { flag: "wx", mode: 0o600 });
  await rename(tempPath, reportPath);
  await rm(reporterOutput, { force: true });
  await rm(registryFile, { force: true });
  const endpoint = process.env.SUPERWORK_CORE_URL || "http://127.0.0.1:9664";
  try {
    const response = await fetch(new URL("/api/test-runs", endpoint), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(report),
      signal: AbortSignal.timeout(2_000),
    });
    if (!response.ok) throw new Error(`Backend returned HTTP ${response.status}`);
    console.log(`\nSuperwork report stored by Backend (${runId.slice(0, 8)}).`);
  } catch (error) {
    console.log(`\nSuperwork report saved locally (${runId.slice(0, 8)}); Backend endpoint unavailable: ${error instanceof Error ? error.message : String(error)}`);
  }
}
