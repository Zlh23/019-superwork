import { watch, type FSWatcher } from "node:fs";
import { readdir } from "node:fs/promises";
import { Worker } from "node:worker_threads";
import path from "node:path";
import { listLocalProjects, loadSuperworkProject, resolveProjectDirectory } from "./localWorkspaceData";
import { environmentFreePortGraph, projectFreePortGraph } from "./freePortGraphInput";
import type { ProjectGraph } from "./localWorkspaceContract";
import { readFreePortLayout, writeFreePortLayout } from "./freePortLayoutStore";
import { freePortLayoutSnapshotKey, type FreePortGraph, type FreePortLayoutSnapshot } from "../../../Frontend/vendor/021-FAE/Frontend Engine/src/ArchitectureEngine/packages/frontend-engine-ui/src/graph/freePortLayout";
import { freePortLayoutCacheKey } from "./freePortLayoutIdentity";
import type { GpuLayoutProgress } from "../../../Frontend/vendor/021-FAE/Frontend Engine/src/ArchitectureEngine/packages/frontend-engine-ui/src/graph/algorithmGpu/freePortLayoutGpu";

export type FreePortLayoutJobStatus = { status: "idle" | "queued" | "running" | "ready" | "stopped" | "failed"; key: string; message?: string; elapsedMs?: number; scorer?: string; snapshotAvailable?: boolean; bestScore?: number; progress?: GpuLayoutProgress };
type Job = { projectKey: string; scope: string; key: string; graph: FreePortGraph };
type WorkerMessage =
  | { type: "progress"; key: string; progress: GpuLayoutProgress }
  | { type: "incumbent"; key: string; snapshot: FreePortLayoutSnapshot; score: number; stage: string; elapsedMs: number; gpuCandidates: number; exactCandidates: number; generation: number; generations: number }
  | { type: "complete"; key: string; snapshot: FreePortLayoutSnapshot; elapsedMs: number; scorer: string; optimizationStopped: boolean }
  | { type: "failed"; key: string; message: string };

const statusByScope = new Map<string, FreePortLayoutJobStatus>();
const pendingByScope = new Map<string, Job>();
const projectWatchers = new Map<string, Map<string, FSWatcher>>();
let activeWorker: Worker | null = null;
let pumpRunning = false;
let rootWatcher: FSWatcher | undefined;
let started = false;

const scopeId = (projectKey: string, scope: string) => `${projectKey}\u0000${scope}`;

function graphForScope(projectGraph: ProjectGraph, scope: string): FreePortGraph | null {
  if (scope === "project") return projectFreePortGraph(projectGraph);
  const match = scope.match(/^environment:(.+)$/u);
  return match ? environmentFreePortGraph(projectGraph, match[1]) : null;
}

async function loadProjectGraph(projectKey: string): Promise<ProjectGraph> {
  const project = await loadSuperworkProject({ projectName: projectKey, includeSourceLineCounts: false });
  return project.project.projectGraph;
}

async function refreshProjectLayouts(projectKey: string): Promise<void> {
  let projectGraph: ProjectGraph;
  try { projectGraph = await loadProjectGraph(projectKey); }
  catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    for (const [id, job] of pendingByScope) if (job.projectKey === projectKey) pendingByScope.delete(id);
    for (const [id, status] of statusByScope) if (id.startsWith(`${projectKey}\u0000`)) statusByScope.set(id, { ...status, status: "failed", message });
    return;
  }

  const wanted = [{ scope: "project", graph: projectFreePortGraph(projectGraph) }, ...projectGraph.environments.map(environment => ({ scope: `environment:${environment.id}`, graph: environmentFreePortGraph(projectGraph, environment.id) }))];
  const wantedScopes = new Set(wanted.map(item => scopeId(projectKey, item.scope)));
  for (const [id, job] of pendingByScope) if (job.projectKey === projectKey && !wantedScopes.has(id)) pendingByScope.delete(id);

  for (const { scope, graph } of wanted) {
    // An isolated Environment is still a real diagram (for example Agent has
    // one documented Domain and no cross-Domain Interface). Do not omit it
    // from the persisted-layout catalog just because it has no relationships.
    if (!graph.nodes.length) continue;
    const id = scopeId(projectKey, scope), key = freePortLayoutCacheKey(graph);
    const queued = pendingByScope.get(id);
    const current = statusByScope.get(id);
    if (queued?.key === key || current?.key === key && (current.status === "queued" || current.status === "running")) continue;
    const cached = await readFreePortLayout(projectKey, scope).catch(() => null);
    if (cached?.cacheKey === key && cached.snapshot.key === freePortLayoutSnapshotKey(graph)) {
      pendingByScope.delete(id);
      statusByScope.set(id, { status: "ready", key });
      continue;
    }
    pendingByScope.set(id, { projectKey, scope, key, graph });
    statusByScope.set(id, { status: "queued", key });
  }
  void pump();
}

/** Reconcile every graph scope with its persisted snapshot and queue missing work. */
export async function ensureProjectFreePortLayouts(projectKey: string): Promise<void> {
  await refreshProjectLayouts(projectKey);
}

function watchProjectMetadata(projectKey: string, projectRoot: string): void {
  if (projectWatchers.has(projectKey)) return;
  const watchers = new Map<string, FSWatcher>();
  projectWatchers.set(projectKey, watchers);
  const metadataRoot = path.join(projectRoot, ".Superwork");
  let timer: ReturnType<typeof setTimeout> | undefined;
  const scheduleRefresh = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => { timer = undefined; void refreshProjectLayouts(projectKey); }, 180);
  };
  const closeRemoved = (directory: string, active: Set<string>) => {
    for (const [watched, watcher] of watchers) {
      if (path.dirname(watched) === directory && !active.has(watched)) { watcher.close(); watchers.delete(watched); }
    }
  };
  const scan = async (directory: string): Promise<void> => {
    let entries;
    try { entries = await readdir(directory, { withFileTypes: true }); } catch { closeRemoved(directory, new Set()); return; }
    const childDirectories = new Set(entries.filter(entry => entry.isDirectory() && !entry.name.startsWith(".")).map(entry => path.join(directory, entry.name)));
    for (const child of childDirectories) await watchTree(child);
    closeRemoved(directory, childDirectories);
  };
  const watchTree = async (directory: string): Promise<void> => {
    if (watchers.has(directory)) return;
    try {
      const watcher = watch(directory, { persistent: false }, (_event, filename) => {
        scheduleRefresh();
        if (filename === null || filename === undefined) void scan(directory);
        else {
          const changedPath = path.join(directory, filename.toString());
          void readdir(changedPath, { withFileTypes: true }).then(() => watchTree(changedPath)).catch(() => undefined);
          void scan(directory);
        }
      });
      watchers.set(directory, watcher);
      await scan(directory);
    } catch { /* The project loader reports malformed or unavailable metadata. */ }
  };
  void watchTree(metadataRoot);
}

async function startNext(job: Job): Promise<void> {
  const id = scopeId(job.projectKey, job.scope);
  statusByScope.set(id, { status: "running", key: job.key, snapshotAvailable: false, progress: { stage: "启动布局 Worker", generation: 0, generations: 6, evaluated: 0, checked: 0, proxyScore: Number.POSITIVE_INFINITY, exactCrossings: null, elapsedMs: 0 } });
  const worker = new Worker(new URL("./freePortLayoutWorker.ts", import.meta.url), {
    workerData: { graph: job.graph, key: job.key },
    execArgv: process.execArgv.filter(argument => !argument.startsWith("--max-old-space-size")),
    resourceLimits: { maxOldGenerationSizeMb: 512, stackSizeMb: 8 },
  });
  activeWorker = worker;
  let settled = false;
  const workerStartedAt = Date.now();
  const progressTimer = setInterval(() => {
    const current = statusByScope.get(id);
    if (settled || current?.key !== job.key || current.status !== "running") return;
    const progress = current.progress ?? { stage: "021 原生 Algorithm B 完整布局", generation: 0, generations: 1, evaluated: 0, checked: 0, proxyScore: 0, exactCrossings: null, elapsedMs: 0 };
    const elapsedMs = Date.now() - workerStartedAt;
    statusByScope.set(id, { ...current, elapsedMs, progress: { ...progress, stage: "021 原生 Algorithm B 完整布局", elapsedMs } });
  }, 1000);
  progressTimer.unref();
  let persistedScore = Number.POSITIVE_INFINITY;
  let hasPersistedSnapshot = false;
  let lastPersistedAt = 0;
  let checkpointQueue = Promise.resolve();
  const persist = async (message: Extract<WorkerMessage, { type: "incumbent" | "complete" }>, force: boolean) => {
    if (message.key !== job.key || message.snapshot.key !== freePortLayoutSnapshotKey(job.graph) || !message.snapshot.result.optimized || (message.snapshot.result.optimized as { geometryChecks?: { ok?: boolean } }).geometryChecks?.ok !== true) return;
    const nextScore = message.type === "incumbent" ? message.score : Number.NEGATIVE_INFINITY;
    if (!force && (nextScore >= persistedScore || Date.now() - lastPersistedAt < 3000 && Number.isFinite(persistedScore))) return;
    const current = statusByScope.get(id);
    const newerQueued = pendingByScope.get(id);
    if (current?.key !== job.key || newerQueued && newerQueued.key !== job.key) return;
    const latestGraph = graphForScope(await loadProjectGraph(job.projectKey), job.scope);
    if (!latestGraph || freePortLayoutCacheKey(latestGraph) !== job.key) return;
    const latestSnapshotKey = freePortLayoutSnapshotKey(latestGraph);
    if (message.snapshot.key !== latestSnapshotKey) return;
    await writeFreePortLayout(job.projectKey, job.scope, { cacheKey: job.key, snapshot: message.snapshot });
    persistedScore = nextScore;
    hasPersistedSnapshot = true;
    lastPersistedAt = Date.now();
    statusByScope.set(id, {
      ...statusByScope.get(id), status: "running", key: job.key, snapshotAvailable: true,
      elapsedMs: message.elapsedMs,
      ...(message.type === "incumbent" ? { bestScore: message.score } : {}),
      ...(message.type === "incumbent" ? { progress: { stage: message.stage, generation: message.generation, generations: message.generations, evaluated: message.gpuCandidates, checked: message.exactCandidates, proxyScore: message.score, exactCrossings: (message.snapshot.result.optimized as { crossings?: number }).crossings ?? null, elapsedMs: message.elapsedMs, bestScore: message.score } } : {}),
    });
  };
  const finish = async (message: Extract<WorkerMessage, { type: "complete" | "failed" }>) => {
    if (settled) return;
    settled = true;
    clearInterval(progressTimer);
    if (activeWorker === worker) activeWorker = null;
    await checkpointQueue.catch(() => undefined);
    if (message.type === "failed") {
      statusByScope.set(id, { ...statusByScope.get(id), status: "failed", key: job.key, message: message.message, snapshotAvailable: hasPersistedSnapshot });
    } else {
      try {
        const latestGraph = graphForScope(await loadProjectGraph(job.projectKey), job.scope);
        if (!latestGraph || freePortLayoutCacheKey(latestGraph) !== job.key || message.key !== job.key || message.snapshot.key !== freePortLayoutSnapshotKey(latestGraph)) {
          statusByScope.set(id, { status: "idle", key: job.key, message: "计算期间图输入已变化，已跳过旧结果。" });
          await refreshProjectLayouts(job.projectKey);
        } else {
          await persist(message, true);
          statusByScope.set(id, { ...statusByScope.get(id), status: message.optimizationStopped ? "stopped" : "ready", key: job.key, elapsedMs: message.elapsedMs, scorer: message.scorer, snapshotAvailable: true, message: message.optimizationStopped ? "达到 10 分钟优化上限，已保留当前最好有效布局。" : undefined });
        }
      } catch (error) {
        statusByScope.set(id, { ...statusByScope.get(id), status: "failed", key: job.key, message: error instanceof Error ? error.message : String(error), snapshotAvailable: hasPersistedSnapshot });
      }
    }
    await worker.terminate().catch(() => undefined);
    void pump();
  };
  worker.on("message", (message: WorkerMessage) => {
    if (message.key !== job.key || settled) return;
    if (message.type === "progress") {
      statusByScope.set(id, { ...statusByScope.get(id), status: "running", key: job.key, snapshotAvailable: hasPersistedSnapshot, progress: message.progress, elapsedMs: message.progress.elapsedMs });
    } else if (message.type === "incumbent") {
      checkpointQueue = checkpointQueue.then(() => persist(message, false)).catch(error => {
        statusByScope.set(id, { ...statusByScope.get(id), status: "running", key: job.key, message: error instanceof Error ? `快照保存失败：${error.message}` : `快照保存失败：${String(error)}` });
      });
    } else void finish(message);
  });
  worker.once("error", error => { void finish({ type: "failed", key: job.key, message: error.message }); });
  worker.once("exit", code => {
    if (!settled) void finish({ type: "failed", key: job.key, message: `布局 Worker 未返回结果便退出，状态码 ${code}` });
  });
}

async function pump(): Promise<void> {
  if (pumpRunning || activeWorker) return;
  pumpRunning = true;
  try {
    const next = pendingByScope.entries().next().value as [string, Job] | undefined;
    if (!next) return;
    const [id, job] = next;
    pendingByScope.delete(id);
    await startNext(job);
  } finally { pumpRunning = false; }
}

async function syncCatalog(refreshLayouts = true): Promise<void> {
  let projects;
  try { projects = await listLocalProjects(); } catch { return; }
  const projectRoot = path.resolve(process.env.SUPERWORK_PROJECTS_ROOT || path.resolve(process.cwd(), "../.."));
  const active = new Set(projects.map(project => project.id));
  for (const [projectKey, watchers] of projectWatchers) {
    if (active.has(projectKey)) continue;
    watchers.forEach(watcher => watcher.close());
    projectWatchers.delete(projectKey);
  }
  for (const project of projects) {
    try {
      const root = await resolveProjectDirectory(project.id, projectRoot);
      watchProjectMetadata(project.id, root);
      if (refreshLayouts) await refreshProjectLayouts(project.id);
    } catch { /* Invalid projects are surfaced by the workspace API. */ }
  }
}

export function startFreePortLayoutService(): void {
  if (started) return;
  started = true;
  const projectRoot = path.resolve(process.env.SUPERWORK_PROJECTS_ROOT || path.resolve(process.cwd(), "../.."));
  try {
    rootWatcher = watch(projectRoot, { persistent: false }, eventType => {
      if (eventType === "rename") void syncCatalog();
    });
  } catch { /* Initial project scan still covers the configured root. */ }
  // Keep startup responsive after a shared layout-input change. Reconcile a
  // project's snapshots when that project is opened or its metadata changes,
  // rather than queuing every workspace graph before the UI can use one.
  void syncCatalog(false);
}

export function getFreePortLayoutJobStatus(projectKey: string, scope: string, key: string): FreePortLayoutJobStatus {
  const status = statusByScope.get(scopeId(projectKey, scope));
  return status?.key === key ? status : { status: "idle", key };
}

export function stopFreePortLayoutService(): void {
  rootWatcher?.close();
  projectWatchers.forEach(watchers => watchers.forEach(watcher => watcher.close()));
  projectWatchers.clear();
  void activeWorker?.terminate();
}
