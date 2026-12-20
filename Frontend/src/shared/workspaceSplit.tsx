"use client";

import { cloneElement, createContext, isValidElement, useCallback, useContext, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { ResizeDivider } from "./ResizeDivider";

export type SplitDefinition = {
  id: string;
  axis: "horizontal" | "vertical";
  sizes: number[];
  minSizes: number[];
  cascade: boolean;
  labels: string[];
  children: Array<{ region: string; layout?: SplitDefinition } | SplitDefinition>;
};

type SplitMap = Record<string, number[]>;
type PersistedLayoutState = { splits: Record<string, number[]> };
type LayoutContextValue = { splits: SplitMap; resize: (id: string, index: number, targetRatio: number, extent: number) => void; definitions: SplitDefinition };
const LayoutContext = createContext<LayoutContextValue | null>(null);
const DIVIDER_SIZE_PX = 8;

function findInTree(id: string, node: SplitDefinition): SplitDefinition | undefined {
  if (node.id === id) return node;
  for (const child of node.children) {
    if ("id" in child) {
      const found = findInTree(id, child);
      if (found) return found;
    } else if (child.layout) {
      const found = findInTree(id, child.layout);
      if (found) return found;
    }
  }
  return undefined;
}

function defaultSplits(node: SplitDefinition): SplitMap {
  const result: SplitMap = { [node.id]: [...node.sizes] };
  node.children.forEach(child => {
    if ("id" in child) Object.assign(result, defaultSplits(child));
    else if (child.layout) Object.assign(result, defaultSplits(child.layout));
  });
  return result;
}

function applyResize(definition: SplitDefinition, current: number[], dividerIndex: number, targetRatio: number, extent: number): number[] {
  const available = Math.max(0, extent - (current.length - 1) * DIVIDER_SIZE_PX);
  if (!available) return current;
  const minTotal = definition.minSizes.reduce((sum, size) => sum + size, 0);
  const minScale = minTotal > available ? available / minTotal : 1;
  const minima = definition.minSizes.map(size => size * minScale);
  const panes = current.map(size => size * available);
  const currentBoundary = panes.slice(0, dividerIndex + 1).reduce((sum, size) => sum + size, 0);
  const leftMin = minima.slice(0, dividerIndex + 1).reduce((sum, size) => sum + size, 0);
  const rightMin = minima.slice(dividerIndex + 1).reduce((sum, size) => sum + size, 0);
  const target = Math.max(leftMin, Math.min(available - rightMin, targetRatio * available));
  const delta = target - currentBoundary;
  if (Math.abs(delta) < 0.25) return current;
  const receiver = delta > 0 ? dividerIndex : dividerIndex + 1;
  const donors = delta > 0
    ? Array.from({ length: panes.length - dividerIndex - 1 }, (_, offset) => dividerIndex + 1 + offset)
    : Array.from({ length: dividerIndex + 1 }, (_, offset) => dividerIndex - offset);
  let remaining = Math.abs(delta);
  for (const donor of definition.cascade ? donors : donors.slice(0, 1)) {
    const transfer = Math.min(remaining, Math.max(0, panes[donor] - minima[donor]));
    panes[donor] -= transfer;
    panes[receiver] += transfer;
    remaining -= transfer;
    if (remaining < 0.25) break;
  }
  const total = panes.reduce((sum, size) => sum + size, 0);
  return total > 0 ? panes.map(size => size / total) : current;
}

export function WorkspaceSplitProvider({ children, definitions, readPersistedLayout, writePersistedLayout }: {
  children: ReactNode;
  definitions: SplitDefinition;
  readPersistedLayout: () => PersistedLayoutState | null;
  writePersistedLayout: (state: PersistedLayoutState) => void;
}) {
  const [splits, setSplits] = useState<SplitMap>(() => defaultSplits(definitions));
  const splitsRef = useRef(splits);
  const definitionsRef = useRef(definitions);
  useEffect(() => {
    definitionsRef.current = definitions;
  }, [definitions]);
  const resize = useCallback((id: string, index: number, targetRatio: number, extent: number) => {
    const definition = findInTree(id, definitionsRef.current);
    if (!definition) return;
    const saved = splitsRef.current[id];
    const previous = saved?.length === definition.children.length ? saved : definition.sizes;
    const next = applyResize(definition, previous, index, targetRatio, extent);
    if (next === previous) return;
    const updated = { ...splitsRef.current, [id]: next };
    splitsRef.current = updated;
    setSplits(updated);
    writePersistedLayout({ splits: updated });
  }, [writePersistedLayout]);
  useEffect(() => {
    const saved = readPersistedLayout();
    if (saved) {
      setSplits(current => {
        const restored = { ...current, ...saved.splits };
        splitsRef.current = restored;
        return restored;
      });
    }
  }, [readPersistedLayout]);
  const value = useMemo(() => ({ splits, resize, definitions }), [splits, resize, definitions]);
  return <LayoutContext.Provider value={value}>{children}</LayoutContext.Provider>;
}

export type WorkspaceSplitProps = {
  id: string;
  className?: string;
  children: ReactNode;
  headerRow?: ReactNode[];
  headerRowMode?: "row" | "overlay";
  containerRef?: RefObject<HTMLDivElement | null>;
  style?: CSSProperties;
  overlay?: ReactNode;
};

export function WorkspaceSplit({ id, className = "", children, headerRow, headerRowMode = "row", containerRef, style, overlay }: WorkspaceSplitProps) {
  const layout = useContext(LayoutContext);
  if (!layout) throw new Error("WorkspaceSplit must be used inside WorkspaceLayoutProvider");
  const definition = findInTree(id, layout.definitions);
  if (!definition) throw new Error(`Unknown workspace split: ${id}`);
  const localRef = useRef<HTMLDivElement>(null);
  const pointerOffsets = useRef(new Map<number, number>());
  const panes = Array.isArray(children) ? children : [children];
  if (panes.length !== definition.children.length) throw new Error(`Split '${id}' expects ${definition.children.length} regions, received ${panes.length}`);
  if (headerRow && headerRow.length !== panes.length) throw new Error(`Split '${id}' expects ${panes.length} header cells, received ${headerRow.length}`);
  const savedSizes = layout.splits[id];
  const sizes = savedSizes?.length === panes.length ? savedSizes : definition.sizes;
  const track = sizes.map(size => `minmax(0,${size}fr)`);
  const tracks = track.flatMap((value, index) => index === track.length - 1 ? [value] : [value, `${DIVIDER_SIZE_PX}px`]).join(" ");
  const isHorizontal = definition.axis === "horizontal";
  if (headerRow && !isHorizontal) throw new Error(`Split '${id}' can only have a shared header row when its axis is horizontal`);
  if (headerRowMode === "overlay" && headerRow && !isHorizontal) throw new Error(`Split '${id}' can only overlay headers across a horizontal split`);
  const gridStyle = { ...style, [isHorizontal ? "gridTemplateColumns" : "gridTemplateRows"]: tracks, ...(headerRow && headerRowMode === "row" ? { gridTemplateRows: "auto minmax(0,1fr)" } : {}) } as CSSProperties;
  const extent = () => {
    const rect = (containerRef?.current || localRef.current)?.getBoundingClientRect();
    return isHorizontal ? rect?.width || 0 : rect?.height || 0;
  };
  return <div ref={containerRef || localRef} className={`workspace-split${className ? ` ${className}` : ""}`} style={gridStyle}>
    {headerRow ? <div className={`workspace-split__header-row${headerRowMode === "overlay" ? " workspace-split__header-row--overlay" : ""}`} style={{ gridColumn: "1 / -1", ...(headerRowMode === "overlay" ? { gridTemplateColumns: tracks } : { gridRow: 1, gridTemplateColumns: tracks }) }}>
      {headerRow.map((header, index) => <div className="workspace-split__header-cell" key={`${id}-header-${index}`} style={{ gridColumn: index * 2 + 1, gridRow: 1 }}>{header}</div>)}
    </div> : null}
    {panes.flatMap((pane, index) => {
      if (index === panes.length - 1) return [pane];
      const ratio = sizes.slice(0, index + 1).reduce((sum, value) => sum + value, 0);
      const label = definition.labels[index] && definition.labels[index + 1] ? `调整${definition.labels[index]}与${definition.labels[index + 1]}区域` : `调整${id}区域`;
      return [pane, <ResizeDivider key={`${id}-divider-${index}`} orientation={isHorizontal ? "vertical" : "horizontal"} label={label} min={0} max={1} value={ratio} onValueChange={value => layout.resize(id, index, value, extent())} onPointerDown={event => {
        const rect = (containerRef?.current || localRef.current)?.getBoundingClientRect();
        if (!rect) return;
        const start = isHorizontal ? rect.left : rect.top;
        const coordinate = isHorizontal ? event.clientX : event.clientY;
        const available = extent() - (panes.length - 1) * DIVIDER_SIZE_PX;
        const boundary = ratio * available + index * DIVIDER_SIZE_PX + DIVIDER_SIZE_PX / 2;
        pointerOffsets.current.set(event.pointerId, coordinate - (start + boundary));
      }} onPointerMove={event => {
        if (!pointerOffsets.current.has(event.pointerId)) return;
        const rect = (containerRef?.current || localRef.current)?.getBoundingClientRect();
        if (!rect) return;
        const start = isHorizontal ? rect.left : rect.top;
        const coordinate = isHorizontal ? event.clientX : event.clientY;
        const available = extent() - (panes.length - 1) * DIVIDER_SIZE_PX;
        if (available <= 0) return;
        const target = (coordinate - (pointerOffsets.current.get(event.pointerId) || 0) - start - (index + 0.5) * DIVIDER_SIZE_PX) / available;
        layout.resize(id, index, target, extent());
      }} onPointerUp={event => pointerOffsets.current.delete(event.pointerId)} onPointerCancel={event => pointerOffsets.current.delete(event.pointerId)} />];
    })}
    {overlay}
  </div>;
}

export function WorkspaceLayoutTree({ definition, renderRegion, splitProps = {} }: {
  definition: SplitDefinition;
  renderRegion: (region: string, nestedLayout: SplitDefinition | null) => ReactNode;
  splitProps?: Record<string, Omit<WorkspaceSplitProps, "id" | "children">>;
}) {
  const render = (node: SplitDefinition): ReactNode => <WorkspaceSplit key={node.id} id={node.id} {...splitProps[node.id]}>
    {node.children.map(child => "id" in child
      ? render(child)
      : (() => {
        const pane = renderRegion(child.region, child.layout ?? null);
        return isValidElement(pane) ? cloneElement(pane, { key: child.region }) : pane;
      })())}
  </WorkspaceSplit>;
  return render(definition);
}
