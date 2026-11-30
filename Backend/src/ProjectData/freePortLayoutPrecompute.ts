import { watch, type FSWatcher } from "node:fs";
import path from "node:path";
import { Worker } from "node:worker_threads";
import {
  freePortLayoutSnapshotKey,
  type FreePortGraph,
} from "../../../Frontend/vendor/021-FAE/Frontend Engine/src/ArchitectureEngine/packages/frontend-engine-ui/src/graph/freePortLayout.ts";
import { listLocalProjects, loadSuperworkProject, resolveProjectDirectory } from "./localWorkspaceData";
import { environmentFreePortGraph, projectFreePortGraph } from "./freePortGraphInput";
import { readFreePortLayout, writeFreePortLayout } from "./freePortLayoutStore";

export type FreePortLayoutJobStatus = "idle" | "queued" | "running" | "ready" | "failed";
type StatusRecord = { status: FreePortLayoutJobStatus; key?: string; message?: string; updatedAt: string };
type WorkerResponse = { snapshot?: { key: string; result: { initial: unknown; optimized: unknown } }; error?: string };

const statuses = new Map<string, StatusRecord>();
const generations = new Map<string, number>();
const dirtyProjects = new Set<string>();
const metadataWatchers = new Map<string, () => void>();
const projectDebounce = new Map<string, ReturnType<typeof setTimeout>>();
const watcherRefreshTimers = new Map<string, ReturnType<typeof setTimeout>>();
let catalogWatcher: FSWatcher | undefined;
let catalogDebounce: ReturnType<typeof setTimeout> | undefined;
let started = false;
let processing = false;

const statusKey = (projectKey: string, scope: string) => `${projectKey}\u0000${scope}`;
const layoutSeedCount = 4;
function updateStatus(projectKey: string, scope: string, status: FreePortLayoutJobStatus, key?: string, message?: string) {
  statuses.set(statusKey(projectKey, scope), { status, ...(key ? { key } : {}), ...(message ? { message } : {}), updatedAt: new Date().toISOString() });
}

function queueProject(projectKey: string) {
  generations.set(projectKey, (generations.get(projectKey) || 0) + 1);
  const previous = projectDebounce.get(projectKey);
  if (previous) clearTimeout(previous);
  projectDebounce.set(projectKey, setTimeout(() => {
    projectDebounce.delete(projectKey);
    dirtyProjects.add(projectKey);
    void pumpQueue();
  }, 180));
}

function watchProjectDocuments(projectKey: string, directory: string) {
  const watchers: FSWatcher[] = [];
  const scheduleWatcherRefresh = () => {
    const previous = watcherRefreshTimers.get(projectKey);
    if (previous) clearTimeout(previous);
    watcherRefreshTimers.set(projectKey, setTimeout(() => {
      watcherRefreshTimers.delete(projectKey);
      const stop = metadataWatchers.get(projectKey);
      if (!stop) return;
      stop();
      metadataWatchers.set(projectKey, watchProjectDocuments(projectKey, directory));
    }, 180));
  };
  const onDirectory = (watchedDirectory: string, relevant: (filename: string) => boolean, watchDirectoryChanges = false) => {
    try {
      watchers.push(watch(watchedDirectory, (eventType, filename) => {
        const name = filename?.toString() || "";
        if (!name || relevant(name)) queueProject(projectKey);
        if (eventType === "rename" && watchDirectoryChanges && (!name || name === "domains" || name === "environments")) scheduleWatcherRefresh();
      }));
    } catch { /* Missing document directories are handled by project loading. */ }
  };
  const metadata = path.join(directory, ".Superwork");
  onDirectory(metadata, name => name === "project.json" || name === "environments" || name === "domains", true);
  onDirectory(path.join(metadata, "environments"), name => name.endsWith(".json"));
  onDirectory(path.join(metadata, "domains"), name => name.endsWith(".json"));
  return () => watchers.forEach(watcher => watcher.close());
}

async function refreshProjectWatchers() {
  let projects;
  try { projects = await listLocalProjects(); }
  catch { return; }
  // The running workbench is the first graph the user expects to inspect;
  // queue its snapshots before the rest of the local project catalog.
  projects.sort((left, right) => Number(right.id === "019-superwork") - Number(left.id === "019-superwork"));
  const active = new Set(projects.map(project => project.id));
  for (const [projectKey, stop] of metadataWatchers) {
    if (active.has(projectKey)) continue;
    stop();
    metadataWatchers.delete(projectKey);
    const refreshTimer = watcherRefreshTimers.get(projectKey);
    if (refreshTimer) clearTimeout(refreshTimer);
    watcherRefreshTimers.delete(projectKey);
    dirtyProjects.delete(projectKey);
    generations.delete(projectKey);
  }
  for (const project of projects) {
    const isNew = !metadataWatchers.has(project.id);
    if (isNew) {
      try {
        const directory = await resolveProjectDirectory(project.id);
        metadataWatchers.set(project.id, watchProjectDocuments(project.id, directory));
      } catch { continue; }
    }
    if (isNew) queueProject(project.id);
  }
}

function runLayoutWorker(graph: FreePortGraph, key: string, scope: string): Promise<WorkerResponse> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./freePortLayoutWorker.mjs", import.meta.url), {
      workerData: { graph, key, seedCount: scope === "project" ? 1 : layoutSeedCount },
      // V8 heap-size flags configure the parent process and Node rejects them
      // when copied to a Worker. Keep the TS loader needed by the imported
      // shared layout module, while letting the Worker use its own isolate.
      execArgv: process.execArgv.filter(argument => !argument.startsWith("--max-old-space-size")),
    });
    let settled = false;
    const finish = (callback: () => void) => {
      if (settled) return;
      settled = true;
      void worker.terminate();
      callback();
    };
    worker.once("message", (message: WorkerResponse) => finish(() => resolve(message)));
    worker.once("error", error => finish(() => reject(error)));
    worker.once("exit", code => {
      if (code !== 0) finish(() => reject(new Error(`算法 A Worker 退出，代码 ${code}`)));
    });
  });
}

async function computeGraph(projectKey: string, scope: string, graph: FreePortGraph, generation: number) {
  const seedCount = scope === "project" ? 1 : layoutSeedCount;
  const key = freePortLayoutSnapshotKey(graph, { seedCount });
  if (generations.get(projectKey) !== generation) return;
  updateStatus(projectKey, scope, "queued", key);
  try {
    const stored = await readFreePortLayout(projectKey, scope);
    if (stored?.key === key) {
      updateStatus(projectKey, scope, "ready", key);
      return;
    }
  } catch (error) {
    updateStatus(projectKey, scope, "failed", key, error instanceof Error ? error.message : String(error));
    return;
  }
  if (generations.get(projectKey) !== generation) return;
  updateStatus(projectKey, scope, "running", key);
  try {
    const response = await runLayoutWorker(graph, key, scope);
    if (response.error) throw new Error(response.error);
    if (!response.snapshot || response.snapshot.key !== key) throw new Error("算法 A 没有返回匹配输入的完整布局快照");
    if (generations.get(projectKey) !== generation) return;
    await writeFreePortLayout(projectKey, scope, response.snapshot);
    updateStatus(projectKey, scope, "ready", key);
  } catch (error) {
    updateStatus(projectKey, scope, "failed", key, error instanceof Error ? error.message : String(error));
  }
}

async function processProject(projectKey: string) {
  const generation = generations.get(projectKey) || 0;
  let project;
  try { project = await loadSuperworkProject({ projectName: projectKey, includeSourceLineCounts: false }); }
  catch (error) {
    updateStatus(projectKey, "project", "failed", undefined, error instanceof Error ? error.message : String(error));
    return;
  }
  updateStatus(projectKey, "project", "ready");
  const graph = project.project.projectGraph;
  const work = [{ scope: "project", graph: projectFreePortGraph(graph) }, ...graph.environments.map(environment => ({
    scope: `environment:${environment.id}`,
    graph: environmentFreePortGraph(graph, environment.id),
  }))];
  for (const item of work) {
    if (generations.get(projectKey) !== generation) return;
    await computeGraph(projectKey, item.scope, item.graph, generation);
  }
}

async function pumpQueue() {
  if (processing) return;
  processing = true;
  try {
    while (dirtyProjects.size) {
      const projectKey = dirtyProjects.values().next().value as string;
      dirtyProjects.delete(projectKey);
      await processProject(projectKey);
    }
  } finally {
    processing = false;
    if (dirtyProjects.size) void pumpQueue();
  }
}

/** Read-only state used by the UI; it never schedules or runs a layout. */
export function freePortLayoutStatus(projectKey: string, scope: string, key: string): StatusRecord {
  const state = statuses.get(statusKey(projectKey, scope));
  if (state?.key === key) return state;
  const projectState = statuses.get(statusKey(projectKey, "project"));
  if (projectState?.status === "failed") return { ...projectState, key };
  return { status: "idle", updatedAt: new Date().toISOString() };
}

/** Starts startup discovery plus document watchers. Layouts run one-at-a-time in isolated Workers. */
export function startFreePortLayoutPrecomputation() {
  if (started) return;
  started = true;
  void refreshProjectWatchers();
  const root = process.env.SUPERWORK_PROJECTS_ROOT || path.resolve(process.cwd(), "../..");
  try {
    catalogWatcher = watch(root, eventType => {
      if (eventType !== "rename") return;
      if (catalogDebounce) clearTimeout(catalogDebounce);
      catalogDebounce = setTimeout(() => void refreshProjectWatchers(), 300);
    });
  } catch { /* Initial discovery still runs; project reads surface unavailable roots. */ }
}
