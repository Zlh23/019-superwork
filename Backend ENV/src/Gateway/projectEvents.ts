import fs from "node:fs";
import path from "node:path";
import { safeProjectDir } from "@backend/Workspace/projectPath";
import { PROJECTS_ROOT } from "@backend/Workspace/catalogRoot";
import { loadProject } from "@backend/Workspace/loadProject";

type EventType = "snapshot" | "project-changed" | "catalog-changed";
type ProjectEvent = { type: EventType; project: string; revision: number; paths: string[] };
type Listener = (event: ProjectEvent) => void;
type WatchEntry = {
  project: string;
  root: string;
  listeners: Set<Listener>;
  watchers: Map<string, fs.FSWatcher>;
  pendingPaths: Set<string>;
  debounce: NodeJS.Timeout | null;
  revision: number;
  close: () => void;
};

const projectWatchers = new Map<string, WatchEntry>();
const catalogListeners = new Set<(revision: number) => void>();
let catalogRevision = 0;
let projectRevision = 0;
let catalogRootWatcher: fs.FSWatcher | null = null;
let catalogProjectWatchers = new Map<string, fs.FSWatcher>();
let catalogDocsWatchers = new Map<string, fs.FSWatcher>();
let catalogDebounce: NodeJS.Timeout | null = null;

function watchableDirectory(candidate: string, projectRoot: string, allowOutside = false) {
  try {
    const info = fs.lstatSync(candidate);
    if (!info.isDirectory() || info.isSymbolicLink()) return false;
    const real = fs.realpathSync(candidate);
    return allowOutside || real.startsWith(`${projectRoot}${path.sep}`);
  } catch {
    return false;
  }
}

function relativeName(projectRoot: string, watchRoot: string, filename: string | Buffer | null) {
  if (filename == null) return path.relative(projectRoot, watchRoot).split(path.sep).join("/");
  const resolved = path.resolve(watchRoot, filename.toString());
  const relative = path.relative(projectRoot, resolved);
  return relative && !relative.startsWith(`..${path.sep}`) && relative !== ".."
    ? relative.split(path.sep).join("/")
    : path.relative(projectRoot, watchRoot).split(path.sep).join("/");
}

function gitCommonDirectory(projectRoot: string) {
  const marker = path.join(projectRoot, ".git");
  try {
    const stat = fs.lstatSync(marker);
    if (stat.isDirectory() && !stat.isSymbolicLink()) return fs.realpathSync(marker);
    if (!stat.isFile() || stat.isSymbolicLink()) return null;
    const text = fs.readFileSync(marker, "utf8");
    const target = text.match(/^gitdir:\s*(.+)\s*$/m)?.[1];
    if (!target) return null;
    const resolved = path.resolve(projectRoot, target);
    return fs.realpathSync(resolved);
  } catch {
    return null;
  }
}

function projectWatchRoots(project: string, root: string): Array<{ absolute: string; label: string; recursive: boolean; filter?: string }> {
  const roots: Array<{ absolute: string; label: string; recursive: boolean; filter?: string }> = [];
  const docs = path.join(root, ".Alpha_Workspace");
  if (watchableDirectory(docs, root)) roots.push({ absolute: docs, label: ".Alpha_Workspace", recursive: true });

  const snapshot = loadProject(project, { scope: "catalog" });
  const environments = snapshot.status === 200 && Array.isArray((snapshot.body as any).environments)
    ? (snapshot.body as any).environments as Array<{ name?: unknown }>
    : [];
  for (const environment of environments) {
    if (typeof environment.name !== "string" || !environment.name.trim()) continue;
    for (const child of ["src", "test"]) {
      const candidate = path.join(root, environment.name, child);
      if (watchableDirectory(candidate, root)) roots.push({ absolute: candidate, label: path.relative(root, candidate).split(path.sep).join("/"), recursive: true });
    }
  }

  const ownedPaths = [
    (snapshot.body as any)?.sourceOwnership,
    (snapshot.body as any)?.testOwnership,
  ].flatMap((records) => records && typeof records === "object" && !Array.isArray(records) ? Object.keys(records) : []);
  for (const relative of ownedPaths) {
    if (typeof relative !== "string" || !relative.trim() || path.isAbsolute(relative)) continue;
    const absolute = path.resolve(root, relative);
    const fromRoot = path.relative(root, absolute);
    if (!fromRoot || fromRoot === ".." || fromRoot.startsWith(`..${path.sep}`)) continue;
    const parent = path.dirname(absolute);
    if (watchableDirectory(parent, root)) {
      roots.push({ absolute: parent, label: path.relative(root, parent).split(path.sep).join("/"), recursive: false, filter: path.basename(absolute) });
    }
  }

  const gitDir = gitCommonDirectory(root);
  if (gitDir) {
    const tags = path.join(gitDir, "refs", "tags");
    if (watchableDirectory(tags, root, true)) roots.push({ absolute: tags, label: ".git/refs/tags", recursive: true });
    if (watchableDirectory(gitDir, root, true)) roots.push({ absolute: gitDir, label: ".git", recursive: false, filter: "packed-refs" });
  }
  return roots;
}

function emit(entry: WatchEntry, type: EventType, paths: string[] = []) {
  const event: ProjectEvent = { type, project: entry.project, revision: ++projectRevision, paths };
  entry.revision = event.revision;
  for (const listener of entry.listeners) listener(event);
}

function scheduleProjectChange(entry: WatchEntry, changedPath: string) {
  entry.pendingPaths.add(changedPath);
  if (entry.debounce) clearTimeout(entry.debounce);
  entry.debounce = setTimeout(() => {
    entry.debounce = null;
    const paths = [...entry.pendingPaths].sort();
    entry.pendingPaths.clear();
    if (paths.includes(".Alpha_Workspace/project.json")) syncProjectWatchers(entry);
    emit(entry, "project-changed", paths.length > 100 ? ["*"] : paths);
  }, 80);
  entry.debounce.unref?.();
}

function syncProjectWatchers(entry: WatchEntry) {
  const roots = projectWatchRoots(entry.project, entry.root);
  const next = new Map<string, typeof roots[number]>();
  for (const item of roots) {
    const previous = next.get(item.absolute);
    next.set(item.absolute, previous && previous.filter !== item.filter
      ? { ...previous, recursive: previous.recursive || item.recursive, filter: undefined }
      : item);
  }
  for (const [absolute, watcher] of entry.watchers) {
    if (!next.has(absolute)) {
      watcher.close();
      entry.watchers.delete(absolute);
    }
  }
  for (const [absolute, info] of next) {
    if (entry.watchers.has(absolute)) continue;
    try {
      const watcher = fs.watch(absolute, { recursive: info.recursive }, (_eventType, filename) => {
        if (info.filter && filename?.toString() !== info.filter) return;
        scheduleProjectChange(entry, relativeName(entry.root, absolute, filename));
      });
      watcher.on("error", () => scheduleProjectChange(entry, info.label));
      entry.watchers.set(absolute, watcher);
    } catch {
      // Missing or unsupported optional directories do not disable other project watches.
    }
  }
}

function closeProjectEntry(entry: WatchEntry) {
  if (entry.debounce) clearTimeout(entry.debounce);
  for (const watcher of entry.watchers.values()) watcher.close();
  entry.watchers.clear();
  entry.listeners.clear();
}

function startProjectWatch(project: string, root: string) {
  const entry: WatchEntry = {
    project,
    root,
    listeners: new Set(),
    watchers: new Map(),
    pendingPaths: new Set(),
    debounce: null,
    revision: projectRevision,
    close: () => closeProjectEntry(entry),
  };
  syncProjectWatchers(entry);
  return entry;
}

function notifyCatalogChanged() {
  if (catalogDebounce) clearTimeout(catalogDebounce);
  catalogDebounce = setTimeout(() => {
    catalogDebounce = null;
    const revision = ++catalogRevision;
    for (const listener of catalogListeners) listener(revision);
  }, 100);
  catalogDebounce.unref?.();
}

function syncCatalogWatchers() {
  if (!catalogListeners.size) return;
  const next = new Map<string, string>();
  try {
    for (const item of fs.readdirSync(PROJECTS_ROOT, { withFileTypes: true })) {
      if (!item.isDirectory() || item.isSymbolicLink() || item.name.startsWith(".")) continue;
      const projectRoot = path.join(PROJECTS_ROOT, item.name);
      if (!watchableDirectory(projectRoot, PROJECTS_ROOT)) continue;
      next.set(projectRoot, item.name);
    }
  } catch { return; }
  for (const [root, watcher] of catalogProjectWatchers) {
    if (!next.has(root)) {
      watcher.close();
      catalogProjectWatchers.delete(root);
      const docs = catalogDocsWatchers.get(root);
      docs?.close();
      catalogDocsWatchers.delete(root);
    }
  }
  for (const [root, name] of next) {
    if (!catalogProjectWatchers.has(root)) {
      try {
        const watcher = fs.watch(root, (_eventType, filename) => {
          if (filename?.toString() !== ".Alpha_Workspace") return;
          attachCatalogDocsWatcher(root);
          notifyCatalogChanged();
        });
        catalogProjectWatchers.set(root, watcher);
      } catch { /* an inaccessible project must not block the catalog stream */ }
    }
    attachCatalogDocsWatcher(root);
  }
}

function attachCatalogDocsWatcher(root: string) {
  const docs = path.join(root, ".Alpha_Workspace");
  if (catalogDocsWatchers.has(root) || !watchableDirectory(docs, root)) return;
  try {
    const watcher = fs.watch(docs, (_type, child) => {
      if (child?.toString() === "project.json") notifyCatalogChanged();
    });
    catalogDocsWatchers.set(root, watcher);
  } catch { /* the catalog event still prompts a client refresh */ }
}

function startCatalogWatchers() {
  if (catalogRootWatcher) return;
  try {
    catalogRootWatcher = fs.watch(PROJECTS_ROOT, (_eventType, filename) => {
      if (filename) {
        const candidate = path.join(PROJECTS_ROOT, filename.toString());
        if (watchableDirectory(candidate, PROJECTS_ROOT)) syncCatalogWatchers();
      }
      notifyCatalogChanged();
    });
    catalogRootWatcher.on("error", () => notifyCatalogChanged());
    syncCatalogWatchers();
  } catch { catalogRootWatcher = null; }
}

function stopCatalogWatchers() {
  catalogRootWatcher?.close();
  catalogRootWatcher = null;
  for (const watcher of catalogProjectWatchers.values()) watcher.close();
  for (const watcher of catalogDocsWatchers.values()) watcher.close();
  catalogProjectWatchers.clear();
  catalogDocsWatchers.clear();
  if (catalogDebounce) clearTimeout(catalogDebounce);
  catalogDebounce = null;
}

export function serveProjectEvents(request: Request) {
  const params = new URL(request.url).searchParams;
  const project = params.get("name") || "";
  const root = safeProjectDir(project);
  if (!root) return Response.json({ error: "项目名称无效" }, { status: 400 });
  const loaded = loadProject(project);
  if (loaded.status !== 200) return Response.json(loaded.body, { status: loaded.status });

  const encoder = new TextEncoder();
  let entry = projectWatchers.get(project);
  if (!entry) {
    entry = startProjectWatch(project, root);
    projectWatchers.set(project, entry);
  }
  const currentEntry = entry;
  let closed = false;
  let heartbeat: NodeJS.Timeout | null = null;
  let listener: Listener | null = null;
  let catalogListener: ((revision: number) => void) | null = null;
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      const enqueue = (event: ProjectEvent) => {
        if (closed) return;
        try { controller.enqueue(encoder.encode(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`)); }
        catch { close(); }
      };
      const close = () => {
        if (closed) return;
        closed = true;
        if (heartbeat) clearInterval(heartbeat);
        if (listener) currentEntry.listeners.delete(listener);
        if (catalogListener) catalogListeners.delete(catalogListener);
        if (catalogListeners.size === 0) stopCatalogWatchers();
        if (currentEntry.listeners.size === 0) {
          currentEntry.close();
          projectWatchers.delete(project);
        }
        request.signal.removeEventListener("abort", close);
        try { controller.close(); } catch { /* response already closed */ }
      };
      catalogListener = (revision: number) => enqueue({ type: "catalog-changed", project, revision, paths: [] });
      listener = enqueue;
      currentEntry.listeners.add(enqueue);
      catalogListeners.add(catalogListener);
      startCatalogWatchers();
      request.signal.addEventListener("abort", close, { once: true });
      heartbeat = setInterval(() => {
        if (!closed) try { controller.enqueue(encoder.encode(": keep-alive\n\n")); } catch { close(); }
      }, 20_000);
      heartbeat.unref?.();
      enqueue({ type: "snapshot", project, revision: currentEntry.revision, paths: [] });
    },
    cancel() {
      if (closed) return;
      closed = true;
      if (heartbeat) clearInterval(heartbeat);
      if (listener) currentEntry.listeners.delete(listener);
      if (catalogListener) catalogListeners.delete(catalogListener);
      if (catalogListeners.size === 0) stopCatalogWatchers();
      if (currentEntry.listeners.size === 0) {
        currentEntry.close();
        projectWatchers.delete(project);
      }
    },
  });
  return new Response(body, { headers: {
    "content-type": "text/event-stream; charset=utf-8",
    "cache-control": "no-cache, no-transform",
    connection: "keep-alive",
    "x-accel-buffering": "no",
  } });
}

export function activeProjectEventWatchCount() {
  return projectWatchers.size;
}
