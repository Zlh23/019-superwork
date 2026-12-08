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

export async function readProjectRoadmap(projectKey: string, options: { refreshTags?: boolean } = {}) {
  const document = await enqueue(projectKey, async () => {
    const target = await resolveRoadmapTarget(projectKey);
    return readRoadmapDocument(target);
  });
  const tags = options.refreshTags ? await tryFetchGitHubTagRefs(projectKey) : cachedGitHubTagRefs(projectKey);
  if (!tags) void fetchGitHubTagRefs(projectKey).catch(() => undefined);
  return { projectKey, path: ROADMAP_PATH, document: tags ? normalizeReleasedLaunchPlan(document, tags.versions) : document };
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
  const next = structuredClone(document);
  const plan = next.launchPlans.current;
  const latestAlpha = latestAlphaVersion(versions)?.tag;
  const publishedTag = plan.tag && versions.some(version => version.tag === plan.tag);
  if (publishedTag) {
    plan.tag = incrementAlphaVersion(latestAlpha ?? plan.tag);
    plan.tasks = plan.tasks.filter(task => task.status !== "completed");
  } else if (!plan.tag || (/^alpha-\d+\.\d+$/u.test(plan.tag) && latestAlpha && compareVersionTags(plan.tag, latestAlpha) <= 0)) {
    plan.tag = incrementAlphaVersion(latestAlpha);
  }
  return next;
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

export async function applyProjectRoadmapPatch(projectKey: string, patches: RoadmapPatch[]) {
  const remoteTags = await tryFetchGitHubTagRefs(projectKey);
  return enqueue(projectKey, async () => {
    if (!patches.length || patches.length > 50) throw new RoadmapError("一次 Roadmap 补丁需要包含 1 到 50 项操作");
    const target = await resolveRoadmapTarget(projectKey, true);
    const rootReplacement = patches.length === 1 ? patches[0] : undefined;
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
    if (rootReplacement?.op === "replace" && rootReplacement.path === "") {
      try { next = parseRoadmapDocument(rootReplacement.value); }
      catch (error) { throw new RoadmapError(`Roadmap JSON 格式无效：${error instanceof Error ? error.message : String(error)}`); }
    } else {
      raw = baseline;
      for (const patch of patches) raw = applyPatch(raw, patch);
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

    const project = await loadSuperworkProject({ projectName: projectKey, includeSourceLineCounts: false });
    const environments = new Map(project.environments.map(environment => [environment.id, environment]));
    const domains = new Map(project.environments.flatMap(environment => environment.domains.map(domain => [domain.id, domain] as const)));
    const milestoneIds = new Set(next.roadmap.milestones.map(milestone => milestone.id));
    for (const task of next.launchPlans.current.tasks) {
      if (task.milestoneIds.some(id => !milestoneIds.has(id))) throw new RoadmapError(`当前版本任务「${task.title}」关联了不存在的项目里程`);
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

    const serialized = `${JSON.stringify(next, null, 2)}\n`;
    if (Buffer.byteLength(serialized, "utf8") > MAX_ROADMAP_BYTES) throw new RoadmapError("Roadmap 文件不能超过 10 MiB");
    const temp = `${target}.${process.pid}.${Date.now()}.tmp`;
    try {
      await writeFile(temp, serialized, "utf8");
      await rename(temp, target);
    } catch (error) {
      throw new RoadmapError(`保存 Roadmap 失败：${error instanceof Error ? error.message : String(error)}`, "PATH_ERROR");
    }
    return { projectKey, path: ROADMAP_PATH, applied: patches.map(patch => patch.op) };
  });
}
