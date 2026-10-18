import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { safeProjectDir } from "./projectPath";
import { loadProject } from "./loadProject";

type Result<T> = { status: number; body: T };
type ErrorBody = { error: string };
type DemoRepoResult = { status: 200; repoDir: string } | { status: number; body: ErrorBody };
type DemoTagCatalog = { tags: string[] };
type DemoFileDiff = {
  path: string;
  status: "added" | "removed" | "modified";
  patch: string;
  addedLines: number;
  removedLines: number;
  binary: boolean;
};
export type DemoComparison = {
  tag: string;
  files: DemoFileDiff[];
  addedLines: number;
  removedLines: number;
};

function runGit(cwd: string, args: string[], maxBuffer = 32 * 1024 * 1024) {
  const result = spawnSync("git", args, { cwd, encoding: "utf8", timeout: 15000, maxBuffer });
  return { ok: result.status === 0, status: result.status, stdout: result.stdout || "", stderr: result.stderr || "" };
}

function resolveDemoRepo(name: string): DemoRepoResult {
  const projectDir = safeProjectDir(name);
  if (!projectDir) return { status: 400, body: { error: "非法项目名" } };
  const project = loadProject(name);
  if (project.status !== 200) return { status: project.status, body: { error: String(project.body.error || "项目读取失败") } };
  const environments = project.body.environments as Array<{ name?: string; scope?: string }> | undefined;
  const demoEnvironment = environments?.find((environment) => environment.scope === "demo");
  if (!demoEnvironment?.name || demoEnvironment.name.includes("/") || demoEnvironment.name.includes("\\") || demoEnvironment.name === "." || demoEnvironment.name === "..") {
    return { status: 404, body: { error: "项目没有有效的 Demo Environment" } };
  }

  const demoPath = path.resolve(projectDir, ".Demo", demoEnvironment.name);
  const demoRoot = path.resolve(projectDir, ".Demo");
  if (!demoPath.startsWith(`${demoRoot}${path.sep}`)) return { status: 400, body: { error: "Demo Environment 路径无效" } };
  try {
    if (fs.lstatSync(demoRoot).isSymbolicLink() || fs.lstatSync(demoPath).isSymbolicLink()) {
      return { status: 400, body: { error: "Demo Environment 不能是符号链接" } };
    }
    if (!fs.statSync(demoPath).isDirectory()) return { status: 404, body: { error: "Demo Environment 目录不存在" } };
    const realProject = fs.realpathSync(projectDir);
    const realDemo = fs.realpathSync(demoPath);
    if (!realDemo.startsWith(`${realProject}${path.sep}`)) return { status: 400, body: { error: "Demo Environment 路径越界" } };
    const topLevel = runGit(realDemo, ["rev-parse", "--show-toplevel"]);
    const superProject = runGit(realDemo, ["rev-parse", "--show-superproject-working-tree"]);
    if (!topLevel.ok || path.resolve(topLevel.stdout.trim()) !== realDemo || !superProject.ok || path.resolve(superProject.stdout.trim()) !== realProject) {
      return { status: 409, body: { error: "Diagram Demo 尚未作为当前项目的 Git 子模块初始化" } };
    }
    return { status: 200, repoDir: realDemo };
  } catch {
    return { status: 404, body: { error: "Demo 子模块不可用，请初始化项目子模块" } };
  }
}

function validTag(repoDir: string, tag: string): boolean {
  if (!tag || tag.length > 250 || tag.includes("\0")) return false;
  const ref = runGit(repoDir, ["check-ref-format", `refs/tags/${tag}`]);
  if (!ref.ok) return false;
  return runGit(repoDir, ["rev-parse", "--verify", `refs/tags/${tag}^{commit}`]).ok;
}

function demoTagTimestamp(tag: string): number | null {
  const match = /^(\d{2})-(\d{2})-(\d{2})-(\d{2})-(\d{2})$/.exec(tag);
  if (!match) return null;
  const [, yearText, monthText, dayText, hourText, minuteText] = match;
  const year = 2000 + Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const hour = Number(hourText);
  const minute = Number(minuteText);
  const timestamp = Date.UTC(year, month - 1, day, hour, minute);
  const date = new Date(timestamp);
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day ||
    date.getUTCHours() !== hour || date.getUTCMinutes() !== minute) return null;
  return timestamp;
}

function isSafeRepoPath(filePath: string): boolean {
  return !!filePath && !filePath.includes("\\") && !filePath.includes("\0") && !path.posix.isAbsolute(filePath) &&
    filePath.split("/").every((part) => part && part !== "." && part !== "..");
}

export function listDemoTags(name: string): Result<DemoTagCatalog | ErrorBody> {
  const repo = resolveDemoRepo(name);
  if (!("repoDir" in repo)) return { status: repo.status, body: repo.body };
  const result = runGit(repo.repoDir, ["tag", "--list"]);
  if (!result.ok) return { status: 500, body: { error: "无法读取 Demo 版本标签" } };
  const tags = result.stdout.split(/\r?\n/).filter((tag) => tag && demoTagTimestamp(tag) !== null && validTag(repo.repoDir, tag));
  tags.sort((left, right) => (demoTagTimestamp(right) ?? 0) - (demoTagTimestamp(left) ?? 0));
  return { status: 200, body: { tags } };
}

export function compareDemoVersion(name: string, tag: string): Result<DemoComparison | ErrorBody> {
  const repo = resolveDemoRepo(name);
  if (!("repoDir" in repo)) return { status: repo.status, body: repo.body };
  if (demoTagTimestamp(tag) === null || !validTag(repo.repoDir, tag)) return { status: 400, body: { error: "Demo 版本标签无效或不存在" } };

  const changed = runGit(repo.repoDir, ["diff", "--name-status", "-z", "--no-renames", "--no-ext-diff", `refs/tags/${tag}`, "--"]);
  if (!changed.ok) return { status: 422, body: { error: "无法比较所选 Demo 版本" } };
  const tokens = changed.stdout.split("\0");
  const files: DemoFileDiff[] = [];
  for (let index = 0; index < tokens.length;) {
    const statusCode = tokens[index++];
    if (!statusCode) continue;
    const filePath = tokens[index++];
    if (!isSafeRepoPath(filePath)) return { status: 422, body: { error: "Demo 版本包含无效文件路径" } };
    const status = statusCode.startsWith("A") ? "added" : statusCode.startsWith("D") ? "removed" : "modified";
    const diff = runGit(repo.repoDir, ["diff", "--no-ext-diff", "--no-color", "--no-renames", "--unified=3", `refs/tags/${tag}`, "--", filePath], 8 * 1024 * 1024);
    if (!diff.ok) return { status: 422, body: { error: `无法读取 Demo 文件差异：${filePath}` } };
    const binary = diff.stdout.includes("Binary files ") || diff.stdout.includes("GIT binary patch");
    const patch = binary ? "" : diff.stdout;
    let addedLines = 0, removedLines = 0;
    for (const line of patch.split("\n")) {
      if (line.startsWith("+") && !line.startsWith("+++")) addedLines += 1;
      else if (line.startsWith("-") && !line.startsWith("---")) removedLines += 1;
    }
    files.push({ path: filePath, status, patch, addedLines, removedLines, binary });
  }
  const untracked = runGit(repo.repoDir, ["ls-files", "--others", "--exclude-standard", "-z"]);
  if (!untracked.ok) return { status: 422, body: { error: "无法读取当前 Demo 新增文件" } };
  for (const filePath of untracked.stdout.split("\0").filter(Boolean)) {
    if (!isSafeRepoPath(filePath)) return { status: 422, body: { error: "Demo 工作区包含无效文件路径" } };
    const absolutePath = path.resolve(repo.repoDir, filePath);
    if (!absolutePath.startsWith(`${repo.repoDir}${path.sep}`)) return { status: 422, body: { error: "Demo 文件路径越界" } };
    try {
      const stat = fs.lstatSync(absolutePath);
      const realPath = fs.realpathSync(absolutePath);
      if (!stat.isFile() || stat.isSymbolicLink() || !realPath.startsWith(`${repo.repoDir}${path.sep}`)) {
        return { status: 422, body: { error: `Demo 新增文件无法安全读取：${filePath}` } };
      }
    } catch {
      return { status: 422, body: { error: `Demo 新增文件无法读取：${filePath}` } };
    }
    const diff = spawnSync("git", ["diff", "--no-index", "--no-ext-diff", "--no-color", "--unified=3", "/dev/null", filePath], {
      cwd: repo.repoDir,
      encoding: "utf8",
      timeout: 15000,
      maxBuffer: 8 * 1024 * 1024,
    });
    if (diff.error || (diff.status !== 0 && diff.status !== 1)) return { status: 422, body: { error: `无法读取 Demo 新增文件差异：${filePath}` } };
    const output = diff.stdout || "";
    const binary = output.includes("Binary files ") || output.includes("GIT binary patch");
    const patch = binary ? "" : output;
    let addedLines = 0;
    for (const line of patch.split("\n")) {
      if (line.startsWith("+") && !line.startsWith("+++")) addedLines += 1;
    }
    files.push({ path: filePath, status: "added", patch, addedLines, removedLines: 0, binary });
  }
  return {
    status: 200,
    body: {
      tag,
      files,
      addedLines: files.reduce((sum, file) => sum + file.addedLines, 0),
      removedLines: files.reduce((sum, file) => sum + file.removedLines, 0),
    },
  };
}
