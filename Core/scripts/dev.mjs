import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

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
const uiPort = Number(process.env.UI_PORT || "9664");
const hostname = process.env.UI_HOST || "127.0.0.1";

// Keep a long-lived Turbopack dev session from consuming most of the workstation
// after repeated project edits. Typechecking and tests run in their own processes.
const child = spawn(process.execPath, ["--max-old-space-size=4096", nextCli, "dev", "--hostname", hostname, "--port", String(uiPort)], { env, stdio: "inherit" });
child.once("error", (error) => { process.stderr.write(`${error.message}\n`); process.exitCode = 1; });
child.once("exit", (code, signal) => { process.exitCode = code ?? (signal ? 1 : 0); });
process.once("SIGINT", () => child.kill("SIGINT"));
process.once("SIGTERM", () => child.kill("SIGTERM"));
