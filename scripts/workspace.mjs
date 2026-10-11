import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const npm = process.platform === "win32" ? "npm.cmd" : "npm";
const mode = process.argv[2];
const environments = ["Backend ENV", "UI ENV"];

function run(env, script) {
  const result = spawnSync(npm, ["--prefix", path.join(root, env), "run", script], {
    cwd: root,
    stdio: "inherit",
    shell: process.platform === "win32",
  });
  if (result.error) throw result.error;
  return result.status ?? 1;
}

if (mode === "dev" || mode === "start") {
  const children = environments.map((env) => spawn(
    npm,
    ["--prefix", path.join(root, env), "run", mode],
    { cwd: root, stdio: "inherit", shell: process.platform === "win32" },
  ));
  let stopping = false;
  const stop = () => {
    if (stopping) return;
    stopping = true;
    for (const child of children) child.kill("SIGTERM");
  };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  for (const child of children) child.once("exit", (code) => {
    if (!stopping) {
      stop();
      process.exitCode = code ?? 1;
    }
  });
} else if (mode === "install") {
  for (const env of environments) {
    const result = spawnSync(npm, ["ci"], {
      cwd: path.join(root, env),
      stdio: "inherit",
      shell: process.platform === "win32",
    });
    if (result.error) throw result.error;
    if ((result.status ?? 1) !== 0) process.exit(result.status ?? 1);
  }
} else if (["build", "lint", "typecheck", "test", "test-backend", "test-ui"].includes(mode)) {
  if (mode.startsWith("test")) {
    const testEnvironments = mode === "test-backend"
      ? ["Backend ENV"]
      : mode === "test-ui"
        ? ["UI ENV"]
        : environments;
    for (const env of testEnvironments) {
      const args = [];
      if (env === "Backend ENV") {
        args.push("--import", path.join(root, env, "node_modules/tsx/dist/loader.mjs"));
      } else {
        args.push("--import", path.join(root, env, "node_modules/tsx/dist/loader.mjs"));
      }
      args.push("--test", `${env}/test/**/*.test.mjs`);
      const result = spawnSync(process.execPath, args, {
        cwd: root,
        stdio: "inherit",
        env: { ...process.env, TSX_TSCONFIG_PATH: path.join(root, env, "tsconfig.json") },
      });
      if (result.error) throw result.error;
      if ((result.status ?? 1) !== 0) process.exit(result.status ?? 1);
    }
    process.exit(0);
  }
  const tasks = mode === "build"
    ? [["Backend ENV", ["typecheck"]], ["UI ENV", ["typecheck", "build"]]]
    : mode === "lint"
      ? [["UI ENV", ["lint"]]]
      : environments.map((env) => [env, [mode]]);
  for (const [env, scripts] of tasks) {
    for (const task of scripts) {
      const status = run(env, task);
      if (status !== 0) process.exit(status);
    }
  }
} else {
  console.error("Usage: node scripts/workspace.mjs <install|dev|start|build|lint|typecheck|test>");
  process.exit(2);
}
