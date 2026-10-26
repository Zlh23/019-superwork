import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const agentMarkers = [
  "AI_AGENT", "CURSOR_TRACE_ID", "CURSOR_AGENT", "CURSOR_EXTENSION_HOST_ROLE",
  "GEMINI_CLI", "CODEX_SANDBOX", "CODEX_CI", "CODEX_THREAD_ID", "ANTIGRAVITY_AGENT",
  "AUGMENT_AGENT", "OPENCODE_CLIENT", "CLAUDECODE", "CLAUDE_CODE",
  "CLAUDE_CODE_IS_COWORK", "REPL_ID", "COPILOT_MODEL", "COPILOT_ALLOW_ALL",
  "COPILOT_GITHUB_TOKEN",
];
const env = { ...process.env };
for (const marker of agentMarkers) env[marker] = "";

const nextCli = fileURLToPath(new URL("../node_modules/next/dist/bin/next", import.meta.url));
const uiDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const projectDir = path.resolve(uiDir, "..");
const backendDir = path.join(projectDir, "Backend ENV");
const harnessDir = path.join(projectDir, "Harness ENV");
const tsxCli = path.join(backendDir, "node_modules", "tsx", "dist", "cli.mjs");
const harnessServer = path.join(harnessDir, "src", "Runtime", "server.ts");
const harnessUrl = process.env.ALPHA_HARNESS_ORIGIN || "http://127.0.0.1:9965";
const children = new Set();
let stopping = false;

async function harnessReady() {
  try { const response = await fetch(`${harnessUrl}/api/health`, { signal: AbortSignal.timeout(800) }); return response.ok; }
  catch { return false; }
}
function stop() {
  if (stopping) return;
  stopping = true;
  for (const child of children) if (child.exitCode === null) child.kill("SIGTERM");
}
process.once("SIGINT", stop);
process.once("SIGTERM", stop);

if (!existsSync(harnessServer) || !existsSync(tsxCli)) throw new Error("Harness Runtime 或 Backend ENV 的 tsx 未安装。");
let ownedHarness = null;
if (!await harnessReady()) {
  ownedHarness = spawn(process.execPath, [tsxCli, "watch", "src/Runtime/server.ts"], { cwd: harnessDir, env, stdio: "inherit" });
  children.add(ownedHarness);
  ownedHarness.once("error", (error) => { process.stderr.write(`${error.message}\n`); stop(); });
  for (let attempt = 0; attempt < 90 && !await harnessReady(); attempt += 1) await new Promise((resolve) => setTimeout(resolve, 250));
  if (!await harnessReady()) { stop(); throw new Error("Harness Runtime 未能在 22 秒内启动。"); }
} else console.log(`[ui] 复用 Harness Runtime：${harnessUrl}`);

const child = spawn(process.execPath, [nextCli, "dev", "--port", "9664"], { env, stdio: "inherit" });
children.add(child);
child.once("error", (error) => { process.stderr.write(`${error.message}\n`); stop(); process.exitCode = 1; });
child.once("exit", (code, signal) => { stop(); process.exitCode = code ?? (signal ? 1 : 0); });
if (ownedHarness) ownedHarness.once("exit", (code, signal) => { if (!stopping) { process.stderr.write(`[ui] Harness Runtime exited (${signal || code})\n`); stop(); process.exitCode = 1; } });
