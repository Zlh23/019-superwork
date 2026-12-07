"use client";

import { useEffect, useMemo, useState } from "react";
import { FreePortGraphCanvas, freePortLayoutSnapshotKey, type FreePortGraph, type FreePortLayoutSnapshot, type FreePortGraphSelection } from "@021/frontend-engine-ui";
import { freePortLayoutCacheKey } from "@/ProjectData/freePortLayoutIdentity";
import styles from "./PersistentFreePortGraphCanvas.module.css";

type LayoutStatus = "loading" | "idle" | "queued" | "running" | "ready" | "stopped" | "failed";
type LayoutProgress = { stage?: string; generation?: number; generations?: number; evaluated?: number; checked?: number; elapsedMs?: number; bestScore?: number };
type CacheState = { identity: string; status: LayoutStatus; snapshot: FreePortLayoutSnapshot | null; message?: string; progress?: LayoutProgress; elapsedMs?: number };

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
  const snapshotKey = useMemo(() => freePortLayoutSnapshotKey(graph), [graph]);
  const cacheKey = useMemo(() => freePortLayoutCacheKey(graph), [graph]);
  const identity = `${projectKey}\u0000${scope}\u0000${cacheKey}`;
  const [cacheState, setCacheState] = useState<CacheState>({ identity: "", status: "loading", snapshot: null });

  useEffect(() => {
    const controller = new AbortController();
    setCacheState({ identity, status: "loading", snapshot: null });
    const query = new URLSearchParams({ name: projectKey, scope, cacheKey, snapshotKey });
    let timer: ReturnType<typeof setTimeout> | undefined;
    const poll = async () => {
      try {
        const response = await fetch(`/api/project/layout-cache?${query}`, { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error(`读取后端布局状态失败：HTTP ${response.status}`);
        const body = await response.json() as { snapshot?: FreePortLayoutSnapshot | null; status?: { status?: LayoutStatus; message?: string; progress?: LayoutProgress; elapsedMs?: number } };
        const snapshot = body.snapshot?.key === snapshotKey ? body.snapshot : null;
        const reportedStatus = body.status?.status;
        const status: LayoutStatus = reportedStatus === "queued" || reportedStatus === "running" || reportedStatus === "ready" || reportedStatus === "stopped" || reportedStatus === "failed" || reportedStatus === "idle" ? reportedStatus : "idle";
        setCacheState({ identity, status, snapshot, message: body.status?.message, progress: body.status?.progress, elapsedMs: body.status?.elapsedMs });
        if (status === "queued" || status === "running" || status === "idle" || status === "failed") timer = setTimeout(poll, status === "failed" ? 10000 : status === "idle" ? 2500 : 1800);
      } catch (error) {
        if (controller.signal.aborted) return;
        setCacheState({ identity, status: "idle", snapshot: null, message: error instanceof Error ? error.message : String(error) });
        timer = setTimeout(poll, 3000);
      }
    };
    void poll();
    return () => { controller.abort(); if (timer) clearTimeout(timer); };
  }, [identity, cacheKey, snapshotKey, projectKey, scope]);

  const current = cacheState.identity === identity ? cacheState : { identity, status: "loading" as const, snapshot: null };
  const waitingForBackend = !current.snapshot;
  const elapsedSeconds = Math.max(0, Math.floor((current.progress?.elapsedMs ?? current.elapsedMs ?? 0) / 1000));
  const statusMessage = current.status === "queued" ? "布局已进入 Backend 队列…"
    : current.status === "running" ? `Backend 正在优化 · ${current.progress?.stage || "准备搜索"} · 候选 ${current.progress?.evaluated ?? 0} · 精确复核 ${current.progress?.checked ?? 0} · ${elapsedSeconds}s`
      : current.message || "等待 Backend 自动生成并保存布局…";
  const snapshotStatus = current.status === "running" ? statusMessage
    : current.status === "queued" ? "已显示有效布局 · 排队等待后续优化"
      : current.status === "stopped" ? current.message || "已显示当前最好布局 · 优化达到时间上限"
        : current.status === "failed" ? `已保留有效布局 · 后续优化失败：${current.message || "未知错误"}` : null;
  return <div className={styles.root}>
    <FreePortGraphCanvas
      graph={graph}
      layoutSnapshot={current.snapshot}
      layoutSnapshotLoading={waitingForBackend}
      layoutSnapshotFailed={current.status === "failed"}
      layoutSnapshotStatusMessage={statusMessage}
      ariaLabel={ariaLabel}
      onSelect={onSelect}
    />
    {current.snapshot && snapshotStatus ? <output className={styles.progress} data-state={current.status}>{snapshotStatus}</output> : null}
  </div>;
}
