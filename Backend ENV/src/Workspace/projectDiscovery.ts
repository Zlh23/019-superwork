import fs from "node:fs";
import path from "node:path";
import { PROJECTS_ROOT } from "./catalogRoot";

/** 列出带 _docs/__Project.md 的工作目录（含本仓库，便于自观测）。 */
export function listProjects(): string[] {
  return fs
    .readdirSync(PROJECTS_ROOT, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith("."))
    .filter((entry) =>
      fs.existsSync(path.join(PROJECTS_ROOT, entry.name, "_docs", "__Project.md")),
    )
    .map((entry) => entry.name)
    .sort((left, right) => left.localeCompare(right));
}
