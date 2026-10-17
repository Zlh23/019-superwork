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
const child = spawn(process.execPath, [nextCli, "dev", "--port", "9664"], { env, stdio: "inherit" });
child.once("error", (error) => {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
});
child.once("exit", (code, signal) => {
  process.exitCode = code ?? (signal ? 1 : 0);
});
