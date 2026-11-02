import { createLocalProjectWatcher } from "@/ProjectData/localWorkspaceData";

export type ProjectDataArea = "workspace" | "roadmap" | "tests" | "catalog";
export type ProjectRealtimeEvent = {
  type: "change";
  project: string;
  revision: number;
  areas: ProjectDataArea[];
  paths?: string[];
};
type Subscriber = (event: ProjectRealtimeEvent) => void;
type ProjectSession = { listeners: Set<Subscriber>; stopWatching: () => void; revision: number };

const sessions = new Map<string, ProjectSession>();

function areasForPaths(paths: string[]): ProjectDataArea[] {
  const areas = new Set<ProjectDataArea>(["workspace"]);
  if (paths.some(item => item === ".Superwork/roadmap.json")) areas.add("roadmap");
  if (paths.some(item => item === ".Superwork/project.json")) areas.add("catalog");
  if (paths.length) areas.add("tests");
  return [...areas];
}

function publish(project: string, areas: ProjectDataArea[], paths?: string[]): void {
  const session = sessions.get(project);
  if (!session) return;
  const event: ProjectRealtimeEvent = {
    type: "change",
    project,
    revision: ++session.revision,
    areas: [...new Set(areas)],
    ...(paths?.length ? { paths } : {}),
  };
  session.listeners.forEach(listener => listener(event));
}

export function publishProjectRealtimeEvent(project: string, areas: ProjectDataArea[]): void {
  publish(project, areas);
}

export function subscribeProjectRealtimeEvents(project: string, root: string, listener: Subscriber): () => void {
  let session = sessions.get(project);
  if (!session) {
    const listeners = new Set<Subscriber>();
    const created: ProjectSession = {
      listeners,
      revision: 0,
      stopWatching: createLocalProjectWatcher(paths => publish(project, areasForPaths(paths), paths), root),
    };
    sessions.set(project, created);
    session = created;
  }
  session.listeners.add(listener);
  return () => {
    const active = sessions.get(project);
    if (!active) return;
    active.listeners.delete(listener);
    if (active.listeners.size) return;
    active.stopWatching();
    sessions.delete(project);
  };
}
