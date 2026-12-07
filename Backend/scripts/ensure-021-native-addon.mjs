import { spawnSync } from "node:child_process";
import { access, readdir, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const backendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repositoryRoot = path.resolve(backendRoot, "..");
const engineFrontendRoot = path.join(repositoryRoot, "Frontend", "vendor", "021-FAE", "Frontend Engine");
const engineBackendRoot = path.join(engineFrontendRoot, "Backend Engine");
const addonPath = path.join(engineBackendRoot, "native", "algorithm_b_backend_native.node");
const buildScript = path.join(engineFrontendRoot, "scripts", "build-algorithm-b-native.mjs");

async function latestSourceTime(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  let latest = 0;
  for (const entry of entries) {
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) latest = Math.max(latest, await latestSourceTime(absolute));
    else if (entry.isFile()) latest = Math.max(latest, (await stat(absolute)).mtimeMs);
  }
  return latest;
}

const crateInputs = [
  path.join(engineBackendRoot, "src"),
  path.join(engineBackendRoot, "Cargo.toml"),
  path.join(engineBackendRoot, "Cargo.lock"),
  path.join(engineBackendRoot, "build.rs"),
];
const newestInput = Math.max(...await Promise.all(crateInputs.map(async input => {
  try {
    const info = await stat(input);
    return info.isDirectory() ? latestSourceTime(input) : info.mtimeMs;
  } catch {
    return 0;
  }
})));

let addonTime = 0;
try { addonTime = (await stat(addonPath)).mtimeMs; } catch {}
if (addonTime < newestInput || addonTime === 0) {
  const build = spawnSync(process.execPath, [buildScript], {
    cwd: engineFrontendRoot,
    env: process.env,
    stdio: "inherit",
  });
  if (build.error) throw build.error;
  if (build.status !== 0) throw new Error(`021 Algorithm B native build failed with status ${build.status ?? "unknown"}.`);
  await access(addonPath);
}
