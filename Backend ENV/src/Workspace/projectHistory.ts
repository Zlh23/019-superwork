import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { safeProjectDir } from "./projectPath";
import { validateDocumentRules } from "@backend/FileRules/public.cjs";
import { loadWorkspaceDocs } from "@backend/ProjectDocuments/loadWorkspaceDocs.cjs";
import { loadProject } from "./loadProject";

const TAG_PATTERN = /^(?:alpha|beta)-\d+\.\d+\.\d{3}(?:-[a-zA-Z0-9][a-zA-Z0-9._-]*)?$/;

function runGit(cwd: string, args: string[]): { ok: boolean; stdout: string; stderr: string } {
  const result = spawnSync("git", args, { cwd, encoding: "utf-8", timeout: 15000 });
  return {
    ok: result.status === 0,
    stdout: (result.stdout || "").trim(),
    stderr: (result.stderr || "").trim(),
  };
}

function isValidTagRef(tag: string): boolean {
  const trimmed = String(tag || "").trim();
  if (!trimmed || trimmed.includes("/") || trimmed.includes("..")) return false;
  return TAG_PATTERN.test(trimmed);
}

function hasProjectJsonAtTag(repoDir: string, tag: string): boolean {
  const result = runGit(repoDir, ["show", `refs/tags/${tag}:.Alpha_Workspace/project.json`]);
  if (!result.ok) return false;
  try {
    loadWorkspaceDocs("", JSON.parse(result.stdout));
    return true;
  } catch {
    return false;
  }
}

function getProjectJsonAtTag(repoDir: string, tag: string): { ok: boolean; content: string } {
  const result = runGit(repoDir, ["show", `refs/tags/${tag}:.Alpha_Workspace/project.json`]);
  return { ok: result.ok, content: result.stdout };
}

type HistoricalAspect = {
  aspect: string;
  resolvedImplementationFiles?: string[];
  resolvedImplementationFileStats?: Array<{ path: string; lineCount: number }>;
};
type HistoricalEnvironment = {
  name: string;
  parts: { domains: Array<{ name: string; documents: HistoricalAspect[] }> };
};

function historicalSourceFiles(
  repoDir: string,
  tag: string,
  environments: HistoricalEnvironment[],
  ownership: Record<string, string[]>,
): string[] {
  const tree = runGit(repoDir, ["ls-tree", "-r", "--name-only", `refs/tags/${tag}`]);
  if (!tree.ok) return ["无法读取该 Tag 的源码目录"];
  const tracked = new Set(tree.stdout.split("\n").filter(Boolean));
  const lineCounts = new Map<string, number>();
  const fileLines = (sourcePath: string): number | null => {
    if (lineCounts.has(sourcePath)) return lineCounts.get(sourcePath)!;
    const result = spawnSync("git", ["show", `refs/tags/${tag}:${sourcePath}`], {
      cwd: repoDir,
      encoding: "utf-8",
      timeout: 15000,
      maxBuffer: 32 * 1024 * 1024,
    });
    if (result.status !== 0 || typeof result.stdout !== "string") return null;
    const content = result.stdout.replace(/\r\n?/g, "\n");
    const count = content.length ? content.split("\n").length - (content.endsWith("\n") ? 1 : 0) : 0;
    lineCounts.set(sourcePath, count);
    return count;
  };
  const validSourcePath = (sourcePath: string) =>
    sourcePath.length > 0 && !sourcePath.includes("\\") && !sourcePath.includes("\0") &&
    !sourcePath.startsWith("/") && sourcePath.split("/").every((part) => part && part !== "." && part !== "..") &&
    /\.(?:[cm]?[jt]sx?|css)$/.test(sourcePath);

  for (const environment of environments) {
    for (const domain of environment.parts.domains) {
      for (const document of domain.documents) {
        const ownerPath = `${environment.name}.${domain.name}.${document.aspect}`;
        const stats = Object.entries(ownership)
          .filter(([sourcePath, owners]) => validSourcePath(sourcePath) && tracked.has(sourcePath) && owners.includes(ownerPath))
          .flatMap(([sourcePath]) => {
            const count = fileLines(sourcePath);
            return count === null ? [] : [{ path: sourcePath, lineCount: count }];
          })
          .sort((left, right) => right.lineCount - left.lineCount || left.path.localeCompare(right.path));
        document.resolvedImplementationFiles = stats.map(({ path }) => path);
        document.resolvedImplementationFileStats = stats;
      }
    }
  }
  return [];
}

function resolveProjectDir(name: string) {
  const dir = safeProjectDir(name);
  if (!dir) return { status: 400, body: { error: "非法项目名" } } as const;
  return { status: 200, dir } as const;
}

function resolveGitRepo(dir: string, name: string) {
  const repo = runGit(dir, ["rev-parse", "--show-toplevel"]);
  if (!repo.ok) return { status: 404, body: { error: "项目 " + name + " 不是 git 仓库" } } as const;
  return { status: 200, repoDir: repo.stdout } as const;
}

function compareVersionTags(left: string, right: string): number {
  const leftVersion = left.match(/^(?:alpha|beta)-(\d+)\.(\d+)\.(\d{3})/);
  const rightVersion = right.match(/^(?:alpha|beta)-(\d+)\.(\d+)\.(\d{3})/);
  if (!leftVersion || !rightVersion) return left.localeCompare(right);
  for (let index = 1; index <= 3; index += 1) {
    const difference = Number(rightVersion[index]) - Number(leftVersion[index]);
    if (difference !== 0) return difference;
  }
  return left.localeCompare(right);
}

export interface TagsBody { tags: string[] }
export interface TagsErrorBody { error: string }
export type TagsResult = { status: number; body: TagsBody | TagsErrorBody };

export function listProjectTags(name: string): TagsResult {
  const dirResult = resolveProjectDir(name);
  if (dirResult.status !== 200) return dirResult;

  const repoResult = resolveGitRepo(dirResult.dir, name);
  if (repoResult.status !== 200) return repoResult;

  const tags = runGit(repoResult.repoDir, ["tag", "-l"]);
  if (!tags.ok) {
    return { status: 500, body: { error: "无法读取 git tags" } };
  }

  const allTags = tags.stdout.split("\n").filter((t) => t.length > 0);
  const valid = allTags.filter((t) => isValidTagRef(t) && hasProjectJsonAtTag(repoResult.repoDir, t)).sort(compareVersionTags);

  return { status: 200, body: { tags: valid } };
}

export interface HistoryBody {
  tag: string;
  version: "Alpha 1.1";
  projectVersionLabel: string;
  name: string;
  path: string;
  projectDoc: { path: string; markdown: string; headText: string };
  environments: unknown[];
  sourceOwnership: Record<string, string[]>;
  errors: string[];
  warnings: string[];
}
export type HistoryResult = { status: number; body: HistoryBody | TagsErrorBody };

export type SourceDiffFile = { path: string; status: "added" | "removed" | "modified" | "renamed"; patch: string; renamedFrom?: string };
export type SourceDiffBody = { tag: string; aspect: string; files: SourceDiffFile[]; aspectStatus: "added" | "removed" | "modified" | "unchanged" };
export type SourceDiffResult = { status: number; body: SourceDiffBody | TagsErrorBody };

type SourceAspectSnapshot = {
  environments?: Array<{ name: string; parts?: { domains?: Array<{ name: string; documents?: Array<{ aspect: string; resolvedImplementationFiles?: string[] }> }> } }>;
};

function sourceFilesForAspect(snapshot: SourceAspectSnapshot, aspectPath: string): string[] {
  return (snapshot.environments || []).flatMap((environment) => (environment.parts?.domains || []).flatMap((domain) =>
    (domain.documents || []).filter((document) => `${environment.name}.${domain.name}.${document.aspect}` === aspectPath)
      .flatMap((document) => document.resolvedImplementationFiles || []),
  ));
}

function readCurrentSource(projectDir: string, sourcePath: string, maxBytes: number): string | null {
  if (!sourcePath || sourcePath.includes("\\") || sourcePath.includes("\0") || path.posix.isAbsolute(sourcePath) ||
      sourcePath.split("/").some((part) => !part || part === "." || part === "..")) return null;
  try {
    const root = fs.realpathSync(projectDir);
    const absolute = path.resolve(root, ...sourcePath.split("/"));
    const realFile = fs.realpathSync(absolute);
    if (!realFile.startsWith(`${root}${path.sep}`)) return null;
    const stat = fs.statSync(realFile);
    if (!stat.isFile() || stat.size > maxBytes) return null;
    return fs.readFileSync(realFile, "utf8");
  } catch {
    return null;
  }
}

function readTaggedSource(repoDir: string, tag: string, sourcePath: string, maxBytes: number): string | null {
  const result = spawnSync("git", ["show", `refs/tags/${tag}:${sourcePath}`], {
    cwd: repoDir, encoding: "utf8", timeout: 15000, maxBuffer: maxBytes + 1024,
  });
  return result.status === 0 && typeof result.stdout === "string" ? result.stdout : null;
}

// Aggregate Aspect-level source content into a canonical form for comparison.
// Files are sorted by path, each prefixed with its path to preserve identity.
// This makes renames, splits, and merges detectable as content changes rather than
// separate file adds/removes.
function buildAspectContent(
  files: string[],
  dir: string,
  repoDir: string,
  tag: string | null,
  maxFileBytes: number,
): string {
  const lines: string[] = [];
  for (const sourcePath of files.sort()) {
    let content: string | null = null;
    if (tag === null) {
      content = readCurrentSource(dir, sourcePath, maxFileBytes);
    } else {
      content = readTaggedSource(repoDir, tag, sourcePath, maxFileBytes);
    }
    if (content === null) {
      lines.push(`--- ${sourcePath} (missing) ---`);
    } else {
      lines.push(`--- ${sourcePath} ---`);
      lines.push(content.replace(/\r\n?/g, "\n"));
    }
  }
  return lines.join("\n");
}

function diffAspectContent(
  currentFiles: string[],
  previousFiles: string[],
  dir: string,
  repoDir: string,
  tag: string,
  tempDir: string,
): SourceDiffFile[] {
  const currentSet = new Set(currentFiles);
  const previousSet = new Set(previousFiles);
  const allPaths = [...new Set([...currentFiles, ...previousFiles])].sort((a, b) => a.localeCompare(b));
  const maxFileBytes = 2 * 1024 * 1024;
  const files: SourceDiffFile[] = [];

  for (const [index, sourcePath] of allPaths.entries()) {
    const current = readCurrentSource(dir, sourcePath, maxFileBytes);
    const previous = readTaggedSource(repoDir, tag, sourcePath, maxFileBytes);

    if (currentSet.has(sourcePath) && current === null) {
      throw new Error(`源码文件无法安全读取或超过 2 MiB：${sourcePath}`);
    }
    if (previousSet.has(sourcePath) && previous === null) {
      throw new Error(`源码文件无法安全读取或超过 2 MiB：${sourcePath}`);
    }

    if (current === previous) continue;

    const oldFile = path.join(tempDir, `${index}.old`), newFile = path.join(tempDir, `${index}.new`);
    fs.writeFileSync(oldFile, previous ?? "", "utf8");
    fs.writeFileSync(newFile, current ?? "", "utf8");
    const diff = spawnSync("diff", ["-U3", `--label=a/${sourcePath}`, `--label=b/${sourcePath}`, oldFile, newFile], {
      cwd: repoDir, encoding: "utf8", timeout: 10000, maxBuffer: 8 * 1024 * 1024,
    });
    if (diff.status !== 1 && diff.status !== 0) {
      throw new Error(`无法生成源码差异：${sourcePath}`);
    }

    let status: "added" | "removed" | "modified" | "renamed";
    if (previous === null) {
      status = "added";
    } else if (current === null) {
      status = "removed";
    } else {
      status = "modified";
    }

    const patch = diff.stdout.trimEnd();
    files.push({
      path: sourcePath,
      status,
      patch: patch ? `diff --git a/${sourcePath} b/${sourcePath}\n${patch}` : `diff --git a/${sourcePath} b/${sourcePath}`,
    });
  }

  return files;
}

export function loadSourceDiff(name: string, tag: string, aspectPath: string): SourceDiffResult {
  const dirResult = resolveProjectDir(name);
  if (dirResult.status !== 200) return { status: dirResult.status, body: dirResult.body };
  if (!isValidTagRef(tag)) return { status: 400, body: { error: "非法 tag 名称: " + tag } };
  if (!aspectPath || aspectPath.length > 1000) return { status: 400, body: { error: "缺少或非法的 Aspect path" } };

  const repoResult = resolveGitRepo(dirResult.dir, name);
  if (repoResult.status !== 200) return repoResult;
  const currentResult = loadProject(name);
  if (currentResult.status !== 200) return { status: currentResult.status, body: { error: String(currentResult.body.error || "当前项目读取失败") } };
  const historyResult = loadProjectAtTag(name, tag);
  if (historyResult.status !== 200) return { status: historyResult.status, body: { error: "error" in historyResult.body ? historyResult.body.error : "历史项目读取失败" } };

  const currentSnapshot = currentResult.body as SourceAspectSnapshot;
  const historicalSnapshot = historyResult.body as SourceAspectSnapshot;
  const currentFiles = sourceFilesForAspect(currentSnapshot, aspectPath);
  const historicalFiles = sourceFilesForAspect(historicalSnapshot, aspectPath);
  const maxFileBytes = 2 * 1024 * 1024;
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "alpha-source-diff-"));

  try {
    // Build aggregated aspect content for both versions
    const currentContent = buildAspectContent(currentFiles, dirResult.dir, repoResult.repoDir, null, maxFileBytes);
    const historicalContent = buildAspectContent(historicalFiles, dirResult.dir, repoResult.repoDir, tag, maxFileBytes);

    // Determine aspect-level status from aggregated content
    let aspectStatus: "added" | "removed" | "modified" | "unchanged";
    if (historicalFiles.length === 0 && currentFiles.length > 0) {
      aspectStatus = "added";
    } else if (currentFiles.length === 0 && historicalFiles.length > 0) {
      aspectStatus = "removed";
    } else if (currentContent === historicalContent) {
      aspectStatus = "unchanged";
    } else {
      aspectStatus = "modified";
    }

    // Generate per-file diffs for display
    const files = diffAspectContent(
      currentFiles,
      historicalFiles,
      dirResult.dir,
      repoResult.repoDir,
      tag,
      tempDir,
    );

    return { status: 200, body: { tag, aspect: aspectPath, files, aspectStatus } };
  } catch (error) {
    const status = error instanceof Error && error.message.startsWith("源码文件无法") ? 422 : 500;
    return { status, body: { error: error instanceof Error ? error.message : "源码差异生成失败" } };
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

export function loadProjectAtTag(name: string, tag: string): HistoryResult {
  const dirResult = resolveProjectDir(name);
  if (dirResult.status !== 200) return dirResult;

  if (!isValidTagRef(tag)) {
    return { status: 400, body: { error: "非法 tag 名称: " + tag } };
  }

  const repoResult = resolveGitRepo(dirResult.dir, name);
  if (repoResult.status !== 200) return repoResult;

  const jsonResult = getProjectJsonAtTag(repoResult.repoDir, tag);
  if (!jsonResult.ok) {
    return { status: 404, body: { error: "tag " + tag + " 缺少 .Alpha_Workspace/project.json" } };
  }

  try {
    const parsed = JSON.parse(jsonResult.content);
    const model = loadWorkspaceDocs("", parsed);
    const sourceWarnings = historicalSourceFiles(
      repoResult.repoDir,
      tag,
      model.environments as HistoricalEnvironment[],
      parsed.sourceOwnership,
    );
    const diagnostics = validateDocumentRules("", {
      workspace: model,
      ownership: { index: {}, warnings: [] },
    });
    return {
      status: 200,
      body: {
        tag,
        version: "Alpha 1.1",
        projectVersionLabel: typeof parsed.versionLabel === "string" ? parsed.versionLabel.trim() : "",
        name: model.name,
        path: dirResult.dir,
        projectDoc: model.projectDoc,
        environments: model.environments,
        sourceOwnership: parsed.sourceOwnership,
        errors: diagnostics.errors,
        warnings: [...diagnostics.warnings, ...sourceWarnings],
      },
    };
  } catch (error) {
    return {
      status: 422,
      body: {
        error: error instanceof Error ? error.message : "无法解析 tag 的 project.json",
      },
    };
  }
}
