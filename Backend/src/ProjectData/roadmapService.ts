import { execFile } from "node:child_process";
import { mkdir, readFile, realpath, rename, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { loadSuperworkProject, resolveProjectDirectory } from "./localWorkspaceData";
import { emptyRoadmapDocument, parseRoadmapDocument, type RoadmapDocument } from "./roadmapContract";

const ROADMAP_PATH = ".Superwork/roadmap.json";
const MAX_ROADMAP_BYTES = 10 * 1024 * 1024;
const execFileAsync = promisify(execFile);
const queues = new Map<string, Promise<unknown>>();
const versionCache = new Map<string, Awaited<ReturnType<typeof fetchGitHubLaunchVersions>>>();
const versionRequests = new Map<string, Promise<Awaited<ReturnType<typeof fetchGitHubLaunchVersions>>>>();
const tagRefCache = new Map<string, { expiresAt: number; value: Awaited<ReturnType<typeof fetchGitHubTagRefsUncached>> }>();
const tagRefRequests = new Map<string, Promise<Awaited<ReturnType<typeof fetchGitHubTagRefsUncached>>>>();

export type RoadmapPatch =
  | { op: "add" | "replace"; path: string; value: unknown }
  | { op: "remove"; path: string };

export type RoadmapEntityOperation =
  | { op: "add_task"; task: RoadmapDocument["launchPlans"]["current"]["tasks"][number] }
  | { op: "reorder_tasks"; taskIds: string[] }
  | { op: "update_task"; taskId: string; fields: Partial<Omit<RoadmapDocument["launchPlans"]["current"]["tasks"][number], "id">> }
  | { op: "set_task_status"; taskId: string; status: "planned" | "in_progress" | "completed" }
  | { op: "append_task_evidence"; taskId: string; evidence: string[] }
  | { op: "merge_tasks"; sourceTaskIds: string[]; targetTask: RoadmapDocument["launchPlans"]["current"]["tasks"][number] }
  | { op: "remove_task"; taskId: string }
  | { op: "add_milestone"; milestone: RoadmapDocument["roadmap"]["milestones"][number] }
  | { op: "update_milestone"; milestoneId: string; fields: Partial<Omit<RoadmapDocument["roadmap"]["milestones"][number], "id">> }
  | { op: "remove_milestone"; milestoneId: string };

export class RoadmapError extends Error {
  constructor(message: string, readonly code: "VALIDATION_ERROR" | "PATH_ERROR" | "GITHUB_ERROR" | "NOT_FOUND" = "VALIDATION_ERROR") {
    super(message);
    this.name = "RoadmapError";
  }
}

function enqueue<T>(key: string, task: () => Promise<T>): Promise<T> {
  const previous = queues.get(key) ?? Promise.resolve();
  const next = previous.catch(() => undefined).then(task);
  queues.set(key, next.then(() => undefined, () => undefined));
  return next;
}

async function resolveRoadmapTarget(projectKey: string, createParent = false): Promise<string> {
  const projectDir = await resolveProjectDirectory(projectKey);
  const metadataDir = path.join(projectDir, ".Superwork");
  if (createParent) await mkdir(metadataDir, { recursive: true });
  let dataDir: string;
  try { dataDir = await realpath(metadataDir); }
  catch (error) {
    if (!createParent && error && typeof error === "object" && "code" in error && error.code === "ENOENT") {
      return path.join(metadataDir, "roadmap.json");
    }
    throw error;
  }
  if (dataDir !== metadataDir) throw new RoadmapError("项目元数据目录不能通过符号链接指向其他位置", "PATH_ERROR");
  const target = path.join(dataDir, "roadmap.json");
  if (path.dirname(target) !== dataDir) throw new RoadmapError("Roadmap 文件路径无效", "PATH_ERROR");
  try {
    const targetStat = await stat(target);
    if (!targetStat.isFile()) throw new RoadmapError("Roadmap 路径必须是普通文件", "PATH_ERROR");
    const resolved = await realpath(target);
    if (path.dirname(resolved) !== dataDir) throw new RoadmapError("Roadmap 文件不能指向 .Superwork 之外", "PATH_ERROR");
  } catch (error) {
    if (error instanceof RoadmapError) throw error;
    if (!(error && typeof error === "object" && "code" in error && error.code === "ENOENT")) throw error;
  }
  return target;
}

async function readRoadmapDocument(target: string): Promise<RoadmapDocument> {
  try {
    const targetStat = await stat(target);
    if (!targetStat.isFile()) throw new RoadmapError("Roadmap 文件路径必须是普通文件", "PATH_ERROR");
    if (targetStat.size > MAX_ROADMAP_BYTES) throw new RoadmapError("Roadmap 文件不能超过 10 MiB");
    const resolved = await realpath(target);
    if (path.dirname(resolved) !== path.dirname(target)) throw new RoadmapError("Roadmap 文件不能指向 .Superwork 之外", "PATH_ERROR");
    const raw = await readFile(target, "utf8");
    if (Buffer.byteLength(raw, "utf8") > MAX_ROADMAP_BYTES) throw new RoadmapError("Roadmap 文件不能超过 10 MiB");
    try { return parseRoadmapDocument(JSON.parse(raw)); }
    catch (error) {
      throw new RoadmapError(`Roadmap JSON 格式无效：${error instanceof Error ? error.message : String(error)}`);
    }
  } catch (error) {
    if (error instanceof RoadmapError) throw error;
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") return emptyRoadmapDocument();
    throw error;
  }
}

async function saveRoadmapDocument(target: string, document: RoadmapDocument) {
  const serialized = `${JSON.stringify(document, null, 2)}\n`;
  if (Buffer.byteLength(serialized, "utf8") > MAX_ROADMAP_BYTES) throw new RoadmapError("Roadmap 文件不能超过 10 MiB");
  const temp = `${target}.${process.pid}.${Date.now()}.tmp`;
  try {
    await writeFile(temp, serialized, "utf8");
    await rename(temp, target);
  } catch (error) {
    throw new RoadmapError(`保存 Roadmap 失败：${error instanceof Error ? error.message : String(error)}`, "PATH_ERROR");
  }
}

export async function readProjectRoadmap(projectKey: string, options: { refreshTags?: boolean; localOnly?: boolean } = {}) {
  const document = await enqueue(projectKey, async () => {
    const target = await resolveRoadmapTarget(projectKey);
    return readRoadmapDocument(target);
  });
  if (options.localOnly) return { projectKey, path: ROADMAP_PATH, document };
  const tags = options.refreshTags ? await tryFetchGitHubTagRefs(projectKey) : cachedGitHubTagRefs(projectKey);
  if (!tags && !options.localOnly) void fetchGitHubTagRefs(projectKey).catch(() => undefined);
  return { projectKey, path: ROADMAP_PATH, document: tags ? normalizeReleasedLaunchPlan(document, tags.versions) : document };
}

export async function readProjectMilestone(projectKey: string, milestoneId: string) {
  const { document } = await readProjectRoadmap(projectKey);
  const milestone = document.roadmap.milestones.find(item => item.id === milestoneId);
  if (!milestone) throw new RoadmapError(`找不到里程碑: ${milestoneId}`, "NOT_FOUND");
  return { projectKey, milestone };
}

export async function readProjectTask(projectKey: string, taskId: string, options: { evidence?: "full" | "summary" | "omit" | "page"; evidenceOffset?: number; evidenceLimit?: number } = {}) {
  const { document } = await readProjectRoadmap(projectKey);
  const task = document.launchPlans.current.tasks.find(item => item.id === taskId);
  if (!task) throw new RoadmapError(`找不到任务: ${taskId}`, "NOT_FOUND");
  const mode = options.evidence ?? "omit";
  const evidenceOffset = options.evidenceOffset ?? 0;
  const evidenceLimit = options.evidenceLimit ?? 50;
  const acceptanceEvidence = mode === "full" ? task.acceptanceEvidence
    : mode === "summary" ? { total: task.acceptanceEvidence.length, preview: task.acceptanceEvidence.slice(0, 3) }
      : mode === "page" ? { total: task.acceptanceEvidence.length, offset: evidenceOffset, limit: evidenceLimit, items: task.acceptanceEvidence.slice(evidenceOffset, evidenceOffset + evidenceLimit) }
        : undefined;
  return { projectKey, task: { ...task, acceptanceEvidence } };
}

export async function listProjectRoadmapTasks(projectKey: string, options: {
  milestoneId?: string; offset?: number; limit?: number;
  evidence?: "full" | "summary" | "omit" | "page"; evidenceOffset?: number; evidenceLimit?: number;
} = {}) {
  const { document } = await readProjectRoadmap(projectKey);
  const filtered = document.launchPlans.current.tasks.filter(task => !options.milestoneId || task.milestoneIds.includes(options.milestoneId));
  const offset = options.offset ?? 0;
  const limit = options.limit ?? 50;
  const evidenceMode = options.evidence ?? "omit";
  const tasks = filtered.slice(offset, offset + limit).map(task => {
    if (evidenceMode === "full") return task;
    if (evidenceMode === "summary") return { ...task, acceptanceEvidence: { total: task.acceptanceEvidence.length, preview: task.acceptanceEvidence.slice(0, 3) } };
    if (evidenceMode === "page") {
      const evidenceOffset = options.evidenceOffset ?? 0;
      const evidenceLimit = options.evidenceLimit ?? 50;
      return { ...task, acceptanceEvidence: { total: task.acceptanceEvidence.length, offset: evidenceOffset, limit: evidenceLimit, items: task.acceptanceEvidence.slice(evidenceOffset, evidenceOffset + evidenceLimit) } };
    }
    return { ...task, acceptanceEvidence: undefined };
  });
  return { total: filtered.length, offset, limit, tasks };
}

type RemoteTag = { tag: string; commit: string; url: string; summary: string };

function githubRepository(remote: string): { owner: string; repo: string } | null {
  const ssh = remote.match(/^git@github\.com:([^/]+)\/([^/]+?)(?:\.git)?$/u);
  if (ssh) return { owner: ssh[1], repo: ssh[2] };
  try {
    const url = new URL(remote);
    if (url.hostname.toLowerCase() !== "github.com") return null;
    const [owner, repo] = url.pathname.replace(/^\//u, "").replace(/\.git$/u, "").split("/");
    return owner && repo ? { owner, repo } : null;
  } catch {
    return null;
  }
}

async function git(projectDir: string, args: string[]) {
  return execFileAsync("git", ["-C", projectDir, ...args], { encoding: "utf8", timeout: 12_000, maxBuffer: 4 * 1024 * 1024 });
}

async function fetchGitHubTagRefs(projectKey: string) {
  const cached = tagRefCache.get(projectKey);
  if (cached && cached.expiresAt > Date.now()) return cached.value;
  const pending = tagRefRequests.get(projectKey);
  if (pending) return pending;
  const request = fetchGitHubTagRefsUncached(projectKey).then(value => {
    tagRefCache.set(projectKey, { value, expiresAt: Date.now() + 5_000 });
    return value;
  });
  tagRefRequests.set(projectKey, request);
  try { return await request; }
  finally { if (tagRefRequests.get(projectKey) === request) tagRefRequests.delete(projectKey); }
}

async function fetchGitHubTagRefsUncached(projectKey: string) {
  const projectDir = await resolveProjectDirectory(projectKey);
  let remote: string;
  try {
    remote = (await git(projectDir, ["remote", "get-url", "origin"])).stdout.trim();
  } catch {
    throw new RoadmapError("项目没有可读取的 GitHub origin", "GITHUB_ERROR");
  }
  const repository = githubRepository(remote);
  if (!repository) throw new RoadmapError("origin 不是 GitHub 仓库地址", "GITHUB_ERROR");
  let refs: string;
  try {
    refs = (await git(projectDir, ["ls-remote", "--tags", "origin"])).stdout;
  } catch {
    throw new RoadmapError("读取 GitHub Tags 失败，请检查网络和仓库访问权限", "GITHUB_ERROR");
  }

  const objects = new Map<string, string>();
  const peeled = new Map<string, string>();
  for (const line of refs.split(/\r?\n/u)) {
    const match = line.match(/^([a-f0-9]{40,64})\s+refs\/tags\/(.+)$/u);
    if (!match) continue;
    const isPeeled = match[2].endsWith("^{}");
    const tag = isPeeled ? match[2].slice(0, -3) : match[2];
    (isPeeled ? peeled : objects).set(tag, match[1]);
  }
  const versions: RemoteTag[] = [...objects.keys()].map(tag => {
    const commit = peeled.get(tag) ?? objects.get(tag)!;
    return {
      tag,
      commit,
      url: `https://github.com/${repository.owner}/${repository.repo}/tree/${encodeURIComponent(tag)}`,
      summary: "",
    };
  }).sort((left, right) => right.tag.localeCompare(left.tag, "en", { numeric: true, sensitivity: "base" }));
  return { repository: `github.com/${repository.owner}/${repository.repo}`, versions };
}

async function tryFetchGitHubTagRefs(projectKey: string) {
  try { return await fetchGitHubTagRefs(projectKey); }
  catch { return null; }
}

function cachedGitHubTagRefs(projectKey: string) {
  const cached = tagRefCache.get(projectKey);
  return cached && cached.expiresAt > Date.now() ? cached.value : null;
}

async function fetchGitHubLaunchVersions(projectKey: string) {
  const { repository: repositoryName, versions } = await fetchGitHubTagRefs(projectKey);
  for (let index = 0; index < versions.length; index += 6) {
    const batch = versions.slice(index, index + 6);
    await Promise.all(batch.map(async version => {
      try {
        const snapshot = await readHistoricalRoadmap(projectKey, version.commit, repositoryName);
        const plan = snapshot?.launchPlans.current;
        version.summary = plan?.summary ?? "";
      } catch {
        version.summary = "";
      }
    }));
  }
  return { projectKey, repository: repositoryName, versions };
}

function compareVersionTags(left: string, right: string): number {
  const parse = (tag: string) => tag.match(/^alpha-(\d+)\.(\d+)$/u)?.slice(1).map(Number);
  const a = parse(left), b = parse(right);
  if (!a || !b) return left.localeCompare(right, "en", { numeric: true, sensitivity: "base" });
  return a[0] - b[0] || a[1] - b[1];
}

function latestAlphaVersion(versions: RemoteTag[]): RemoteTag | undefined {
  return versions.filter(version => /^alpha-\d+\.\d+$/u.test(version.tag))
    .sort((left, right) => compareVersionTags(right.tag, left.tag))[0];
}

function incrementAlphaVersion(tag?: string): string {
  const match = tag?.match(/^alpha-(\d+)\.(\d+)$/u);
  return match ? `alpha-${match[1]}.${Number(match[2]) + 1}` : "alpha-1.0";
}

function normalizeReleasedLaunchPlan(document: RoadmapDocument, versions: RemoteTag[]): RoadmapDocument {
  if (document.launchPlans.current.tag) return document;
  const next = structuredClone(document);
  next.launchPlans.current.tag = incrementAlphaVersion(latestAlphaVersion(versions)?.tag);
  return next;
}

export async function finalizeProjectRelease(projectKey: string, tag: string, commit: string) {
  const { repository, versions } = await fetchGitHubTagRefsUncached(projectKey);
  if (versions.find(version => version.tag === tag)?.commit !== commit) {
    throw new RoadmapError("GitHub Tag 尚未指向发布提交", "GITHUB_ERROR");
  }
  const published = await readHistoricalRoadmap(projectKey, commit, repository);
  if (published?.launchPlans.current.tag !== tag) {
    throw new RoadmapError("已发布提交的 Plan 与 Tag 不一致");
  }
  const nextTag = incrementAlphaVersion(/^alpha-\d+\.\d+$/u.test(tag) ? tag : latestAlphaVersion(versions)?.tag);
  return enqueue(projectKey, async () => {
    const target = await resolveRoadmapTarget(projectKey);
    const document = await readRoadmapDocument(target);
    const plan = document.launchPlans.current;
    if (plan.tag === nextTag) return { tag, nextTag, removedMilestones: 0, removedTasks: 0 };
    if (plan.tag !== tag) throw new RoadmapError("本地当前 Plan 已切换版本");

    const archivedMilestones = new Set(published.roadmap.milestones.filter(item => item.status === "completed").map(item => item.id));
    const archivedTasks = new Set(published.launchPlans.current.tasks.filter(item => item.status === "completed").map(item => item.id));
    const removing = new Set(document.roadmap.milestones
      .filter(item => item.status === "completed" && archivedMilestones.has(item.id)).map(item => item.id));
    const remainingTasks = plan.tasks.filter(task => task.status !== "completed" || !archivedTasks.has(task.id));
    for (const task of remainingTasks) {
      if (task.status !== "completed" && task.milestoneIds.every(id => removing.has(id))) {
        const milestone = document.roadmap.milestones.find(item => item.id === task.milestoneIds[0])!;
        milestone.status = "planned";
        removing.delete(milestone.id);
      }
    }
    const removedTasks = plan.tasks.length - remainingTasks.length;
    document.roadmap.milestones = document.roadmap.milestones.filter(item => !removing.has(item.id));
    plan.milestoneIds = plan.milestoneIds.filter(id => !removing.has(id));
    plan.tasks = remainingTasks.map(task => ({ ...task, milestoneIds: task.milestoneIds.filter(id => !removing.has(id)) }))
      .filter(task => task.milestoneIds.length);
    plan.tag = nextTag;
    await saveRoadmapDocument(target, parseRoadmapDocument(document));
    tagRefCache.delete(projectKey);
    versionCache.delete(projectKey);
    return { tag, nextTag, removedMilestones: removing.size, removedTasks: removedTasks + remainingTasks.length - plan.tasks.length };
  });
}

export async function publishProjectRelease(projectKey: string) {
  const projectDir = await resolveProjectDirectory(projectKey);
  const { document } = await readProjectRoadmap(projectKey, { localOnly: true });
  const tag = document.launchPlans.current.tag;
  if (!tag) throw new RoadmapError("当前 Plan 尚未指定发布 Tag");
  const commit = (await git(projectDir, ["rev-parse", "HEAD"])).stdout.trim();
  const { versions } = await fetchGitHubTagRefsUncached(projectKey);
  const existing = versions.find(version => version.tag === tag);
  if (existing) {
    if (existing.commit !== commit) throw new RoadmapError("GitHub 上的当前 Tag 指向其他提交", "GITHUB_ERROR");
    return { ...await finalizeProjectRelease(projectKey, tag, commit), commit };
  }

  const assertCandidate = async () => {
    const [{ stdout: status }, { stdout: head }] = await Promise.all([
      git(projectDir, ["status", "--porcelain"]),
      git(projectDir, ["rev-parse", "HEAD"]),
    ]);
    if (status.trim() || head.trim() !== commit) throw new RoadmapError("发布候选提交已变化或工作区有未提交改动");
  };
  await assertCandidate();
  const { runAcceptanceGate } = await import("../ProjectValidation/testRunService");
  const report = await runAcceptanceGate(projectKey, { kind: "project" });
  if (report.state !== "passed" || report.commit !== commit) {
    throw new RoadmapError(`发布候选的本机测试未通过。Run ID ${report.runId}`);
  }
  await assertCandidate();

  const ref = `refs/tags/${tag}`;
  const localCommit = await git(projectDir, ["rev-parse", "--verify", `${ref}^{commit}`])
    .then(result => result.stdout.trim(), () => null);
  if (localCommit && localCommit !== commit) throw new RoadmapError("本地同名 Tag 指向其他提交");
  if (!localCommit) await git(projectDir, ["tag", "-a", "-m", `Release ${tag}`, "--", tag, commit]);
  await git(projectDir, ["push", "--no-follow-tags", "origin", ref]);
  return { ...await finalizeProjectRelease(projectKey, tag, commit), commit, runId: report.runId };
}

export async function findPreviousGitHubLaunchVersion(projectKey: string, currentTag: string) {
  const [tagRefs, roadmap] = await Promise.all([
    fetchGitHubTagRefs(projectKey),
    currentTag ? Promise.resolve(null) : (async () => {
      const target = await resolveRoadmapTarget(projectKey);
      return readRoadmapDocument(target);
    })(),
  ]);
  const { repository, versions } = tagRefs;
  const publishedCurrentTag = roadmap?.launchPlans.current.tag && versions.some(version => version.tag === roadmap.launchPlans.current.tag)
    ? roadmap.launchPlans.current.tag
    : undefined;
  if (!currentTag && roadmap) currentTag = normalizeReleasedLaunchPlan(roadmap, versions).launchPlans.current.tag ?? "";
  const ordered = [...versions].sort((left, right) => compareVersionTags(right.tag, left.tag));
  const previous = /^alpha-\d+\.\d+$/u.test(currentTag)
    ? ordered.find(version => compareVersionTags(version.tag, currentTag) < 0)
    : latestAlphaVersion(ordered) ?? ordered[0];
  return {
    projectKey,
    repository,
    currentTag,
    publishedCurrentTag,
    version: previous,
    hasEarlierVersions: previous ? ordered.some(version => compareVersionTags(version.tag, previous.tag) < 0) : false,
  };
}

export async function listPreviousGitHubLaunchVersion(projectKey: string, currentTag: string) {
  const previous = await findPreviousGitHubLaunchVersion(projectKey, currentTag);
  if (!previous.version) return { projectKey, repository: previous.repository, currentTag: previous.currentTag, publishedCurrentTag: previous.publishedCurrentTag, versions: [], hasEarlierVersions: false };
  try {
    const snapshot = await readHistoricalRoadmap(projectKey, previous.version.commit, previous.repository);
    previous.version.summary = snapshot?.launchPlans.current.summary ?? "";
  } catch { previous.version.summary = ""; }
  return {
    projectKey,
    repository: previous.repository,
    currentTag: previous.currentTag,
    publishedCurrentTag: previous.publishedCurrentTag,
    versions: [previous.version],
    hasEarlierVersions: previous.hasEarlierVersions,
  };
}

export async function listEarlierGitHubLaunchVersions(projectKey: string, beforeTag: string) {
  if (!beforeTag || beforeTag.length > 200 || /[\0\r\n]/u.test(beforeTag)) throw new RoadmapError("历史版本边界 Tag 无效", "VALIDATION_ERROR");
  const { repository, versions } = await fetchGitHubTagRefs(projectKey);
  const earlier = versions.filter(version => compareVersionTags(version.tag, beforeTag) < 0)
    .sort((left, right) => compareVersionTags(right.tag, left.tag));
  return { projectKey, repository, versions: earlier, hasEarlierVersions: false };
}

export async function findGitHubLaunchVersion(projectKey: string, tag: string) {
  const { repository, versions } = await fetchGitHubTagRefs(projectKey);
  const version = versions.find(item => item.tag === tag);
  if (!version) throw new RoadmapError(`GitHub Tag「${tag}」不存在或尚未推送`, "NOT_FOUND");
  return { repository, version };
}

export async function listGitHubLaunchVersions(projectKey: string, refresh = false) {
  const cached = versionCache.get(projectKey);
  if (!refresh && cached) return cached;
  const pending = versionRequests.get(projectKey);
  if (pending) return pending;

  const request = fetchGitHubLaunchVersions(projectKey).then(value => {
    versionCache.set(projectKey, value);
    return value;
  });
  versionRequests.set(projectKey, request);
  try { return await request; }
  finally {
    if (versionRequests.get(projectKey) === request) versionRequests.delete(projectKey);
  }
}

function hasLaunchPlanContent(plan: RoadmapDocument["launchPlans"]["current"] | undefined): boolean {
  return Boolean(plan && (plan.overview.trim() || plan.milestoneIds.length || plan.tasks.length));
}

async function readHistoricalRoadmap(projectKey: string, commit: string, repository: string): Promise<RoadmapDocument | null> {
  const projectDir = await resolveProjectDirectory(projectKey);
  let localCommit = false;
  try {
    await git(projectDir, ["cat-file", "-e", `${commit}^{commit}`]);
    localCommit = true;
  } catch { localCommit = false; }

  let raw: string | null = null;
  if (localCommit) {
    try { raw = (await git(projectDir, ["show", `${commit}:${ROADMAP_PATH}`])).stdout; }
    catch { raw = null; }
  } else {
    const repositoryPath = repository.replace(/^github\.com\//u, "");
    try {
      const response = await fetch(`https://raw.githubusercontent.com/${repositoryPath}/${commit}/${ROADMAP_PATH}`, { signal: AbortSignal.timeout(8_000) });
      if (response.ok) raw = await response.text();
    } catch {
      // Report a missing snapshot below; the GitHub version link remains available.
    }
  }
  if (raw === null) return null;
  try { return parseRoadmapDocument(JSON.parse(raw)); }
  catch (error) { throw new RoadmapError(`Tag 快照中的 roadmap.json 无效：${error instanceof Error ? error.message : String(error)}`); }
}

export async function readGitHubLaunchPlan(projectKey: string, tag: string) {
  if (!tag || tag.length > 200 || /[\0\r\n]/u.test(tag)) throw new RoadmapError("GitHub Tag 标识无效", "VALIDATION_ERROR");
  const { repository, version } = await findGitHubLaunchVersion(projectKey, tag);
  const snapshot = await readHistoricalRoadmap(projectKey, version.commit, repository);
  const launchPlan = snapshot?.launchPlans.current ?? null;
  return {
    projectKey,
    tag,
    commit: version.commit,
    url: version.url,
    launchPlan,
    milestones: snapshot?.roadmap.milestones ?? [],
    hasSnapshot: snapshot !== null,
    hasLaunchPlan: hasLaunchPlanContent(launchPlan ?? undefined),
  };
}

function decodePointer(pathValue: string): string[] {
  if (pathValue === "") return [];
  if (!pathValue.startsWith("/")) throw new RoadmapError("JSON Patch path 必须是空字符串或以 / 开头");
  const segments = pathValue.slice(1).split("/").map(part => {
    if (/~(?![01])/u.test(part)) throw new RoadmapError(`JSON Patch path 转义无效：${pathValue}`);
    return part.replace(/~1/g, "/").replace(/~0/g, "~");
  });
  if (segments.some(segment => ["__proto__", "prototype", "constructor"].includes(segment))) {
    throw new RoadmapError("JSON Patch path 含有禁止的对象键");
  }
  return segments;
}

function arrayIndex(value: string, length: number, allowEnd: boolean): number {
  if (!/^(0|[1-9]\d*)$/u.test(value)) throw new RoadmapError(`JSON Patch 数组索引无效：${value}`);
  const index = Number(value);
  if (!Number.isSafeInteger(index) || index > length || (!allowEnd && index === length)) throw new RoadmapError(`JSON Patch 数组索引超出范围：${value}`);
  return index;
}

function applyPatch(document: unknown, patch: RoadmapPatch): unknown {
  const segments = decodePointer(patch.path);
  if (segments.length === 0) {
    if (patch.op === "remove") throw new RoadmapError("不能删除 Roadmap 根对象");
    return structuredClone(patch.value);
  }

  const next = structuredClone(document) as unknown as Record<string, unknown>;
  let parent: unknown = next;
  for (const segment of segments.slice(0, -1)) {
    if (Array.isArray(parent)) {
      const index = arrayIndex(segment, parent.length, false);
      parent = parent[index];
    } else if (parent && typeof parent === "object" && Object.hasOwn(parent, segment)) {
      parent = (parent as Record<string, unknown>)[segment];
    } else throw new RoadmapError(`JSON Patch 路径不存在：${patch.path}`);
  }
  const leaf = segments.at(-1)!;
  if (Array.isArray(parent)) {
    if (patch.op === "add" && leaf === "-") parent.push(structuredClone(patch.value));
    else {
      const index = arrayIndex(leaf, parent.length, patch.op === "add");
      if (patch.op === "add") parent.splice(index, 0, structuredClone(patch.value));
      else if (patch.op === "replace") parent[index] = structuredClone(patch.value);
      else parent.splice(index, 1);
    }
  } else if (parent && typeof parent === "object") {
    const record = parent as Record<string, unknown>;
    if (patch.op !== "add" && !Object.hasOwn(record, leaf)) throw new RoadmapError(`JSON Patch 路径不存在：${patch.path}`);
    if (patch.op === "remove") delete record[leaf];
    else record[leaf] = structuredClone(patch.value);
  } else throw new RoadmapError(`JSON Patch 父路径不是对象或数组：${patch.path}`);

  return next;
}

function applyEntityOperation(document: RoadmapDocument, operation: RoadmapEntityOperation): RoadmapDocument {
  const next = structuredClone(document);
  const tasks = next.launchPlans.current.tasks;
  const findTask = (taskId: string) => {
    const index = tasks.findIndex(task => task.id === taskId);
    if (index < 0) throw new RoadmapError(`找不到任务: ${taskId}`, "NOT_FOUND");
    return index;
  };
  if (operation.op === "update_task") {
    const index = findTask(operation.taskId);
    tasks[index] = { ...tasks[index], ...structuredClone(operation.fields), id: operation.taskId };
  } else if (operation.op === "add_task") {
    if (tasks.some(task => task.id === operation.task.id)) throw new RoadmapError(`任务 ID 已存在: ${operation.task.id}`);
    tasks.push(structuredClone(operation.task));
    next.launchPlans.current.milestoneIds = [...new Set([...next.launchPlans.current.milestoneIds, ...operation.task.milestoneIds])];
  } else if (operation.op === "reorder_tasks") {
    if (operation.taskIds.length !== tasks.length || new Set(operation.taskIds).size !== operation.taskIds.length
      || operation.taskIds.some(id => !tasks.some(task => task.id === id))) {
      throw new RoadmapError("reorder_tasks 必须恰好包含当前所有任务 ID，且不能重复");
    }
    const byId = new Map(tasks.map(task => [task.id, task]));
    next.launchPlans.current.tasks = operation.taskIds.map(id => byId.get(id)!);
  } else if (operation.op === "set_task_status") {
    tasks[findTask(operation.taskId)].status = operation.status;
  } else if (operation.op === "append_task_evidence") {
    if (!operation.evidence.length) throw new RoadmapError("追加的验收证据不能为空");
    const task = tasks[findTask(operation.taskId)];
    task.acceptanceEvidence.push(...operation.evidence);
  } else if (operation.op === "merge_tasks") {
    const ids = [...new Set(operation.sourceTaskIds)];
    if (ids.length < 2 || ids.length !== operation.sourceTaskIds.length) throw new RoadmapError("合并任务至少需要两个且不重复的 sourceTaskIds");
    const indexes = ids.map(findTask);
    const existingTargetIndex = tasks.findIndex(task => task.id === operation.targetTask.id);
    if (existingTargetIndex >= 0 && !ids.includes(operation.targetTask.id)) throw new RoadmapError(`合并目标任务 ID 已存在: ${operation.targetTask.id}`);
    const merged = structuredClone(operation.targetTask);
    const sources = indexes.map(index => tasks[index]);
    merged.milestoneIds = [...new Set([...merged.milestoneIds, ...sources.flatMap(task => task.milestoneIds)])];
    merged.acceptanceCriteria = [...new Set([...merged.acceptanceCriteria, ...sources.flatMap(task => task.acceptanceCriteria)])];
    merged.acceptanceEvidence = [...new Set([...merged.acceptanceEvidence, ...sources.flatMap(task => task.acceptanceEvidence)])];
    merged.relatedDocuments = [...new Map([...merged.relatedDocuments, ...sources.flatMap(task => task.relatedDocuments)].map(reference => [
      reference.kind === "environment" || reference.kind === "domain" ? `${reference.kind}:${reference.id}` : `${reference.kind}:${reference.domainId}:${reference.id}`,
      reference,
    ])).values()];
    merged.testTargets = [...new Map([...merged.testTargets, ...sources.flatMap(task => task.testTargets)].map(target => [
      target.kind === "project" ? "project" : `${target.kind}:${target.id}`,
      target,
    ])).values()];
    next.launchPlans.current.milestoneIds = [...new Set([...next.launchPlans.current.milestoneIds, ...merged.milestoneIds])];
    const insertAt = Math.min(...indexes);
    for (const index of [...indexes].sort((a, b) => b - a)) tasks.splice(index, 1);
    tasks.splice(insertAt, 0, merged);
  } else if (operation.op === "remove_task") {
    tasks.splice(findTask(operation.taskId), 1);
  } else if (operation.op === "add_milestone") {
    if (next.roadmap.milestones.some(item => item.id === operation.milestone.id)) throw new RoadmapError(`里程碑 ID 已存在: ${operation.milestone.id}`);
    next.roadmap.milestones.push(structuredClone(operation.milestone));
    if (!next.launchPlans.current.milestoneIds.includes(operation.milestone.id)) next.launchPlans.current.milestoneIds.push(operation.milestone.id);
  } else if (operation.op === "update_milestone") {
    const milestone = next.roadmap.milestones.find(item => item.id === operation.milestoneId);
    if (!milestone) throw new RoadmapError(`找不到里程碑: ${operation.milestoneId}`, "NOT_FOUND");
    Object.assign(milestone, structuredClone(operation.fields), { id: operation.milestoneId });
  } else {
    const index = next.roadmap.milestones.findIndex(item => item.id === operation.milestoneId);
    if (index < 0) throw new RoadmapError(`找不到里程碑: ${operation.milestoneId}`, "NOT_FOUND");
    next.roadmap.milestones.splice(index, 1);
    next.launchPlans.current.milestoneIds = next.launchPlans.current.milestoneIds.filter(id => id !== operation.milestoneId);
    next.launchPlans.current.tasks = next.launchPlans.current.tasks.map(task => ({
      ...task, milestoneIds: task.milestoneIds.filter(id => id !== operation.milestoneId),
    }));
  }
  return next;
}

export async function applyProjectRoadmapPatch(projectKey: string, patches: Array<RoadmapPatch | RoadmapEntityOperation>, options: { allowCompletion?: boolean; completionEvidence?: string; allowTaskCompletion?: boolean; taskCompletionEvidence?: string } = {}) {
  if (!patches.length || patches.length > 100) throw new RoadmapError("一次 Roadmap 修改需要包含 1 到 100 项操作");
  const remoteTags = patches.some(patch => "path" in patch) ? await tryFetchGitHubTagRefs(projectKey) : null;
  return enqueue(projectKey, async () => {
    const target = await resolveRoadmapTarget(projectKey, true);
    const rootReplacement = patches.length === 1 && "path" in patches[0] ? patches[0] : undefined;
    let raw: unknown;
    try { raw = JSON.parse(await readFile(target, "utf8")) as unknown; }
    catch (error) {
      if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") raw = emptyRoadmapDocument();
      else throw new RoadmapError(`读取 Roadmap 失败：${error instanceof Error ? error.message : String(error)}`, "PATH_ERROR");
    }
    let baseline: RoadmapDocument;
    try { baseline = parseRoadmapDocument(raw); }
    catch (error) { throw new RoadmapError(`Roadmap JSON 格式无效：${error instanceof Error ? error.message : String(error)}`); }
    if (remoteTags) baseline = normalizeReleasedLaunchPlan(baseline, remoteTags.versions);
    let next: RoadmapDocument;
    if (patches.every(patch => !("path" in patch))) {
      next = baseline;
      for (const operation of patches as RoadmapEntityOperation[]) next = applyEntityOperation(next, operation);
      try { next = parseRoadmapDocument(next); }
      catch (error) { throw new RoadmapError(`Roadmap 更新后不符合结构：${error instanceof Error ? error.message : String(error)}`); }
    } else if (patches.some(patch => !("path" in patch))) {
      throw new RoadmapError("一次批量操作不能混用 ID 操作与 JSON Patch");
    } else if (rootReplacement?.op === "replace" && rootReplacement.path === "") {
      try { next = parseRoadmapDocument(rootReplacement.value); }
      catch (error) { throw new RoadmapError(`Roadmap JSON 格式无效：${error instanceof Error ? error.message : String(error)}`); }
    } else {
      raw = baseline;
      for (const patch of patches as RoadmapPatch[]) raw = applyPatch(raw, patch);
      try { next = parseRoadmapDocument(raw); }
      catch (error) { throw new RoadmapError(`Roadmap 更新后不符合结构：${error instanceof Error ? error.message : String(error)}`); }
    }

    const previousMajor = baseline.launchPlans.current.tag?.match(/^alpha-(\d+)\.\d+$/u)?.[1];
    const nextMajor = next.launchPlans.current.tag?.match(/^alpha-(\d+)\.\d+$/u)?.[1];
    if (previousMajor && nextMajor && Number(nextMajor) > Number(previousMajor)) {
      const oldMilestoneIds = new Set(baseline.roadmap.milestones.map(milestone => milestone.id));
      next.roadmap.milestones = next.roadmap.milestones.filter(milestone => !oldMilestoneIds.has(milestone.id));
      next.launchPlans.current.milestoneIds = next.launchPlans.current.milestoneIds.filter(id => !oldMilestoneIds.has(id));
      next.launchPlans.current.tasks = next.launchPlans.current.tasks.filter(task => !task.milestoneIds.some(id => oldMilestoneIds.has(id)));
      try { next = parseRoadmapDocument(next); }
      catch (error) { throw new RoadmapError(`大版本递进后的 Roadmap 无效：${error instanceof Error ? error.message : String(error)}`); }
    }

    const previousTasks = new Map(baseline.launchPlans.current.tasks.map(task => [task.id, task]));
    const completedTasks = next.launchPlans.current.tasks.filter(task => task.status === "completed"
      && previousTasks.get(task.id)?.status !== "completed");
    if (completedTasks.length && !options.allowTaskCompletion) {
      throw new RoadmapError("任务必须通过 complete_project_task 完成，以先运行任务测试并保存 Run ID");
    }
    if (completedTasks.length && options.allowTaskCompletion && options.taskCompletionEvidence) {
      for (const task of completedTasks) task.acceptanceEvidence.push(options.taskCompletionEvidence);
    }

    const previouslyCompleted = new Set(baseline.roadmap.milestones
      .filter(milestone => milestone.status === "completed").map(milestone => milestone.id));
    for (const milestone of next.roadmap.milestones) {
      if (milestone.status !== "completed" || previouslyCompleted.has(milestone.id)) continue;
      const unfinished = next.launchPlans.current.tasks.filter(task => task.status !== "completed" && task.milestoneIds.includes(milestone.id));
      if (unfinished.length) {
        throw new RoadmapError(`里程碑「${milestone.title}」仍有未完成任务：${unfinished.map(task => task.title).join("、")}`);
      }
      if (!options.allowCompletion) throw new RoadmapError("里程碑必须通过 complete_project_milestone 完成，以先运行测试并保存到 GitHub");
      if (options.completionEvidence) {
        for (const task of next.launchPlans.current.tasks) {
          if (task.milestoneIds.includes(milestone.id)) task.acceptanceEvidence.push(options.completionEvidence);
        }
      }
    }

    const project = await loadSuperworkProject({ projectName: projectKey, includeSourceLineCounts: false });
    const environments = new Map(project.environments.map(environment => [environment.id, environment]));
    const domains = new Map(project.environments.flatMap(environment => environment.domains.map(domain => [domain.id, domain] as const)));
    const milestoneIds = new Set(next.roadmap.milestones.map(milestone => milestone.id));
    for (const task of next.launchPlans.current.tasks) {
      if (task.milestoneIds.some(id => !milestoneIds.has(id))) throw new RoadmapError(`当前版本任务「${task.title}」关联了不存在的项目里程`);
      if (task.status === "in_progress" && task.milestoneIds.some(id => next.roadmap.milestones.find(milestone => milestone.id === id)?.status !== "current")) {
        throw new RoadmapError(`进行中的任务「${task.title}」只能关联当前里程碑`);
      }
      if (project.project.id === "019-superwork" && (!task.testTargets.length || task.testTargets.some(target => target.kind !== "domain" || !domains.has(target.id)))) {
        throw new RoadmapError(`任务「${task.title}」必须关联一个或多个有效 Domain 作为复测范围`);
      }
      for (const reference of task.relatedDocuments) {
        const valid = reference.kind === "environment"
          ? environments.has(reference.id)
          : reference.kind === "domain"
            ? domains.has(reference.id)
            : (() => {
              const domain = domains.get(reference.domainId);
              if (!domain) return false;
              if (reference.kind === "data") return domain.data.some(item => item.id === reference.id);
              if (reference.kind === "feature") return domain.features.some(item => item.id === reference.id);
              return domain.interfaces.some(item => item.id === reference.id);
            })();
        if (!valid) throw new RoadmapError(`当前版本任务「${task.title}」关联了不存在的 ${reference.kind} 文档：${reference.id}`);
      }
    }

    await saveRoadmapDocument(target, next);
    return {
      projectKey,
      ok: true,
      changed: patches.map(operation => {
        if ("path" in operation) return { op: operation.op, path: operation.path };
        switch (operation.op) {
          case "add_task": return { op: operation.op, entityIds: [operation.task.id], fields: [], status: next.launchPlans.current.tasks.find(task => task.id === operation.task.id)?.status };
          case "reorder_tasks": return { op: operation.op, entityIds: operation.taskIds, fields: [] };
          case "update_task": return { op: operation.op, entityIds: [operation.taskId], fields: Object.keys(operation.fields), status: next.launchPlans.current.tasks.find(task => task.id === operation.taskId)?.status };
          case "set_task_status": return { op: operation.op, entityIds: [operation.taskId], fields: ["status"], status: next.launchPlans.current.tasks.find(task => task.id === operation.taskId)?.status };
          case "append_task_evidence": return { op: operation.op, entityIds: [operation.taskId], fields: ["acceptanceEvidence"] };
          case "merge_tasks": return { op: operation.op, entityIds: [...operation.sourceTaskIds, operation.targetTask.id], fields: [] };
          case "remove_task": return { op: operation.op, entityIds: [operation.taskId], fields: [] };
          case "add_milestone": return { op: operation.op, entityIds: [operation.milestone.id], fields: [], status: next.roadmap.milestones.find(milestone => milestone.id === operation.milestone.id)?.status };
          case "update_milestone": return { op: operation.op, entityIds: [operation.milestoneId], fields: Object.keys(operation.fields), status: next.roadmap.milestones.find(milestone => milestone.id === operation.milestoneId)?.status };
          case "remove_milestone": return { op: operation.op, entityIds: [operation.milestoneId], fields: [] };
        }
      }),
      diagnostics: { errors: 0, warnings: 0 },
    };
  });
}
