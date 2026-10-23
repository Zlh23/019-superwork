import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = fileURLToPath(new URL("..", import.meta.url));
const marker = path.join(root, ".next", "alpha-workspace-version");
try {
  const version = (await readFile(marker, "utf8")).trim();
  if (!version) throw new Error("Build version marker is empty");
  process.stdout.write(`${version}\n`);
} catch (error) {
  if (error.code === "ENOENT") {
    process.stdout.write("未构建\n");
  } else {
    process.stderr.write(`No readable build version marker: ${error.message}\n`);
    process.exitCode = 1;
  }
}
