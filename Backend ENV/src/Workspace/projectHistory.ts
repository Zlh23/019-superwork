import { spawnSync } from "node:child_process";
import { safeProjectDir } from "./projectPath";
import { validateDocumentRules } from "@backend/FileRules/public.cjs";
import { loadWorkspaceDocs } from "@backend/ProjectDocuments/loadWorkspaceDocs.cjs";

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
  const dir = safeProjectDir(name);
  if (!dir) return { status: 400, body: { error: "非法项目名" } };

  const repoDir = runGit(dir, ["rev-parse", "--show-toplevel"]);
  if (!repoDir.ok) {
    return { status: 404, body: { error: "项目 " + name + " 不是 git 仓库" } };
  }

  const tags = runGit(repoDir.stdout, ["tag", "-l"]);
  if (!tags.ok) {
    return { status: 500, body: { error: "无法读取 git tags" } };
  }

  const allTags = tags.stdout.split("\n").filter((t) => t.length > 0);
  const valid = allTags.filter((t) => isValidTagRef(t) && hasProjectJsonAtTag(repoDir.stdout, t)).sort(compareVersionTags);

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

export function loadProjectAtTag(name: string, tag: string): HistoryResult {
  const dir = safeProjectDir(name);
  if (!dir) return { status: 400, body: { error: "非法项目名" } };

  if (!isValidTagRef(tag)) {
    return { status: 400, body: { error: "非法 tag 名称: " + tag } };
  }

  const repoDir = runGit(dir, ["rev-parse", "--show-toplevel"]);
  if (!repoDir.ok) {
    return { status: 404, body: { error: "项目 " + name + " 不是 git 仓库" } };
  }

  const jsonResult = getProjectJsonAtTag(repoDir.stdout, tag);
  if (!jsonResult.ok) {
    return { status: 404, body: { error: "tag " + tag + " 缺少 .Alpha_Workspace/project.json" } };
  }

  try {
    const parsed = JSON.parse(jsonResult.content);
    const model = loadWorkspaceDocs("", parsed);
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
        path: dir,
        projectDoc: model.projectDoc,
        environments: model.environments,
        sourceOwnership: parsed.sourceOwnership,
        errors: diagnostics.errors,
        warnings: diagnostics.warnings,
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
