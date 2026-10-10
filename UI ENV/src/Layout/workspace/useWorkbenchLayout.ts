"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  clampControlSplit,
  clampMainSplit,
  clampStagesSplit,
  readPersistedLayout,
  splitOverviewStages,
  splitStagesControl,
  writePersistedLayout,
} from "./persistWorkspace";

export type LayoutDragEdge = "main" | "stages" | "control";

/**
 * 左文档 | 右上项目概览 / 右中 STAGES / 右下 CONTROL。
 * stagesSplit=概览高度；controlSplit=STAGES 高度；CONTROL 占剩余。
 * 上横线只改概览|STAGES；下横线只改 STAGES|CONTROL（到限即停，不挤第三格）。
 */
export function useWorkbenchLayout() {
  const [mainSplit, setMainSplitState] = useState(0.5);
  const [stagesSplit, setStagesSplitState] = useState(0.22);
  const [controlSplit, setControlSplitState] = useState(0.48);
  const [hydrated, setHydrated] = useState(false);
  const dragging = useRef<LayoutDragEdge | null>(null);
  const rightRatios = useRef({ overview: 0.22, stages: 0.48 });

  useEffect(() => {
    const persisted = readPersistedLayout();
    if (persisted) {
      const overview = clampStagesSplit(persisted.stagesSplit);
      const stages = clampControlSplit(persisted.controlSplit, overview);
      setMainSplitState(clampMainSplit(persisted.mainSplit));
      setStagesSplitState(overview);
      setControlSplitState(stages);
      rightRatios.current = { overview, stages };
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    rightRatios.current = { overview: stagesSplit, stages: controlSplit };
  }, [stagesSplit, controlSplit]);

  useEffect(() => {
    if (!hydrated) return;
    writePersistedLayout({ mainSplit, stagesSplit, controlSplit });
  }, [hydrated, mainSplit, stagesSplit, controlSplit]);

  const setMainSplit = useCallback((value: number | ((prev: number) => number)) => {
    setMainSplitState((prev) =>
      clampMainSplit(typeof value === "function" ? value(prev) : value),
    );
  }, []);

  /** 上横线：冻结 CONTROL，只在概览与 STAGES 之间分配。 */
  const dragOverviewStages = useCallback((y: number) => {
    const { overview, stages } = rightRatios.current;
    const next = splitOverviewStages(y, overview, stages);
    rightRatios.current = next;
    setStagesSplitState(next.overview);
    setControlSplitState(next.stages);
  }, []);

  /** 下横线：冻结概览，只在 STAGES 与 CONTROL 之间分配。 */
  const dragStagesControl = useCallback((y: number) => {
    const { overview } = rightRatios.current;
    const next = splitStagesControl(y, overview);
    rightRatios.current = next;
    setStagesSplitState(next.overview);
    setControlSplitState(next.stages);
  }, []);

  const beginDrag = useCallback((edge: LayoutDragEdge, event: ReactPointerEvent) => {
    event.preventDefault();
    dragging.current = edge;
    event.currentTarget.setPointerCapture(event.pointerId);
  }, []);

  const endDrag = useCallback((event: ReactPointerEvent) => {
    dragging.current = null;
    try { event.currentTarget.releasePointerCapture(event.pointerId); } catch { /* already released */ }
  }, []);

  return {
    mainSplit,
    stagesSplit,
    controlSplit,
    setMainSplit,
    dragOverviewStages,
    dragStagesControl,
    hydrated,
    beginDrag,
    endDrag,
    draggingRef: dragging,
  };
}
