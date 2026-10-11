"use client";

import { useEffect, useLayoutEffect, useMemo, useState, useRef, type CSSProperties } from "react";
import type { EnvDomain } from "@/Documents/components/EnvironmentPanel";

export const INTERNAL_DOCUMENT_COLORS = ["#38bdf8", "#a78bfa", "#34d399", "#f59e0b", "#fb7185", "#22d3ee", "#c084fc", "#84cc16", "#f97316", "#60a5fa", "#e879f9", "#2dd4bf"];

function fileSuffix(path: string): string {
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

type FileStat = {path: string; lineCount: number};
type DistributionGroup = {id: string; title: string; stats: FileStat[]; color?:string; status?:"pending"|"pass"|"fail"; envName?:string; domain?:string; internalFile?:string};
function uniqueStats(stats: FileStat[]) { return [...new Map(stats.map(entry => [entry.path, entry])).values()]; }
function domainStats(domain: EnvDomain) { return uniqueStats([...(domain.documents || []).flatMap(doc => doc.resolvedImplementationFileStats || [])]); }
export function domainDistributionGroups(domain: EnvDomain): DistributionGroup[] {
  return [...(domain.documents || []).map(doc => ({id:doc.id, title:doc.title, stats:doc.resolvedImplementationFileStats || []}))];
}
export function environmentDistributionGroups(domains: EnvDomain[]): DistributionGroup[] { return domains.map(domain => ({id:domain.name, title:domain.name, stats:domainStats(domain)})); }
export function projectDistributionGroups(environments: Array<{name:string;parts:{domains:EnvDomain[]}}>): DistributionGroup[] { return environments.map(env => ({id:env.name, title:env.name, stats:uniqueStats(env.parts.domains.flatMap(domainStats))})); }
export function DesignDistribution({groups,activeId,onChange,label}: {groups:DistributionGroup[];activeId:string;onChange:(id:string)=>void;label:string}) {
  const legendRef=useRef<HTMLDivElement>(null);
  const [rows, setRows] = useState<number[]>([]);
  const groupKey = groups.map(group => `${group.id}:${group.title}:${group.status || ""}`).join("\u0000");
  useLayoutEffect(() => {
    const legend = legendRef.current;
    if (!legend) return;
    const measure = () => {
      const available = legend.clientWidth;
      let row = 0, used = 0;
      const elements = Array.from(legend.querySelectorAll<HTMLElement>(".distribution-navigation__item"));
      const next = groups.map(group => {
        const width = elements.find(element => element.dataset.tabId === group.id)?.getBoundingClientRect().width || 0;
        if (used && used + 4 + width > available + 0.5) { row++; used = 0; }
        used += (used ? 4 : 0) + width;
        return row;
      });
      setRows(current => current.length === next.length && current.every((value, index) => value === next[index]) ? current : next);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(legend);
    return () => observer.disconnect();
  }, [groupKey]);
  const suffixes = useMemo(() => [...new Set(groups.flatMap(group => group.stats.map(entry => fileSuffix(entry.path))))].sort(), [groups]);
  const suffixKey = suffixes.join("\u0000");
  const [selectedSuffixes, setSelectedSuffixes] = useState<string[]>(suffixes);
  useEffect(() => setSelectedSuffixes(suffixes), [suffixKey]);
  const selected = new Set(selectedSuffixes);
  const items = groups.map((document, index) => {
    const stats = uniqueStats(document.stats).filter((entry) => selected.has(fileSuffix(entry.path)));
    return { ...document, stats, color: document.color || INTERNAL_DOCUMENT_COLORS[index % INTERNAL_DOCUMENT_COLORS.length], lineCount: stats.reduce((sum, entry) => sum + entry.lineCount, 0), fileCount: stats.length };
  });
  if (!items.length) return <p>暂无分布</p>;
  const activeRow = rows[items.findIndex(item => item.id === activeId)];
  const rowCount = Math.max(0, ...rows) + 1;
  const rowOrder = Array.from({length:rowCount}, (_, index) => index).filter(row => row !== activeRow);
  if (activeRow !== undefined) rowOrder.push(activeRow);
  const activeItem=items.find(item=>item.id===activeId);
  const hasSelection=Boolean(activeItem);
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
    return { ...item, center, sectorSpan, span, lane };
  });
  const arcLaneStep = occupiedLanes.length > 1 ? Math.min(10, 20 / (occupiedLanes.length - 1)) : 0;
  const toggleSuffix = (suffix: string) => setSelectedSuffixes((current) =>
    current.includes(suffix) ? current.filter((item) => item !== suffix) : [...current, suffix],
  );
  return <section className="domain-design-distribution distribution-navigation" data-distribution-level={label} aria-label={label}><div className="domain-design-distribution__head"><h4>{label} <small>{totalFiles} 文件 · {totalLines} 行</small>{activeItem ? <span className="distribution-navigation__selected-stats"><span style={{color:activeItem.color}}>{activeItem.title}</span> {activeItem.lineCount} 行 · {activeItem.fileCount} 文件</span> : null}</h4><div className="domain-design-suffixes" role="group" aria-label="按源码后缀筛选">
    {suffixes.map((suffix) => {
      const checked = selected.has(suffix);
      return <button key={suffix} type="button" className={`domain-design-suffix${checked ? " is-selected" : ""}`} aria-pressed={checked} onClick={() => toggleSuffix(suffix)}>{suffix}</button>;
    })}
  </div></div><div className="domain-design-distribution__body">
    <div className="domain-design-distribution__chart" title="外弧：源码文件数量；内圆：源码行数"><svg className="domain-design-distribution__arcs" viewBox="0 0 160 160" aria-hidden="true" shapeRendering="geometricPrecision">
      {totalLines===0 ? <circle cx="80" cy="80" r="38" fill="#252a31" stroke="#343b46" /> : arcs.filter(item=>item.lineCount>0).map(item=>{
        const active=item.id===activeId;
        const offset=polarPoint(0,0,active?5:3,item.center);
        const start=polarPoint(80,80,38,item.center-item.sectorSpan/2);
        const end=polarPoint(80,80,38,item.center+item.sectorSpan/2);
        return <g key={item.id} data-distribution-sector={item.id} data-selected={active} className={`distribution-sector${active?' is-active':''}`} opacity={hasSelection&&!active?0.35:1} transform={`translate(${offset.x} ${offset.y})`}>
          {item.sectorSpan>=359.999 ? <circle cx="80" cy="80" r="38" fill={item.color} /> : <path d={`M 80 80 L ${start.x} ${start.y} A 38 38 0 ${item.sectorSpan>180?1:0} 1 ${end.x} ${end.y} Z`} fill={item.color} stroke="#15191e" strokeWidth="0.8" strokeLinejoin="round" />}
        </g>;
      })}
      {arcs.filter(item=>item.span>0).map(item=><path key={item.id} data-distribution-arc={item.id} data-selected={item.id===activeId} className={`distribution-sector${item.id===activeId?' is-active':''}`} opacity={hasSelection&&item.id!==activeId?0.35:1} d={openArcPath(80,80,54+item.lane*arcLaneStep,item.center,item.span)} fill="none" stroke={item.color} strokeWidth={item.id===activeId?9:8} strokeLinecap="round" />)}
    </svg></div>
    <div ref={legendRef} className="domain-design-distribution__legend" role="tablist" aria-label={label} aria-orientation="horizontal">{rowOrder.map(row => <div key={row} className="distribution-navigation__row">{items.map((item,index) => (rows[index] || 0) !== row ? null : <div key={item.id} className="distribution-navigation__item" data-tab-id={item.id} data-tab-row={row}>
      <button type="button" role="tab" aria-selected={item.id===activeId} className={`domain-design-distribution__legend-item${item.id===activeId ? " is-active" : ""}`} style={{"--distribution-color":item.color} as CSSProperties}
        data-env={item.envName} data-domain={item.domain} data-internal-file={item.internalFile}
        onClick={()=>onChange(item.id)} onKeyDown={event=>{
          const next=event.key==='Home'?0:event.key==='End'?items.length-1:['ArrowDown','ArrowRight'].includes(event.key)?(index+1)%items.length:['ArrowUp','ArrowLeft'].includes(event.key)?(index+items.length-1)%items.length:null;
          if(next===null)return;
          event.preventDefault();onChange(items[next].id);
          const buttons = event.currentTarget.closest('[role="tablist"]')?.querySelectorAll<HTMLButtonElement>('[role="tab"]');
          Array.from(buttons || []).find(button => button.parentElement?.dataset.tabId === items[next].id)?.focus();
        }}>
        <span className="domain-design-distribution__swatch" style={{background:item.color}} />
        <span className="domain-design-distribution__label" title={item.title}>{item.title}</span>

      </button>

    </div>)}</div>)}</div>
  </div></section>;
}
