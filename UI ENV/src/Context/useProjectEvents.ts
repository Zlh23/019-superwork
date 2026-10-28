"use client";

import { useEffect, useRef } from "react";

export type ProjectChangeEvent = {
  type?: "snapshot" | "project-changed";
  project?: string;
  revision?: number;
  paths?: string[];
};

/** Subscribe to the single project event stream owned by the workspace controller. */
export function useProjectEventListener(projectName: string, listener: (event: ProjectChangeEvent) => void) {
  const listenerRef = useRef(listener);
  useEffect(() => { listenerRef.current = listener; }, [listener]);
  useEffect(() => {
    if (!projectName) return;
    const handle = (event: Event) => {
      const detail = (event as CustomEvent<ProjectChangeEvent>).detail;
      if (detail?.project === projectName) listenerRef.current(detail);
    };
    window.addEventListener("alpha-workspace:project-changed", handle);
    return () => window.removeEventListener("alpha-workspace:project-changed", handle);
  }, [projectName]);
}
