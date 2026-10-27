import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const environmentRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const projectRoot = path.resolve(environmentRoot, "..");
const child = spawn(process.execPath, [
  "--max-old-space-size=512",
  "--import",
  path.join(environmentRoot, "node_modules/tsx/dist/loader.mjs"),
  "--test",
  "--test-concurrency=1",
  "--test-timeout=10000",
  "--test-force-exit",
  "Backend ENV/test/**/*.test.mjs",
], {
  cwd: projectRoot,
  stdio: "inherit",
  detached: process.platform !== "win32",
  env: {
    ...process.env,
    NODE_OPTIONS: [process.env.NODE_OPTIONS, "--max-old-space-size=512"].filter(Boolean).join(" "),
    TSX_TSCONFIG_PATH: path.join(environmentRoot, "tsconfig.json"),
  },
});

let timedOut = false;
let killTimeout;
const hardTimeout = setTimeout(() => {
  timedOut = true;
  stopProcessTree("SIGTERM");
  killTimeout = setTimeout(() => stopProcessTree("SIGKILL"), 1500);
  killTimeout.unref();
}, 60_000);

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
  console.error("Failed to start the bounded Backend test runner:", error);
  process.exitCode = 1;
});

child.once("exit", (code, signal) => {
  clearTimeout(hardTimeout);
  clearTimeout(killTimeout);
  if (process.platform !== "win32") stopProcessTree("SIGTERM");
  if (timedOut) {
    console.error("Backend tests exceeded the 60-second hard limit; terminated the test process group.");
    process.exitCode = 124;
  } else {
    process.exitCode = code ?? (signal ? 1 : 0);
  }
});
