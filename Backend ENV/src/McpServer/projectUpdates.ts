type Listener = (project: string) => void;

const state = globalThis as typeof globalThis & {
  __workspaceProjectUpdateListeners?: Set<Listener>;
};

const listeners = state.__workspaceProjectUpdateListeners ||= new Set<Listener>();

export function publishProjectUpdate(project: string) {
  for (const listener of listeners) listener(project);
}

export function subscribeProjectUpdates(listener: Listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
