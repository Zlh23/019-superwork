import { spawn } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = fileURLToPath(new URL("..", import.meta.url));
const nextCli = path.join(root, "node_modules", "next", "dist", "bin", "next");
const child = spawn(process.execPath, [nextCli, "build"], { cwd: root, env: process.env, stdio: "inherit" });
child.once("error", error => {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
});
child.once("exit", async (code, signal) => {
  if (code !== 0) {
    process.exitCode = code ?? 1;
    if (signal) process.stderr.write(`Build stopped by ${signal}\n`);
    return;
  }
  let version = process.env.SUPERWORK_VERSION?.trim();
  if (!version) {
    try {
      const packageJson = JSON.parse(await readFile(path.join(root, "package.json"), "utf8"));
      version = typeof packageJson.version === "string" ? packageJson.version.trim() : "";
    } catch {
      version = "";
    }
  }
  if (!version) {
    process.stderr.write("SUPERWORK_VERSION is missing and package.json has no version; refusing to label this build.\n");
    process.exitCode = 1;
    return;
  }
  const output = path.join(root, ".next", "superwork-version");
  await mkdir(path.dirname(output), { recursive: true });
  await writeFile(output, `${version}\n`, "utf8");
});
