import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";
import nextEnv from "@next/env";

const agentMarkers = [
  "AI_AGENT", "CURSOR_TRACE_ID", "CURSOR_AGENT", "CURSOR_EXTENSION_HOST_ROLE",
  "GEMINI_CLI", "CODEX_SANDBOX", "CODEX_CI", "CODEX_THREAD_ID", "ANTIGRAVITY_AGENT",
  "AUGMENT_AGENT", "OPENCODE_CLIENT", "CLAUDECODE", "CLAUDE_CODE",
  "CLAUDE_CODE_IS_COWORK", "REPL_ID", "COPILOT_MODEL", "COPILOT_ALLOW_ALL",
  "COPILOT_GITHUB_TOKEN",
];
const nextCli = fileURLToPath(new URL("../node_modules/next/dist/bin/next", import.meta.url));
const frontendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repositoryRoot = path.dirname(frontendRoot);
const backendRoot = path.join(repositoryRoot, "Backend");
const backendEntry = path.join(backendRoot, "src", "boot.mjs");
nextEnv.loadEnvConfig(backendRoot);
const uiPort = Number(process.env.UI_PORT || "9664");
const hostname = process.env.UI_HOST || "127.0.0.1";
const backendPort = Number(process.env.BACKEND_PORT || "9666");
const mode = process.argv[2] === "start" ? "start" : "dev";
const env = { ...process.env };
for (const marker of agentMarkers) env[marker] = "";
env.SUPERWORK_PROJECTS_ROOT ||= path.dirname(repositoryRoot);
env.SUPERWORK_TEST_RESULTS_ROOT ||= path.join(frontendRoot, "test-results");
env.BACKEND_PORT = String(backendPort);
env.SUPERWORK_BACKEND_URL ||= `http://127.0.0.1:${backendPort}`;

const children = new Set();
let stopping = false;

function stopChildren(signal = "SIGTERM") {
  if (stopping) return;
  stopping = true;
  for (const child of children) if (child.exitCode === null) child.kill(signal);
}

async function backendIsReady() {
  try {
    const response = await fetch(`http://127.0.0.1:${backendPort}/health`, { signal: AbortSignal.timeout(500) });
    const body = await response.json();
    return response.ok && body.service === "019-superwork-backend" && body.status === "ready";
  } catch { return false; }
}

async function waitForBackend(timeoutMs = 10_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await backendIsReady()) return;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error("Backend 未在 10 秒内启动或健康检查失败");
}

async function run() {
  if (!await backendIsReady()) {
    const backend = spawn(process.execPath, ["--max-old-space-size=1536", "--import", "tsx/esm", backendEntry], { cwd: backendRoot, env, stdio: "inherit" });
    children.add(backend);
    backend.once("error", error => { process.stderr.write(`[backend] ${error.message}\n`); process.exitCode = 1; stopChildren(); });
    backend.once("exit", (code, signal) => {
      children.delete(backend);
      if (!stopping) { process.exitCode = code ?? (signal ? 1 : 0); stopChildren(); }
    });
    await waitForBackend();
  }

  // Keep Turbopack memory bounded; route handlers proxy to the separate Backend process.
  const frontend = spawn(process.execPath, ["--max-old-space-size=4096", nextCli, mode, "--hostname", hostname, "--port", String(uiPort)], { cwd: frontendRoot, env, stdio: "inherit" });
  children.add(frontend);
  frontend.once("error", error => { process.stderr.write(`[frontend] ${error.message}\n`); process.exitCode = 1; stopChildren(); });
  frontend.once("exit", (code, signal) => {
    children.delete(frontend);
    if (!stopping) { process.exitCode = code ?? (signal ? 1 : 0); stopChildren(); }
  });
}

process.once("SIGINT", () => stopChildren("SIGINT"));
process.once("SIGTERM", () => stopChildren());
run().catch(error => { process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`); process.exitCode = 1; stopChildren(); });
