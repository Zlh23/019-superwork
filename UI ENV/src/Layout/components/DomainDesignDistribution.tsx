"use client";

import { useEffect, useMemo, useState } from "react";
import type { EnvDomain } from "@/Layout/components/EnvironmentPanel";

export const INTERNAL_DOCUMENT_COLORS = ["#38bdf8", "#a78bfa", "#34d399", "#f59e0b", "#fb7185", "#22d3ee", "#c084fc", "#84cc16", "#f97316", "#60a5fa", "#e879f9", "#2dd4bf"];

function fileSuffix(path: string): string {
  const name = path.split("/").at(-1) || path;
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot).toLowerCase() : "无后缀";
}

function weightedConicGradient(items: Array<{ value: number; color: string }>): string {
  const total = items.reduce((sum, item) => sum + item.value, 0);
  if (total <= 0) return "#252a31";
  let cursor = 0;
  const stops: string[] = [];
  for (const item of items) {
    if (item.value <= 0) continue;
    const start = cursor / total * 100;
    cursor += item.value;
    stops.push(`${item.color} ${start}% ${cursor / total * 100}%`);
  }
  return `conic-gradient(${stops.join(", ")})`;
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

export function DomainDesignDistribution({ domain }: { domain: EnvDomain }) {
  const suffixes = useMemo(() => [...new Set(
    (domain.documents || []).flatMap((document) =>
      (document.resolvedImplementationFileStats || []).map((entry) => fileSuffix(entry.path)),
    ),
  )].sort((a, b) => a.localeCompare(b)), [domain.documents]);
  const suffixKey = suffixes.join("\u0000");
  const [selectedSuffixes, setSelectedSuffixes] = useState<string[]>(suffixes);
  useEffect(() => setSelectedSuffixes(suffixes), [domain.name, suffixKey]);
  const selected = new Set(selectedSuffixes);
  const items = (domain.documents || []).map((document, index) => {
    const stats = (document.resolvedImplementationFileStats || []).filter((entry) => selected.has(fileSuffix(entry.path)));
    return { id: document.id, title: document.title, color: INTERNAL_DOCUMENT_COLORS[index % INTERNAL_DOCUMENT_COLORS.length], lineCount: stats.reduce((sum, entry) => sum + entry.lineCount, 0), fileCount: stats.length };
  });
  if (!items.length) return null;
  const lineGradient = weightedConicGradient(items.map((item) => ({ value: item.lineCount, color: item.color })));
  const totalLines = items.reduce((sum, item) => sum + item.lineCount, 0);
  const totalFiles = items.reduce((sum, item) => sum + item.fileCount, 0);
  let angleCursor = 0;
  const occupiedLanes: Array<Set<number>> = [];
  const arcs = items.map((item) => {
    const sectorSpan = totalLines > 0 ? item.lineCount / totalLines * 360 : 360 / items.length;
    const center = angleCursor + sectorSpan / 2;
    angleCursor += sectorSpan;
    const span = totalFiles > 0 ? item.fileCount / totalFiles * 336 : 0;
    const slots = new Set<number>();
    for (let offset = -Math.ceil(span / 2) - 3; offset <= Math.ceil(span / 2) + 3; offset += 1) slots.add(((Math.round(center + offset) % 360) + 360) % 360);
    let lane = occupiedLanes.findIndex((occupied) => ![...slots].some((slot) => occupied.has(slot)));
    if (lane < 0) { lane = occupiedLanes.length; occupiedLanes.push(new Set()); }
    slots.forEach((slot) => occupiedLanes[lane].add(slot));
    return { ...item, center, span, lane };
  });
  const arcLaneStep = occupiedLanes.length > 1 ? Math.min(10, 20 / (occupiedLanes.length - 1)) : 0;
  const toggleSuffix = (suffix: string) => setSelectedSuffixes((current) =>
    current.includes(suffix) ? current.filter((item) => item !== suffix) : [...current, suffix],
  );
  return <section className="domain-design-distribution" aria-label="内部设计源码分布"><div className="domain-design-distribution__head"><h4>内部设计分布</h4><div className="domain-design-suffixes" role="group" aria-label="按源码后缀筛选">
    {suffixes.map((suffix) => {
      const checked = selected.has(suffix);
      return <button key={suffix} type="button" className={`domain-design-suffix${checked ? " is-selected" : ""}`} aria-pressed={checked} onClick={() => toggleSuffix(suffix)}>{suffix}</button>;
    })}
  </div></div><div className="domain-design-distribution__body">
    <div className="domain-design-distribution__chart" title="外弧：源码文件数量；内圆：源码行数"><svg className="domain-design-distribution__arcs" viewBox="0 0 160 160" aria-hidden="true">
      {arcs.filter((item) => item.span > 0).map((item) => <path key={item.id} d={openArcPath(80, 80, 54 + item.lane * arcLaneStep, item.center, item.span)} fill="none" stroke={item.color} strokeWidth="8" strokeLinecap="round" />)}
    </svg><div className="domain-design-distribution__inner" style={{ background: lineGradient }} /></div>
    <div className="domain-design-distribution__legend">{items.map((item) => <div className="domain-design-distribution__legend-item" key={item.id}>
      <span className="domain-design-distribution__swatch" style={{ background: item.color }} /><span className="domain-design-distribution__label" title={item.title}>{item.title}</span><span className="domain-design-distribution__metric">{item.lineCount} 行 · {item.fileCount} 文件</span>
    </div>)}</div>
  </div></section>;
}
