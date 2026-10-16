"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  CONTROL_SPLIT_DEFAULT,
  clampControlSplit,
  DOCUMENT_SPLIT_DEFAULT,
  clampDocumentSplit,
  MAIN_SPLIT_DEFAULT,
  clampMainSplit,
  readPersistedLayout,
  writePersistedLayout,
} from "../layoutSettings";

export type LayoutDragEdge = "main" | "documents" | "control";

type LayoutSnapshot = {
  mainSplit: number;
  documentSplit: number;
  controlSplit: number;
  hydrated: boolean;
};

type LayoutStore = {
  getSnapshot: () => LayoutSnapshot;
  getServerSnapshot: () => LayoutSnapshot;
  subscribe: (listener: () => void) => () => void;
  restore: () => void;
  setMainSplit: (value: number | ((previous: number) => number)) => void;
  setDocumentSplit: (value: number | ((previous: number) => number)) => void;
  setControlSplit: (value: number | ((previous: number) => number)) => void;
};

const DEFAULT_LAYOUT_SNAPSHOT: LayoutSnapshot = {
  mainSplit: MAIN_SPLIT_DEFAULT,
  documentSplit: DOCUMENT_SPLIT_DEFAULT,
  controlSplit: CONTROL_SPLIT_DEFAULT,
  hydrated: false,
};

function createLayoutStore(): LayoutStore {
  let snapshot = DEFAULT_LAYOUT_SNAPSHOT;
  const listeners = new Set<() => void>();
  const publish = (next: LayoutSnapshot) => {
    if (
      next.mainSplit === snapshot.mainSplit &&
      next.documentSplit === snapshot.documentSplit &&
      next.controlSplit === snapshot.controlSplit &&
      next.hydrated === snapshot.hydrated
    ) return;
    snapshot = next;
    listeners.forEach((listener) => listener());
  };
  const update = (key: "mainSplit" | "documentSplit" | "controlSplit", value: number | ((previous: number) => number)) => {
    const previous = snapshot[key];
    const requested = typeof value === "function" ? value(previous) : value;
    publish({
      ...snapshot,
      [key]: key === "mainSplit"
        ? clampMainSplit(requested)
        : key === "documentSplit"
          ? clampDocumentSplit(requested)
          : clampControlSplit(requested),
    });
  };

  return {
    getSnapshot: () => snapshot,
    getServerSnapshot: () => DEFAULT_LAYOUT_SNAPSHOT,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    restore() {
      const persisted = readPersistedLayout();
      publish({
        mainSplit: persisted ? clampMainSplit(persisted.mainSplit) : MAIN_SPLIT_DEFAULT,
        documentSplit: persisted ? clampDocumentSplit(persisted.documentSplit) : DOCUMENT_SPLIT_DEFAULT,
        controlSplit: persisted ? clampControlSplit(persisted.controlSplit) : CONTROL_SPLIT_DEFAULT,
        hydrated: true,
      });
    },
    setMainSplit(value) { update("mainSplit", value); },
    setDocumentSplit(value) { update("documentSplit", value); },
    setControlSplit(value) { update("controlSplit", value); },
  };
}

/** Owns only divider geometry and restoration for the shared chrome. */
export function useWorkbenchLayout() {
  const [store] = useState(createLayoutStore);
  const { mainSplit, documentSplit, controlSplit, hydrated } = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getServerSnapshot,
  );
  const dragging = useRef<LayoutDragEdge | null>(null);

  useEffect(() => {
    store.restore();
  }, [store]);

  useEffect(() => {
    if (!hydrated) return;
    writePersistedLayout({ mainSplit, documentSplit, controlSplit });
  }, [hydrated, mainSplit, documentSplit, controlSplit]);

  const setMainSplit = useCallback((value: number | ((previous: number) => number)) => {
    store.setMainSplit(value);
  }, [store]);

  const setDocumentSplit = useCallback((value: number | ((previous: number) => number)) => {
    store.setDocumentSplit(value);
  }, [store]);

  const setControlSplit = useCallback((value: number | ((previous: number) => number)) => {
    store.setControlSplit(value);
  }, [store]);

  const beginDrag = useCallback((edge: LayoutDragEdge, event: ReactPointerEvent) => {
    event.preventDefault();
    dragging.current = edge;
    event.currentTarget.setPointerCapture(event.pointerId);
  }, []);

  const endDrag = useCallback((event: ReactPointerEvent) => {
    if (dragging.current === null) return;
    dragging.current = null;
    try { event.currentTarget.releasePointerCapture(event.pointerId); } catch { /* already released */ }
  }, []);

  return {
    mainSplit,
    documentSplit,
    controlSplit,
    hydrated,
    setMainSplit,
    setDocumentSplit,
    setControlSplit,
    beginDrag,
    endDrag,
    draggingRef: dragging,
  };
}
