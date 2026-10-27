import fs from "node:fs";
import path from "node:path";
import { PROJECTS_ROOT } from "./catalogRoot";
import { safeProjectDir } from "./projectPath";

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

export type ProjectInitResult = { project: string; name: string; initialized: true };

/** Register an existing project directory by atomically creating its minimal Alpha Workspace entry. */
export function initializeProject(project: string, name: string, summaryMarkdown: string): ProjectInitResult {
  if (!project || project === "." || project === ".." || project.startsWith(".") || project !== path.basename(project)) {
    throw new Error("项目名必须是 projects 根目录下的非隐藏单层目录名");
  }
  const projectDir = safeProjectDir(project);
  if (!projectDir || !fs.existsSync(projectDir) || fs.lstatSync(projectDir).isSymbolicLink() || !fs.statSync(projectDir).isDirectory()) {
    throw new Error(`项目必须是 projects 根目录下已存在的普通目录：${project}`);
  }
  const root = fs.realpathSync(PROJECTS_ROOT);
  const realProject = fs.realpathSync(projectDir);
  if (realProject !== path.join(root, project)) throw new Error("项目路径必须直接位于 projects 根目录下");

  const displayName = String(name ?? "").trim();
  const summary = String(summaryMarkdown ?? "").trim();
  if (!displayName) throw new Error("name 不能为空");
  if (!summary) throw new Error("summaryMarkdown 不能为空；请先确认项目对外简介");

  const docsDir = path.join(projectDir, ".Alpha_Workspace");
  const filePath = path.join(docsDir, "project.json");
  let createdDocsDir = false;
  if (fs.existsSync(docsDir)) {
    const docsStat = fs.lstatSync(docsDir);
    if (docsStat.isSymbolicLink() || !docsStat.isDirectory()) throw new Error("项目文档路径不能是符号链接且必须为目录");
    if (fs.readdirSync(docsDir).length > 0) throw new Error("项目文档目录已存在且非空；拒绝覆盖或接管未知文件");
  } else {
    fs.mkdirSync(docsDir, { mode: 0o700 });
    createdDocsDir = true;
  }

  const document = {
    schemaVersion: 6,
    name: displayName,
    summaryMarkdown: summary,
    environments: [],
    sourceOwnership: {},
    testOwnership: {},
  };
  const temporaryPath = path.join(docsDir, `.project-${process.pid}-${Date.now()}.tmp`);
  let temporaryCreated = false;
  try {
    const fd = fs.openSync(temporaryPath, "wx", 0o600);
    temporaryCreated = true;
    try {
      fs.writeFileSync(fd, `${JSON.stringify(document, null, 2)}\n`, "utf8");
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    // linkSync is atomic and fails if project.json appeared concurrently; it never overwrites.
    fs.linkSync(temporaryPath, filePath);
    fs.unlinkSync(temporaryPath);
    temporaryCreated = false;
    return { project, name: displayName, initialized: true };
  } catch (error) {
    if (temporaryCreated) fs.rmSync(temporaryPath, { force: true });
    if (createdDocsDir) fs.rmdirSync(docsDir);
    if ((error as NodeJS.ErrnoException).code === "EEXIST") throw new Error("项目已注册或初始化目标已存在；未覆盖任何文件");
    throw error;
  }
}
