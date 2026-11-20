"use client";

import { useLayoutEffect, useState, useRef, useId, type CSSProperties } from "react";
import type { SuperworkDomain, SuperworkEnvironment } from "../../../../Backend/src/ProjectData/localWorkspaceContract";
import { sortByName } from "../nameOrder";
import {DISTRIBUTION_PALETTE} from "../domainColors";
import type { ChangeCounts } from "../documentComparison";
import { ChangeBadge } from "./ChangeBadge";
import { buildSourceTree, SourceTree } from "./SourceTree";


function polarPoint(cx: number, cy: number, radius: number, degrees: number) {
  const radians = (degrees - 90) * Math.PI / 180;
  return { x: cx + radius * Math.cos(radians), y: cy + radius * Math.sin(radians) };
}

function openArcPath(cx: number, cy: number, radius: number, center: number, span: number): string {
  const start = polarPoint(cx, cy, radius, center - span / 2);
  const end = polarPoint(cx, cy, radius, center + span / 2);
  return `M ${start.x} ${start.y} A ${radius} ${radius} 0 ${span > 180 ? 1 : 0} 1 ${end.x} ${end.y}`;
}

type FileStat = { path: string; lineCount: number };
type DistributionGroup = {
  id: string;
  title: string;
  stats: FileStat[];
  color?: string;
  envName?: string;
  domain?: string;
  interfaceCount?: number;
  changeCounts?: ChangeCounts;
};
type DistributionItem = DistributionGroup & {
  stats: FileStat[];
  color: string;
  lineCount: number;
  fileCount: number;
};
type DistributionArc = DistributionItem & {
  center: number;
  sectorSpan: number;
  span: number;
  lane: number;
};

function uniqueStats(stats: FileStat[]): FileStat[] {
  return [...new Map(stats.map((entry) => [entry.path, entry])).values()];
}

function combineSourceStats(stats: FileStat[]): FileStat[] {
  const combined = new Map<string, FileStat>();
  for (const entry of stats) {
    const current = combined.get(entry.path);
    if (!current) combined.set(entry.path, { ...entry });
    else combined.set(entry.path, { ...current, lineCount: current.lineCount + entry.lineCount });
  }
  return [...combined.values()];
}

function domainStats(domain: SuperworkDomain): FileStat[] {
  return uniqueStats(domain.sourceInventory || []);
}

export function environmentDistributionGroups(domains: SuperworkDomain[]): DistributionGroup[] {
  return sortByName(domains).map((domain) => ({
    id: domain.name,
    title: domain.name,
    stats: domainStats(domain),
  }));
}

export function projectDistributionGroups(environments: SuperworkEnvironment[]): DistributionGroup[] {
  return sortByName(environments).map((env) => ({
    id: env.name,
    title: env.name,
    stats: combineSourceStats(env.domains.flatMap(domainStats)),
  }));
}

export function computeItems(groups: DistributionGroup[]): DistributionItem[] {
  return groups.map((doc, index) => {
    const stats = combineSourceStats(doc.stats);
    return {
      ...doc,
      stats,
      color: doc.color || DISTRIBUTION_PALETTE[index % DISTRIBUTION_PALETTE.length],
      lineCount: stats.reduce((sum, entry) => sum + entry.lineCount, 0),
      fileCount: stats.length,
    };
  });
}

export function computeDistributionGeometry(items: DistributionItem[]): DistributionArc[] {
  const totalLines = items.reduce((sum, item) => sum + item.lineCount, 0);
  const totalFiles = items.reduce((sum, item) => sum + item.fileCount, 0);
  const occupiedLanes: Array<Set<number>> = [];
  return items.map((item, index) => {
    const sectorSpan = totalLines > 0 ? (item.lineCount / totalLines) * 360 : 360 / items.length;
    const startAngle = items.slice(0, index).reduce(
      (angle, previous) => angle + (totalLines > 0 ? (previous.lineCount / totalLines) * 360 : 360 / items.length),
      0
    );
    const center = startAngle + sectorSpan / 2;
    const span = totalFiles > 0 ? (item.fileCount / totalFiles) * 336 : 0;
    const slots = new Set<number>();
    for (let offset = -Math.ceil(span / 2) - 3; offset <= Math.ceil(span / 2) + 3; offset++) {
      slots.add(((Math.round(center + offset) % 360) + 360) % 360);
    }
    let lane = occupiedLanes.findIndex((occupied) => ![...slots].some((slot) => occupied.has(slot)));
    if (lane < 0) {
      lane = occupiedLanes.length;
      occupiedLanes.push(new Set());
    }
    slots.forEach((slot) => occupiedLanes[lane].add(slot));
    return { ...item, center, sectorSpan, span, lane };
  });
}

export function resolveTabNavigation(key: string, index: number, count: number): number | null {
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  if (key === "ArrowDown" || key === "ArrowRight") return (index + 1) % count;
  if (key === "ArrowUp" || key === "ArrowLeft") return (index + count - 1) % count;
  return null;
}

export function DesignDistribution({
  groups,
  activeId,
  onChange,
  label,
  showHeading = true,
  onSelectSourceFile,
  hoverSourceId: suppliedHoverSourceId,
}: {
  groups: DistributionGroup[];
  activeId: string;
  onChange: (id: string) => void;
  label: string;
  showHeading?: boolean;
  onSelectSourceFile?: (domainName: string, path: string) => void;
  hoverSourceId?: string;
}) {
  const legendRef = useRef<HTMLDivElement>(null);
  const generatedHoverSourceId = useId();
  const hoverSourceId = suppliedHoverSourceId ?? generatedHoverSourceId;
  const [rows, setRows] = useState<number[]>([]);
  const groupKey = groups.map((group) => `${group.id}:${group.title}`).join("\u0000");

  useLayoutEffect(() => {
    const legend = legendRef.current;
    if (!legend) return;
    const measure = () => {
      const available = legend.clientWidth;
      let row = 0;
      let used = 0;
      const elements = Array.from(legend.querySelectorAll<HTMLElement>(".distribution-navigation__item"));
      const next = groups.map((group) => {
        const width = elements.find((element) => element.dataset.tabId === group.id)?.getBoundingClientRect().width || 0;
        if (used && used + 4 + width > available + 0.5) {
          row++;
          used = 0;
        }
        used += (used ? 4 : 0) + width;
        return row;
      });
      setRows((current) =>
        current.length === next.length && current.every((value, i) => value === next[i]) ? current : next
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(legend);
    return () => observer.disconnect();
  }, [groupKey, groups]);

  const items = computeItems(groups);

  if (!items.length) return <p>暂无分布</p>;

  const activeRow = rows[items.findIndex((item) => item.id === activeId)];
  const rowCount = Math.max(0, ...rows) + 1;
  const rowOrder = Array.from({ length: rowCount }, (_, index) => index).filter((row) => row !== activeRow);
  if (activeRow !== undefined) rowOrder.push(activeRow);

  const activeItem = items.find((item) => item.id === activeId);
  const activeItemIndex = items.findIndex((item) => item.id === activeId);
  const hasSelection = Boolean(activeItem);
  const arcs = computeDistributionGeometry(items);
  const totalLines = items.reduce((sum, item) => sum + item.lineCount, 0);
  const totalFiles = items.reduce((sum, item) => sum + item.fileCount, 0);
  const arcLaneStep = arcs.length > 1 ? Math.min(10, 20 / (arcs.length - 1)) : 0;

  return (
    <section className="domain-design-distribution distribution-navigation" data-distribution-level={label} aria-label={label}>
      <div className="domain-design-distribution__head">
        {activeItem ? (
          <div className="distribution-navigation__selected-stats">
            <span className="distribution-navigation__selected-title" style={{ color: activeItem.color }}>
              {activeItem.title}
            </span>
            <span
              {...(label === "Domain" ? {
                tabIndex: 0,
                "aria-label": `查看 ${activeItem.title} 的源码文件`,
                "data-hover-content-id": `${hoverSourceId}-${activeItemIndex}`,
              } : {})}
            >{activeItem.lineCount} 行 · {activeItem.fileCount} 文件</span>
          </div>
        ) : <span />}
        {showHeading ? <h4>
          <span>{label}</span>
          <small>{totalLines} 行 · {totalFiles} 文件</small>
        </h4> : null}
      </div>
      <div className="domain-design-distribution__body">
        <div className="domain-design-distribution__chart" title="外弧：源码文件数量；内圆：源码行数">
          <svg className="domain-design-distribution__arcs" viewBox="0 0 160 160" aria-hidden="true" shapeRendering="geometricPrecision">
            {totalLines === 0 ? (
              <circle cx="80" cy="80" r="38" fill="#252a31" stroke="#343b46" />
            ) : (
              arcs
                .filter((item) => item.lineCount > 0)
                .map((item) => {
                  const active = item.id === activeId;
                  const offset = polarPoint(0, 0, active ? 5 : 3, item.center);
                  const start = polarPoint(80, 80, 38, item.center - item.sectorSpan / 2);
                  const end = polarPoint(80, 80, 38, item.center + item.sectorSpan / 2);
                  return (
                    <g
                      key={item.id}
                      data-distribution-sector={item.id}
                      data-selected={active}
                      className={`distribution-sector${active ? " is-active" : ""}`}
                      opacity={hasSelection && !active ? 0.35 : 1}
                      transform={`translate(${offset.x} ${offset.y})`}
                    >
                      {item.sectorSpan >= 359.999 ? (
                        <circle cx="80" cy="80" r="38" fill={item.color} />
                      ) : (
                        <path
                          d={`M 80 80 L ${start.x} ${start.y} A 38 38 0 ${item.sectorSpan > 180 ? 1 : 0} 1 ${end.x} ${end.y} Z`}
                          fill={item.color}
                          stroke="#15191e"
                          strokeWidth="0.8"
                          strokeLinejoin="round"
                        />
                      )}
                    </g>
                  );
                })
            )}
            {arcs
              .filter((item) => item.span > 0)
              .map((item) => (
                <path
                  key={item.id}
                  data-distribution-arc={item.id}
                  data-selected={item.id === activeId}
                  className={`distribution-sector${item.id === activeId ? " is-active" : ""}`}
                  opacity={hasSelection && item.id !== activeId ? 0.35 : 1}
                  d={openArcPath(80, 80, 54 + item.lane * arcLaneStep, item.center, item.span)}
                  fill="none"
                  stroke={item.color}
                  strokeWidth={item.id === activeId ? 9 : 8}
                  strokeLinecap="round"
                />
              ))}
          </svg>
        </div>
        <div
          ref={legendRef}
          className="domain-design-distribution__legend"
          role="tablist"
          aria-label={label}
          aria-orientation="horizontal"
        >
          {rowOrder.map((row) => (
            <div key={row} className="distribution-navigation__row">
              {items.map((item, index) =>
                (rows[index] || 0) !== row ? null : (
                  <div key={item.id} className="distribution-navigation__item" data-tab-id={item.id} data-tab-row={row}>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={item.id === activeId}
                      aria-label={[item.title,item.interfaceCount!==undefined?String(item.interfaceCount)+" 个 Interface":"",item.changeCounts?`新增 ${item.changeCounts.added}，移除 ${item.changeCounts.removed}，修改 ${item.changeCounts.modified}`:""].filter(Boolean).join("，")}
                      className={`domain-design-distribution__legend-item${item.id === activeId ? " is-active" : ""}`}
                      style={{ "--distribution-color": item.color } as CSSProperties}
                      data-env={item.envName}
                      data-domain={item.domain}
                      onClick={() => onChange(item.id)}
                      onKeyDown={(event) => {
                        const next = resolveTabNavigation(event.key, index, items.length);
                        if (next === null) return;
                        event.preventDefault();
                        onChange(items[next].id);
                        const buttons = event.currentTarget.closest('[role="tablist"]')?.querySelectorAll<HTMLButtonElement>('[role="tab"]');
                        Array.from(buttons || []).find(
                          (button) => button.parentElement?.dataset.tabId === items[next].id
                        )?.focus();
                      }}
                    >
                      <span className="domain-design-distribution__swatch" style={{ background: item.color }} />
                      <span className="domain-design-distribution__label">
                        {item.title}
                      </span>
                      {item.interfaceCount!==undefined?<span className="distribution-navigation__changes" style={{marginLeft:"auto"}} aria-hidden="true">Interface {item.interfaceCount}</span>:null}
                      <ChangeBadge changes={item.changeCounts} label={label === "Domain" ? "Domain 变更" : "Environment 变更"}/>
                    </button>
                  </div>
                )
              )}
            </div>
          ))}
        </div>
      </div>
      {label === "Domain" ? <div className="distribution-navigation__hover-sources" hidden aria-hidden="true">
        {items.map((item, index) => <div key={item.id} id={`${hoverSourceId}-${index}`} style={{ "--domain-accent": item.color } as CSSProperties}>
          <div className="distribution-navigation__hover-source-heading">
            <span className="distribution-navigation__hover-source-color" style={{ background: item.color }} aria-hidden="true" />
            <strong>{item.title}</strong>
            <span className="distribution-navigation__hover-source-label">源码文件</span>
          </div>
          <SourceTree node={buildSourceTree(item.stats.map(file => file.path), new Map(item.stats.map(file => [file.path, file.lineCount])))} maxLines={Math.max(0, ...item.stats.map(file => file.lineCount))} accentColor={item.color} onFileSelect={onSelectSourceFile ? path => onSelectSourceFile(item.id, path) : undefined} />
        </div>)}
      </div> : null}
    </section>
  );
}
