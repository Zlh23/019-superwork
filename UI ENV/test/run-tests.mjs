import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const environmentRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const projectRoot = path.resolve(environmentRoot, "..");
const result = spawnSync(process.execPath, [
  "--import",
  path.join(environmentRoot, "node_modules/tsx/dist/loader.mjs"),
  "--test",
  "--test-concurrency=2",
  "UI ENV/test/**/*.test.mjs",
], {
  cwd: projectRoot,
  stdio: "inherit",
  env: { ...process.env, TSX_TSCONFIG_PATH: path.join(environmentRoot, "tsconfig.json") },
});

if (result.error) throw result.error;
process.exit(result.status ?? 1);
