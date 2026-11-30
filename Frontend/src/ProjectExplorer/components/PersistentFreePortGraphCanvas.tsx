"use client";

import { useEffect, useMemo, useState } from "react";
import { FreePortGraphCanvas, freePortLayoutSnapshotKey, type FreePortGraph, type FreePortLayoutSnapshot, type FreePortGraphSelection } from "@021/frontend-engine-ui";

type LayoutStatus = "idle" | "queued" | "running" | "ready" | "failed";
type CacheState = { identity: string; status: LayoutStatus; snapshot: FreePortLayoutSnapshot | null; message?: string };

export function PersistentFreePortGraphCanvas({
  projectKey,
  scope,
  graph,
  ariaLabel,
  onSelect,
}: {
  projectKey: string;
  scope: string;
  graph: FreePortGraph;
  ariaLabel: string;
  onSelect?: (selection: FreePortGraphSelection) => void;
}) {
  const layoutSeedCount = scope === "project" ? 1 : 4;
  const inputKey = useMemo(() => freePortLayoutSnapshotKey(graph, { seedCount: layoutSeedCount }), [graph, layoutSeedCount]);
  const identity = `${projectKey}\u0000${scope}\u0000${inputKey}`;
  const [cacheState, setCacheState] = useState<CacheState>({ identity: "", status: "idle", snapshot: null });

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const poll = async () => {
      try {
        const query = new URLSearchParams({ name: projectKey, scope, key: inputKey });
        const response = await fetch(`/api/project/layout-cache?${query}`, { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error(`读取后台布局状态失败：HTTP ${response.status}`);
        const body = await response.json() as { snapshot?: FreePortLayoutSnapshot | null; status?: { status?: LayoutStatus; message?: string } };
        const status = body.status?.status || "idle";
        const snapshot = body.snapshot?.key === inputKey ? body.snapshot : null;
        setCacheState({ identity, status: snapshot ? "ready" : status, snapshot, ...(body.status?.message ? { message: body.status.message } : {}) });
        if (status !== "ready" && status !== "failed") timer = setTimeout(() => void poll(), 1200);
        else if (status === "ready" && !snapshot) timer = setTimeout(() => void poll(), 1200);
      } catch (error) {
        if (controller.signal.aborted) return;
        setCacheState({ identity, status: "idle", snapshot: null, message: error instanceof Error ? error.message : String(error) });
        timer = setTimeout(() => void poll(), 1800);
      }
    };
    void poll();
    return () => {
      controller.abort();
      if (timer) clearTimeout(timer);
    };
  }, [identity, inputKey, projectKey, scope]);

  const current = cacheState.identity === identity ? cacheState : { identity, status: "idle" as const, snapshot: null };
  const loadingMessage = current.status === "running"
    ? "后端正在生成并保存算法 A 布局…"
    : current.status === "queued"
      ? "算法 A 布局已进入后端队列…"
      : "等待后端发现并生成算法 A 布局…";
  return <FreePortGraphCanvas
    graph={graph}
    layoutSnapshot={current.snapshot}
    layoutSeedCount={layoutSeedCount}
    layoutSnapshotLoading={!current.snapshot}
    layoutSnapshotStatusMessage={current.status === "failed" ? current.message || "算法 A 后台布局失败" : loadingMessage}
    layoutSnapshotFailed={current.status === "failed"}
    ariaLabel={ariaLabel}
    onSelect={onSelect}
  />;
}
