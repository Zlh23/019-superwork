"use client";

import { useEffect, useState } from "react";

export type WorkspaceLifecycleStage = "Start" | "Update" | "End";

/** Mounted UI state only; End is resource teardown, not a post-unmount render. */
export function useWorkspaceLifecycle(): Exclude<WorkspaceLifecycleStage, "End"> {
  const [stage, setStage] = useState<"Start" | "Update">("Start");
  useEffect(() => {
    // Child effects register controllers; their network results are independent events.
    setStage("Update");
  }, []);
  return stage;
}
