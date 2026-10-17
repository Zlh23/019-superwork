import fs from "node:fs";
import path from "node:path";
import { PROJECTS_ROOT } from "./catalogRoot";

/** Workspace 公开 Interface：跨 Domain 唯一的项目目录返回形状。 */
export type ProjectCatalog = { projects: string[]; root: string };

/** 列出带 .Alpha_Workspace/project.json 的工作目录（含本仓库，便于自观测）。 */
export function listProjects(): ProjectCatalog {
  const projects = fs
    .readdirSync(PROJECTS_ROOT, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith("."))
    .filter((entry) =>
      fs.existsSync(path.join(PROJECTS_ROOT, entry.name, ".Alpha_Workspace", "project.json")),
    )
    .map((entry) => entry.name)
    .sort((left, right) => left.localeCompare(right));
  return { projects, root: PROJECTS_ROOT };
}
