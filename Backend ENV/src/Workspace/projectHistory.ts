import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { safeProjectDir } from "./projectPath";
import { validateDocumentRules } from "@backend/FileRules/public.cjs";
import { EXPECTED_SCHEMA_VERSION, loadWorkspaceDocs } from "@backend/ProjectDocuments/loadWorkspaceDocs.cjs";
import { loadProject } from "./loadProject";

const require = createRequire(import.meta.url);
const { testInventory } = require("../FileRules/testOwnership.cjs") as {
  testInventory: (projectDir: string, environments: Array<{ name: string }>) => Map<string, { tests: Array<{ name: string; ranges: Array<[number, number]>; sourceRanges: Array<[number, number]>; source: string }> }>;
};

const TAG_PATTERN = /^(?:alpha|beta)-\d+\.\d+\.\d{3}(?:-[a-zA-Z0-9][a-zA-Z0-9._-]*)?$/;

function runGit(cwd: string, args: string[]): { ok: boolean; stdout: string; stderr: string } {
  const result = spawnSync("git", args, { cwd, encoding: "utf-8", timeout: 15000, maxBuffer: 32 * 1024 * 1024 });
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

function hasSupportedProjectJsonAtTag(repoDir: string, tag: string): boolean {
  const result = runGit(repoDir, ["show", `refs/tags/${tag}:.Alpha_Workspace/project.json`]);
  if (!result.ok) return false;
  try {
    const project = JSON.parse(result.stdout);
    return project?.schemaVersion === EXPECTED_SCHEMA_VERSION;
  } catch {
    return false;
  }
}

function getProjectJsonAtTag(repoDir: string, tag: string): { ok: boolean; content: string } {
  const result = runGit(repoDir, ["show", `refs/tags/${tag}:.Alpha_Workspace/project.json`]);
  return { ok: result.ok, content: result.stdout };
}

function normalizeHistoricalProject(value: any) {
  const project = structuredClone(value);
  for (const environment of project.environments || []) for (const domain of environment.domains || []) for (const aspect of domain.aspects || []) {
    for (const group of aspect.featureGroups || []) for (const feature of group.features || []) {
      if (group.title !== "State" || !feature.state) continue;
      const state = feature.state;
      const detail = [
        "## 状态定义",
        `- 状态名：${state.name}`,
        `- 状态类型：${state.type}`,
        `- 初始值：${state.initialValue}`,
        `- 持久化方式：${state.persistence}`,
        `- 写入方：${state.writers}`,
        `- 读取方：${state.readers}`,
        `- 生命周期：${state.lifecycle}`,
      ].join("\n");
      const old = String(feature.descriptionMarkdown || "").replace(/\n*具体状态定义保存在独立的 state 字段中。\s*$/, "").trimEnd();
      feature.descriptionMarkdown = `${old}${old ? "\n\n" : ""}${detail}`;
      delete feature.state;
    }
  }
  for (const record of Object.values(project.sourceOwnership || {}) as Array<any>) {
    if (Array.isArray(record) || !Array.isArray(record?.claims)) continue;
    for (const claim of record.claims) if (claim.owner?.kind === "interface") {
      claim.owner = { kind: "feature", aspect: claim.owner.aspect, groupTitle: "Interface", featureSummary: claim.owner.signature };
    }
  }
  return project;
}

type HistoricalAspect = {
  aspect: string;
  isDomainAspect?: boolean;
  resolvedImplementationFiles?: string[];
  resolvedImplementationFileStats?: Array<{ path: string; lineCount: number; fileLineCount: number; ranges: Array<[number, number]>; sha256?: string; currentSha256?: string; hashMatches?: boolean; changedRanges?: Array<[number, number]>; segmentHashesKnown?: boolean; segmentHashMatches?: boolean[] }>;
};
type HistoricalEnvironment = {
  name: string;
  parts: { domains: Array<{ name: string; documents: HistoricalAspect[] }> };
};
type TestCaseDetail = { name: string; ranges: Array<[number, number]>; title?: string; scenario?: string; input?: string; expectedOutput?: string; evidence?: string };

function historicalSourceFiles(
  repoDir: string,
  tag: string,
  environments: HistoricalEnvironment[],
  ownership: Record<string, { sha256: string; claims: Array<{ owner?: { kind: "feature"; aspect: string; groupTitle: string; featureSummary: string }; aspect?: string; ranges: Array<[number, number]> }> } | string[]>,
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
          .filter(([sourcePath, record]) => validSourcePath(sourcePath) && tracked.has(sourcePath) && (Array.isArray(record) ? record.includes(ownerPath) : record.claims.some((claim) => (claim.owner?.aspect || claim.aspect) === ownerPath)))
          .flatMap(([sourcePath, record]) => {
            const count = fileLines(sourcePath);
            if (count === null) return [];
            const ranges = Array.isArray(record) ? (count ? [[1, count] as [number, number]] : []) : record.claims.filter((claim) => (claim.owner?.aspect || claim.aspect) === ownerPath).flatMap((claim) => claim.ranges);
            return [{ path: sourcePath, lineCount: ranges.reduce((sum, [start, end]) => sum + end - start + 1, 0), fileLineCount: count, ranges, ...(!Array.isArray(record) ? { sha256: record.sha256, currentSha256: record.sha256, hashMatches: true } : {}) }];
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
  const valid = allTags.filter((t) => isValidTagRef(t) && hasSupportedProjectJsonAtTag(repoResult.repoDir, t)).sort(compareVersionTags);

  return { status: 200, body: { tags: valid } };
}

export interface HistoryBody {
  tag: string;
  version: "Alpha 1.21.000";
  projectVersionLabel: string;
  name: string;
  path: string;
  projectDoc: { path: string; markdown: string; headText: string };
  versionHistory: { agentRules: string[]; entries: Array<{ version: string; tag?: string; title: string; changes: string[]; agentGuidance: string[] }> };
  environments: unknown[];
  sourceOwnership: Record<string, { sha256: string; claims: Array<{ owner?: { kind: "feature"; aspect: string; groupTitle: string; featureSummary: string }; aspect?: string; ranges: Array<[number, number]> }> } | string[]>;
  testOwnership: Record<string, { sha256: string; claims: Array<{ owner: { kind: "feature"; aspect: string; groupTitle: string; featureSummary: string }; tests: TestCaseDetail[] }> }>;
  errors: string[];
  warnings: string[];
}
export type HistoryResult = { status: number; body: HistoryBody | TagsErrorBody };

export type SourceDiffBody = {
  tag: string;
  aspect: string;
  aspectStatus: "added" | "removed" | "modified" | "unchanged";
  files: FileDiff[];
  addedLines: number;
  removedLines: number;
};
export type SourceDiffResult = { status: number; body: SourceDiffBody | TagsErrorBody };

export type SourceFileBody = { path: string; content: string; ranges?: Array<[number, number]> };
export type SourceFileResult = { status: number; body: SourceFileBody | TagsErrorBody };

type SourceAspectSnapshot = {
  environments?: Array<{
    name: string;
    parts?: { domains?: Array<{ name: string; aspects?: Array<{ aspect: string }>; documents?: Array<{ aspect: string }> }> };
    domains?: Array<{
      name: string;
      aspects?: Array<{ aspect: string }>;
      documents?: Array<{ aspect: string }>;
    }>;
  }>;
  sourceOwnership?: Record<string, { sha256: string; claims: Array<{ owner?: { kind: "feature"; aspect: string; groupTitle: string; featureSummary: string }; aspect?: string; ranges: Array<[number, number]> }> } | string[]>;
  testOwnership?: Record<string, { claims?: Array<{ owner: { kind: string; aspect: string }; tests: Array<{ name: string; ranges: Array<[number, number]> }> }> }>;
};

function aspectExists(snapshot: SourceAspectSnapshot, aspectPath: string): boolean {
  const environments = snapshot.environments || [];
  for (const env of environments) {
    const domains = env.parts?.domains || env.domains || [];
    for (const domain of domains) {
      const aspects = domain.aspects || domain.documents || [];
      for (const aspect of aspects) {
        if (`${env.name}.${domain.name}.${aspect.aspect}` === aspectPath) return true;
      }
    }
  }
  return false;
}

// Look up source files owned by aspect via sourceOwnership mapping
function sourceFilesForAspect(snapshot: SourceAspectSnapshot, aspectPath: string): string[] {
  const ownership = snapshot.sourceOwnership || {};
  return Object.entries(ownership)
    .filter(([, record]) => Array.isArray(record) ? record.includes(aspectPath) : record.claims.some((claim) => (claim.owner?.aspect || claim.aspect) === aspectPath))
    .map(([path]) => path)
    .sort();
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

export function loadCurrentSource(name: string, aspectPath: string, sourcePath: string, options: { testName?: string; testLine?: number } = {}): SourceFileResult {
  const dirResult = resolveProjectDir(name);
  if (dirResult.status !== 200) return dirResult;
  if (!aspectPath || aspectPath.length > 1000) return { status: 400, body: { error: "缺少或非法的 Aspect path" } };
  if (!sourcePath || sourcePath.length > 2000 || sourcePath.includes("\\") || sourcePath.includes("\0") ||
      path.posix.isAbsolute(sourcePath) || sourcePath.split("/").some((part) => !part || part === "." || part === "..")) {
    return { status: 400, body: { error: "缺少或非法的源码路径" } };
  }

  const projectResult = loadProject(name);
  if (projectResult.status !== 200) return { status: projectResult.status, body: { error: String(projectResult.body.error || "当前项目读取失败") } };
  const snapshot = projectResult.body as SourceAspectSnapshot;
  if (!aspectExists(snapshot, aspectPath)) return { status: 404, body: { error: "Aspect 不存在" } };
  if (options.testName !== undefined) {
    if (options.testName.length > 500 || !options.testName.trim() ||
        (options.testLine !== undefined && (!Number.isSafeInteger(options.testLine) || options.testLine < 1))) {
      return { status: 400, body: { error: "测试用例名称或行号非法" } };
    }
    const environments = (snapshot.environments as Array<{ name: string }> || []);
    const inventory = testInventory(dirResult.dir, environments);
    const testCase = inventory.get(sourcePath)?.tests.find((item) =>
      item.name === options.testName && (options.testLine === undefined || item.ranges.some(([start]) => start === options.testLine)),
    );
    const claimed = (snapshot.testOwnership?.[sourcePath] as { claims?: Array<{ owner: { kind: string; aspect: string }; tests: Array<{ name: string; ranges: Array<[number, number]> }> }> } | undefined)
      ?.claims?.some((claim) => claim.owner?.kind === "feature" && claim.owner.aspect === aspectPath &&
        claim.tests.some((item) => item.name === options.testName && (options.testLine === undefined || item.ranges.some(([start]) => start === options.testLine))));
    if (!testCase || !claimed) return { status: 404, body: { error: "找不到该 Aspect 已认领的测试用例" } };
    if (Buffer.byteLength(testCase.source, "utf8") > 128 * 1024) return { status: 422, body: { error: "测试用例超过 128 KiB，无法在卡片中展示" } };
    return { status: 200, body: { path: sourcePath, content: testCase.source, ranges: testCase.sourceRanges } };
  }

  const ownership = snapshot.sourceOwnership?.[sourcePath];
  const isOwned = Array.isArray(ownership) ? ownership.includes(aspectPath) : ownership?.claims.some((claim) => (claim.owner?.aspect || claim.aspect) === aspectPath);
  if (!isOwned) {
    return { status: 422, body: { error: "该 Aspect 未认领此源码路径" } };
  }

  const content = readCurrentSource(dirResult.dir, sourcePath, 2 * 1024 * 1024);
  if (content === null) return { status: 422, body: { error: "源码文件无法安全读取或超过 2 MiB" } };
  return { status: 200, body: { path: sourcePath, content } };
}

function readTaggedSource(repoDir: string, tag: string, sourcePath: string, maxBytes: number): string | null {
  const result = spawnSync("git", ["show", `refs/tags/${tag}:${sourcePath}`], {
    cwd: repoDir, encoding: "utf8", timeout: 15000, maxBuffer: maxBytes + 1024,
  });
  return result.status === 0 && typeof result.stdout === "string" ? result.stdout : null;
}

// Per-file diff generation
type FileDiff = { path: string; status: "added" | "removed" | "modified"; patch: string; addedLines: number; removedLines: number; lineCount: number };

function generateFilePatch(
  currentContent: string | null,
  previousContent: string | null,
  sourcePath: string,
  repoDir: string,
  tempDir: string,
): { patch: string; addedLines: number; removedLines: number } {
  const oldFile = path.join(tempDir, "file.old"), newFile = path.join(tempDir, "file.new");

  // For added files, write empty as old; for removed, write empty as new
  fs.writeFileSync(oldFile, previousContent ?? "", "utf8");
  fs.writeFileSync(newFile, currentContent ?? "", "utf8");

  const diff = spawnSync("diff", ["-U3", "--label=a/" + sourcePath, "--label=b/" + sourcePath, oldFile, newFile], {
    cwd: repoDir, encoding: "utf8", timeout: 10000, maxBuffer: 8 * 1024 * 1024,
  });
  if (diff.status !== 1 && diff.status !== 0) {
    throw new Error("无法生成文件源码差异");
  }

  const patch = diff.stdout;
  let addedLines = 0, removedLines = 0;
  for (const line of patch.split("\n")) {
    if (line.startsWith("+") && !line.startsWith("+++")) addedLines++;
    else if (line.startsWith("-") && !line.startsWith("---")) removedLines++;
  }

  return { patch, addedLines, removedLines };
}

function countLines(content: string): number {
  if (!content) return 0;
  const normalized = content.replace(/\r\n?/g, "\n");
  const count = normalized.split("\n").length - (normalized.endsWith("\n") ? 1 : 0);
  return count > 0 ? count : 0;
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
  const currentAspectExists = aspectExists(currentSnapshot, aspectPath);
  const historicalAspectExists = aspectExists(historicalSnapshot, aspectPath);

  const currentFiles = currentAspectExists ? sourceFilesForAspect(currentSnapshot, aspectPath) : [];
  const historicalFiles = historicalAspectExists ? sourceFilesForAspect(historicalSnapshot, aspectPath) : [];

  // Determine aspect-level status
  let aspectStatus: "added" | "removed" | "modified" | "unchanged";
  if (!historicalAspectExists && currentAspectExists) {
    aspectStatus = "added";
  } else if (historicalAspectExists && !currentAspectExists) {
    aspectStatus = "removed";
  } else {
    aspectStatus = "unchanged"; // Will be updated if any file differs
  }

  // Build union of paths for per-file comparison
  const allPaths = new Set([...currentFiles, ...historicalFiles]);
  const maxFileBytes = 2 * 1024 * 1024;
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "alpha-source-diff-"));

  try {
    const fileDiffs: FileDiff[] = [];
    let totalAdded = 0, totalRemoved = 0;

    for (const sourcePath of allPaths) {
      // Determine if file exists on each side
      const inCurrent = currentFiles.includes(sourcePath);
      const inHistorical = historicalFiles.includes(sourcePath);

      // Read content if it exists
      let currentContent: string | null = null;
      let historicalContent: string | null = null;

      if (inCurrent) {
        currentContent = readCurrentSource(dirResult.dir, sourcePath, maxFileBytes);
        if (currentContent === null) throw new Error(`源码文件无法安全读取或超过 2 MiB：${sourcePath}`);
      }
      if (inHistorical) {
        historicalContent = readTaggedSource(repoResult.repoDir, tag, sourcePath, maxFileBytes);
        if (historicalContent === null) throw new Error(`Tag 源码文件无法安全读取或超过 2 MiB：${sourcePath}`);
      }

      let status: "added" | "removed" | "modified";
      let patch = "";
      let addedLines = 0, removedLines = 0;

      if (inCurrent && !inHistorical) {
        // Added in current
        status = "added";
        const result = generateFilePatch(currentContent, null, sourcePath, repoResult.repoDir, tempDir);
        patch = result.patch;
        addedLines = result.addedLines;
      } else if (!inCurrent && inHistorical) {
        // Removed from current
        status = "removed";
        const result = generateFilePatch(null, historicalContent, sourcePath, repoResult.repoDir, tempDir);
        patch = result.patch;
        removedLines = result.removedLines;
      } else {
        // Both exist, compare content
        if (currentContent === historicalContent) {
          continue; // No change
        }
        status = "modified";
        const result = generateFilePatch(currentContent, historicalContent, sourcePath, repoResult.repoDir, tempDir);
        patch = result.patch;
        addedLines = result.addedLines;
        removedLines = result.removedLines;
      }

      // Only update aspectStatus to modified if aspect existed on both sides
      if (historicalAspectExists && currentAspectExists && aspectStatus === "unchanged") {
        aspectStatus = "modified";
      }

      totalAdded += addedLines;
      totalRemoved += removedLines;

      fileDiffs.push({
        path: sourcePath,
        status,
        patch,
        addedLines,
        removedLines,
        lineCount: currentContent ? countLines(currentContent) : 0,
      });
    }

    return {
      status: 200,
      body: {
        tag,
        aspect: aspectPath,
        aspectStatus,
        files: fileDiffs,
        addedLines: totalAdded,
        removedLines: totalRemoved,
      },
    };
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
    const parsed = normalizeHistoricalProject(JSON.parse(jsonResult.content));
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
        version: "Alpha 1.21.000",
        projectVersionLabel: typeof parsed.versionLabel === "string" ? parsed.versionLabel.trim() : "",
        name: model.name,
        path: dirResult.dir,
        projectDoc: model.projectDoc,
        versionHistory: model.versionHistory,
        environments: model.environments,
        sourceOwnership: parsed.sourceOwnership,
        testOwnership: parsed.testOwnership || {},
        errors: diagnostics.errors,
        warnings: [...diagnostics.warnings, ...sourceWarnings],
      },
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "无法解析 tag 的 project.json";
    return {
      status: 422,
      body: {
        error: message.startsWith("schemaVersion 不匹配")
          ? "此 Alpha Tag 使用旧版文档结构，当前版本不支持。Alpha 阶段不提供旧版兼容。"
          : message,
      },
    };
  }
}
