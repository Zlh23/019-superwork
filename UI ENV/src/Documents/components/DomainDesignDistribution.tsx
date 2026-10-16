"use client";

import { useLayoutEffect, useMemo, useState, useRef, type CSSProperties } from "react";
import type { SourceChangeDTO } from "@/shared/bridge/appBridge";
import type { EnvDomain } from "@/shared/bridge/appBridge";

export const ASPECT_COLORS = ["#38bdf8", "#a78bfa", "#34d399", "#f59e0b", "#fb7185", "#22d3ee", "#c084fc", "#84cc16", "#f97316", "#60a5fa", "#e879f9", "#2dd4bf"];

export function fileSuffix(path: string): string {
  const name = path.split("/").at(-1) || path;
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot).toLowerCase() : "无后缀";
}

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
  pendingPaths?: string[];
  unresolvedPatterns?: boolean;
  changes?: SourceChangeDTO[];
  color?: string;
  envName?: string;
  domain?: string;
  internalFile?: string;
};
type DistributionItem = DistributionGroup & {
  stats: FileStat[];
  color: string;
  lineCount: number;
  fileCount: number;
  pendingCount: number;
  pendingPaths: string[];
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

function documentPending(doc: NonNullable<EnvDomain["documents"]>[number]): string[] {
  const paths = doc.sourceClaims?.filter((claim) => claim.status === "pending").map((claim) => claim.path);
  return paths || (doc.implementationFiles || []).filter((path) => !path.includes("*") && !(doc.resolvedImplementationFiles || []).includes(path));
}

function domainPending(domain: EnvDomain): string[] {
  return [...new Set((domain.documents || []).flatMap(documentPending))];
}

function domainChanges(domain: EnvDomain): SourceChangeDTO[] {
  return (domain.documents || []).flatMap((doc) => doc.sourceChanges || []);
}

function domainUnresolved(domain: EnvDomain): boolean {
  return (domain.documents || []).some((doc) => doc.sourceClaims?.some((claim) => claim.kind === "pattern" && claim.status === "pending"));
}

function domainStats(domain: EnvDomain): FileStat[] {
  return uniqueStats([...(domain.documents || []).flatMap((doc) => doc.resolvedImplementationFileStats || [])]);
}

export function aspectDistributionGroups(domain: EnvDomain): DistributionGroup[] {
  return [...(domain.documents || []).map((doc) => ({
    id: doc.id,
    title: doc.title,
    stats: uniqueStats(doc.resolvedImplementationFileStats || []),
    pendingPaths: documentPending(doc),
    unresolvedPatterns: doc.sourceClaims?.some((claim) => claim.kind === "pattern" && claim.status === "pending"),
    changes: doc.sourceChanges || [],
  }))];
}

export function environmentDistributionGroups(domains: EnvDomain[]): DistributionGroup[] {
  return domains.map((domain) => ({
    id: domain.name,
    title: domain.name,
    stats: domainStats(domain),
    pendingPaths: domainPending(domain),
    unresolvedPatterns: domainUnresolved(domain),
    changes: domainChanges(domain),
  }));
}

export function projectDistributionGroups(environments: Array<{ name: string; parts: { domains: EnvDomain[] } }>): DistributionGroup[] {
  return environments.map((env) => ({
    id: env.name,
    title: env.name,
    stats: uniqueStats(env.parts.domains.flatMap(domainStats)),
    pendingPaths: [...new Set(env.parts.domains.flatMap(domainPending))],
    unresolvedPatterns: env.parts.domains.some(domainUnresolved),
    changes: env.parts.domains.flatMap(domainChanges),
  }));
}

export function computeItems(groups: DistributionGroup[], selectedSuffixes: Set<string>): DistributionItem[] {
  return groups.map((doc, index) => {
    const pendingPaths = [...new Set(doc.pendingPaths || [])].filter((path) => selectedSuffixes.has(fileSuffix(path)));
    const stats = uniqueStats(doc.stats).filter((entry) => selectedSuffixes.has(fileSuffix(entry.path)));
    return {
      ...doc,
      stats,
      color: doc.color || ASPECT_COLORS[index % ASPECT_COLORS.length],
      lineCount: stats.reduce((sum, entry) => sum + entry.lineCount, 0),
      fileCount: stats.length,
      pendingCount: pendingPaths.length,
      pendingPaths,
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
}: {
  groups: DistributionGroup[];
  activeId: string;
  onChange: (id: string) => void;
  label: string;
}) {
  const legendRef = useRef<HTMLDivElement>(null);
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

  const suffixes = useMemo(
    () =>
      [...new Set(
        groups.flatMap((group) => [
          ...group.stats.map((entry) => fileSuffix(entry.path)),
          ...(group.pendingPaths || []).map(fileSuffix),
        ])
      )].sort(),
    [groups]
  );
  const suffixKey = suffixes.join("\u0000");
  const [selection, setSelection] = useState({ key: suffixKey, values: suffixes });
  if (selection.key !== suffixKey) setSelection({ key: suffixKey, values: suffixes });
  const selected = new Set(selection.key === suffixKey ? selection.values : suffixes);
  const items = computeItems(groups, selected);

  if (!items.length) return <p>暂无分布</p>;

  const activeRow = rows[items.findIndex((item) => item.id === activeId)];
  const rowCount = Math.max(0, ...rows) + 1;
  const rowOrder = Array.from({ length: rowCount }, (_, index) => index).filter((row) => row !== activeRow);
  if (activeRow !== undefined) rowOrder.push(activeRow);

  const activeItem = items.find((item) => item.id === activeId);
  const hasSelection = Boolean(activeItem);
  const arcs = computeDistributionGeometry(items);
  const totalLines = items.reduce((sum, item) => sum + item.lineCount, 0);
  const totalFiles = items.reduce((sum, item) => sum + item.fileCount, 0);
  const totalPending = items.reduce((sum, item) => sum + item.pendingCount, 0);
  const arcLaneStep = arcs.length > 1 ? Math.min(10, 20 / (arcs.length - 1)) : 0;

  const toggleSuffix = (suffix: string) =>
    setSelection((current) => {
      const values = current.key === suffixKey ? current.values : suffixes;
      return {
        key: suffixKey,
        values: values.includes(suffix) ? values.filter((item) => item !== suffix) : [...values, suffix],
      };
    });

  return (
    <section className="domain-design-distribution distribution-navigation" data-distribution-level={label} aria-label={label}>
      <div className="domain-design-distribution__head">
        <h4>
          {label}{" "}
          <small>
            {totalFiles} 文件 · {totalLines} 行
            {totalPending > 0 ? ` · ${totalPending} pending` : ""}
          </small>
          {activeItem ? (
            <span className="distribution-navigation__selected-stats">
              <span className="distribution-navigation__selected-title" style={{ color: activeItem.color }}>
                {activeItem.title}
              </span> {activeItem.lineCount} 行 ·{" "}
              {activeItem.fileCount} 文件
            </span>
          ) : null}
        </h4>
        <div className="domain-design-suffixes" role="group" aria-label="按源码后缀筛选">
          {suffixes.map((suffix) => {
            const checked = selected.has(suffix);
            return (
              <button
                key={suffix}
                type="button"
                className={`domain-design-suffix${checked ? " is-selected" : ""}`}
                aria-pressed={checked}
                onClick={() => toggleSuffix(suffix)}
              >
                {suffix}
              </button>
            );
          })}
        </div>
        {activeItem && activeItem.fileCount + activeItem.pendingCount > 0 ? (
          <div className="source-implementation-summary">
            <span>
              {activeItem.fileCount} 已存在
              {activeItem.pendingCount
                ? ` · ${activeItem.pendingCount} pending${activeItem.unresolvedPatterns ? "（包含待展开模式）" : ""}`
                : ""}
            </span>
            <span
              className="source-implementation-progress"
              role="img"
              aria-label={`源码实施进度：${activeItem.fileCount} 已存在，${activeItem.pendingCount} pending`}
            >
              {activeItem.fileCount > 0 ? (
                <span className="source-implementation-progress__existing" style={{ flex: activeItem.fileCount }} />
              ) : null}
              {activeItem.pendingCount > 0 ? (
                <span className="source-implementation-progress__pending" style={{ flex: activeItem.pendingCount }} />
              ) : null}
            </span>
          </div>
        ) : null}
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
                      aria-label={item.title}
                      data-entity-type={label === "Aspect" ? "Aspect" : undefined}
                      className={`domain-design-distribution__legend-item${item.id === activeId ? " is-active" : ""}`}
                      style={{ "--distribution-color": item.color } as CSSProperties}
                      data-env={item.envName}
                      data-domain={item.domain}
                      data-internal-file={item.internalFile}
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
                      <span className="domain-design-distribution__label" title={item.title}>
                        {item.title}
                      </span>
                      {item.pendingCount > 0 ? (
                        <span className="distribution-pending-badge">pending · {item.pendingCount}</span>
                      ) : null}
                      {(item.changes || []).some((change) => change.status !== "completed" && change.status !== "cancelled") ? (
                        <span className="distribution-plan-badge" title="包含待执行的源码变更">
                          计划
                        </span>
                      ) : null}
                    </button>
                  </div>
                )
              )}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
