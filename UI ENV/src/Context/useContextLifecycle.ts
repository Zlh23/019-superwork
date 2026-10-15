"use client";

import { useSyncExternalStore } from "react";

export type WorkspaceLifecycleStage = "Start" | "Update" | "End";

/** Mounted UI state only; End is resource teardown, not a post-unmount render. */
export function useContextLifecycle(): Exclude<WorkspaceLifecycleStage, "End"> {
  return useSyncExternalStore(
    subscribeToMount,
    getClientStage,
    getServerStage,
  );
}

function subscribeToMount() {
  return () => undefined;
}

function getClientStage(): "Update" {
  return "Update";
}

function getServerStage(): "Start" {
  return "Start";
}
