"use client";

import { useCallback, useEffect, useState, useId } from "react";
import { MarkdownView } from "@/Documents/components/MarkdownView";
import { environmentStartupInfo, requestWorkbenchConsole, type FloatingPreviewTarget } from "@/shared/environmentRuntime";
import type { EnvironmentScript, EnvironmentExecution, EnvironmentOverview } from "@/shared/bridge/appBridge";
import { VersionedTextDetail } from "@/Layout/components/VersionedTextDetail";
import { listenForWorkbenchConsoleSnapshot, type WorkbenchConsoleSnapshot } from "@/shared/environmentRuntime";

type RuntimeStatus = "checking" | "running" | "stopped" | "unknown";
type RuntimeSnapshot = { status: RuntimeStatus; managed: boolean; canStart: boolean; canStop: boolean };

const checkingSnapshot: RuntimeSnapshot = { status: "checking", managed: false, canStart: false, canStop: false };

/** An Environment may document that it has no standalone process and needs no runtime controls. */
export function isDocumentedNonRuntimeEnvironment(startupMarkdown: string | null | undefined): boolean {
  const text = String(startupMarkdown ?? "").replace(/\s+/g, "");
  const saysNotApplicable = /不适用|不適用|N\/?A/i.test(text);
  const saysNoProcess = /无可启停进程|不运行独立进程|不管理独立进程|无独立(?:运行时)?进程|无监听端口|无前台服务可启停/.test(text);
  return saysNotApplicable && saysNoProcess;
}

export function missingRuntimeConfigurationWarning(environmentName: string, startupMarkdown: string | null | undefined, execution?: EnvironmentExecution): string | null {
  if (!String(startupMarkdown ?? "").trim()) return null;
  if (environmentStartupInfo[environmentName]) return null;
  if (execution?.devStart) return null;
  if (isDocumentedNonRuntimeEnvironment(startupMarkdown)) return null;
  return `${environmentName}: 已填写手动启动说明，但未登记工作台运行配置；无法检查运行状态或从工作台启停。`;
}

export function missingRuntimeConfigurationReason(startupMarkdown: string | null | undefined, hasDevStartCommand = false): string {
  if (hasDevStartCommand) return "已登记开发启动命令；此 Environment 未配置状态探测，当前状态未知。";
  if (isDocumentedNonRuntimeEnvironment(startupMarkdown)) {
    return "此 Environment 按启动说明不运行独立进程，无需工作台运行配置。";
  }
  return "此 Environment 尚未登记启动命令，无法从当前页面启动服务。";
}

function EnvironmentDevelopment({ environmentName, startupMarkdown, runtime, floatingPreviewCount, onOpenFloatingPreview, execution, active = true, showRuntime = true }: {
  environmentName: string;
  startupMarkdown: string;
  runtime: RuntimeSnapshot;
  floatingPreviewCount: number;
  onOpenFloatingPreview: (target: FloatingPreviewTarget) => void;
  execution?: EnvironmentExecution;
  active?: boolean;
  showRuntime?: boolean;
}) {
  const info = environmentStartupInfo[environmentName];
  const [consoleSnapshot, setConsoleSnapshot] = useState<WorkbenchConsoleSnapshot | null>(null);
  useEffect(() => {
    if (!active) return;
    return listenForWorkbenchConsoleSnapshot(snapshot => {
      if (snapshot.environmentName === environmentName) setConsoleSnapshot(snapshot);
    });
  }, [active, environmentName]);
  const job = consoleSnapshot?.environmentName === environmentName ? consoleSnapshot.job : null;
  const devJobRunning = job?.stage === "start" && job.mode === "dev" && job.status === "running";
  const hasOtherRunningJob = job?.status === "running" && !devJobRunning;
  const status = runtime.status === "running" ? "运行中" : runtime.status === "stopped" ? "未启动" : runtime.status === "checking" ? "检查中" : "状态未知";
  const reason = !info ? missingRuntimeConfigurationReason(startupMarkdown, !!execution?.devStart)
    : info.managedByWorkbench && runtime.status === "running" && !runtime.managed ? "开发服务正在运行，但不是由当前工作台启动的任务。"
    : info.managedByWorkbench && runtime.status === "running" ? "开发服务正在运行。"
    : info.managedByWorkbench && runtime.status === "stopped" ? "开发服务尚未启动。"
    : info.managedByWorkbench && runtime.status === "checking" ? "正在读取开发服务状态。"
    : info.managedByWorkbench ? "无法读取开发服务状态，请检查工作台服务。"
    : "这是当前工作台自身的开发服务；这里只显示状态，不能从页面重复启动或关闭自身。";
  const warning = missingRuntimeConfigurationWarning(environmentName, startupMarkdown, execution);
  const command = execution?.devStart;
  const nonRuntime = isDocumentedNonRuntimeEnvironment(startupMarkdown);
  const missingDevCommand = !nonRuntime && !command?.script;
  return <section className="environment-startup environment-development" aria-label={`${environmentName} 开发阶段`}>
    <div className="environment-development__content">
        <div className="environment-startup__status-row"><span role="status" aria-live="polite">{status}</span>{info ? <span className="environment-startup__port">端口 {info.port}</span> : null}{info?.previewUrl ? <button type="button" className="environment-startup__preview-button" aria-pressed={floatingPreviewCount > 0} aria-label={`${environmentName}已打开 ${floatingPreviewCount} 个浮动预览，再开一个`} disabled={runtime.status !== "running"} onClick={() => onOpenFloatingPreview({ environmentName, previewUrl: info.previewUrl! })}><span className={`environment-startup__preview-light${floatingPreviewCount > 0 ? " is-open" : ""}`} aria-hidden="true" />{floatingPreviewCount > 0 ? `再开一个（${floatingPreviewCount}）` : "打开预览"}</button> : null}</div>
        <p className={`environment-startup__reason${warning || missingDevCommand ? " is-warning" : ""}`} role={warning || missingDevCommand ? "alert" : "status"}>{warning || (missingDevCommand ? "尚未配置开发启动命令（devStart）。" : reason)}</p>
        <div className="environment-startup__execution-row"><pre className="environment-startup__command" aria-label="开发 Bash 脚本原文"><code>{command?.script || "开发启动脚本尚未配置"}</code></pre>
          {devJobRunning ? <button type="button" onClick={() => requestWorkbenchConsole(environmentName, "start", "stop", job!.id, "dev")}>停止开发</button> : <button type="button" disabled={!showRuntime || !command?.script || !command.scriptHash || hasOtherRunningJob || info?.managedByWorkbench === false || (runtime.status === "running" && !runtime.managed)} onClick={() => requestWorkbenchConsole(environmentName, "start", "run", undefined, "dev", command?.scriptHash)}>启动开发</button>}
        </div>
        {consoleSnapshot?.error ? <p className="environment-startup__execution-error" role="alert">{consoleSnapshot.error}</p> : null}
        {startupMarkdown.trim() ? <div className="environment-startup__description"><MarkdownView markdown={startupMarkdown}/></div> : null}
    </div>
  </section>;
}

function initialRuntimeSnapshot(environmentName: string): RuntimeSnapshot {
  return environmentStartupInfo[environmentName]
    ? checkingSnapshot
    : { status: "unknown", managed: false, canStart: false, canStop: false };
}

function useEnvironmentRuntime(environmentName:string,readOnly:boolean) {
  const [runtimeState, setRuntimeState] = useState(() => ({
    environmentName,
    snapshot: initialRuntimeSnapshot(environmentName),
  }));
  const runtime = runtimeState.environmentName === environmentName
    ? runtimeState.snapshot
    : initialRuntimeSnapshot(environmentName);
  const refreshRuntime = useCallback(async () => {
    if (readOnly) return;
    const info = environmentStartupInfo[environmentName];
    if (!info) {
      setRuntimeState({ environmentName, snapshot: { status: "unknown", managed: false, canStart: false, canStop: false } });
      return;
    }
    try {
      const response = await fetch(`/api/environment-runtime?name=${encodeURIComponent(environmentName)}`, { cache: "no-store" });
      if (!response.ok) throw new Error("状态查询失败");
      const result = await response.json() as Partial<RuntimeSnapshot>;
      setRuntimeState({ environmentName, snapshot: {
        status: result.status === "running" ? "running" : result.status === "stopped" ? "stopped" : "unknown",
        managed: result.managed === true,
        canStart: result.canStart === true,
        canStop: result.canStop === true,
      } });
    } catch {
      setRuntimeState({ environmentName, snapshot: { status: "unknown", managed: false, canStart: false, canStop: false } });
    }
  }, [environmentName, readOnly]);

  useEffect(() => {
    if (readOnly) return;
    const initial = window.setTimeout(() => void refreshRuntime(), 0);
    const timer = window.setInterval(() => void refreshRuntime(), 2000);
    return () => { window.clearTimeout(initial); window.clearInterval(timer); };
  }, [readOnly, refreshRuntime]);

  return {runtime,refreshRuntime};
}

function EnvironmentIntroTabs({id,activeTab,onActiveTabChange,runtime,execution,readOnly,onStartupSelected,orientation="vertical"}:{id:string;activeTab:number;onActiveTabChange:(index:number)=>void;runtime:RuntimeSnapshot;execution?:EnvironmentExecution;readOnly:boolean;onStartupSelected:()=>void;orientation?:"horizontal"|"vertical"}) {
  const tabNames = ["简介", "依赖", "通信", "开发"];
  const developmentIndex = 3;
  const hasDevelopmentCommand = Boolean(execution?.devStart?.script?.trim());
  return <nav role="tablist" aria-label="Environment 简介" aria-orientation={orientation} className="environment-intro-tabs">
    {tabNames.map((title,index)=><button key={title} type="button" role="tab" id={`${id}-tab-${index}`} aria-label={index===developmentIndex&&hasDevelopmentCommand?`${title}，${runtime.status==="running"?"运行中":runtime.status==="stopped"?"未启动":runtime.status==="checking"?"检查中":"状态未知"}`:title} aria-selected={activeTab===index} aria-controls={`${id}-current-panel ${id}-history-panel`} onClick={()=>{onActiveTabChange(index);if(index===developmentIndex&&!readOnly)onStartupSelected();}}>
      <span className="environment-intro-tabs__label">{title}
        {index===developmentIndex&&hasDevelopmentCommand?<span className={`environment-startup__light is-${runtime.status}`} aria-hidden="true"/>:null}
      </span>
    </button>)}
  </nav>;
}

type SummaryDetail = { summary: string; detail: string };

type InformationEntry = SummaryDetail & { key: string };

function isHeading(line: string): boolean { return /^\s{0,3}#{1,6}\s+/.test(line); }
function listMarker(line: string): RegExpMatchArray | null { return line.match(/^(\s{0,3})(?:[-*+]|\d+[.)])[ \t]+/); }
function isBlockStart(lines: string[], index: number): boolean {
  const line = lines[index];
  return isHeading(line) || Boolean(listMarker(line));
}
function firstSentence(text: string): { summary: string; detail: string } {
  const sentenceEnd = text.search(/(?:[。！？；]|[.!?](?=\s|$))/);
  const end = sentenceEnd >= 0 ? sentenceEnd + 1 : text.length;
  return { summary: text.slice(0, end).trim(), detail: text.slice(end).trim() };
}

function conciseTitle(text: string): string {
  const plain = text.replace(/[`*_~]/g, "").replace(/\s+/g, " ").trim();
  const first = firstSentence(plain).summary;
  const title = first.split(/[，,：:]/, 1)[0].trim() || first || plain;
  return title.length > 30 ? `${title.slice(0, 29).trimEnd()}…` : title;
}

/** Keep Markdown entry boundaries: headings with their body, top-level list items with
 * continuations/nested content, and otherwise each paragraph becomes one card. */
function informationEntries(markdown: string | null): InformationEntry[] {
  const lines = String(markdown || "").replace(/\r\n?/g, "\n").split("\n");
  const entries: InformationEntry[] = [];
  let index = 0;
  while (index < lines.length) {
    while (index < lines.length && !lines[index].trim()) index++;
    if (index >= lines.length) break;

    if (isHeading(lines[index])) {
      const heading = lines[index].replace(/^\s{0,3}#{1,6}\s+/, "").replace(/\s+#+\s*$/, "").trim();
      const body: string[] = [];
      index++;
      while (index < lines.length && !isHeading(lines[index])) body.push(lines[index++]);
      entries.push({ key: `heading:${heading}`, summary: conciseTitle(heading), detail: body.join("\n").trim() || heading });
      continue;
    }

    const marker = listMarker(lines[index]);
    if (marker) {
      const indent = marker[1].length;
      const content = [lines[index].slice(marker[0].length)];
      index++;
      while (index < lines.length) {
        if (!lines[index].trim()) {
          let next = index + 1;
          while (next < lines.length && !lines[next].trim()) next++;
          const nextMarker = next < lines.length ? listMarker(lines[next]) : null;
          if (nextMarker && nextMarker[1].length <= indent) break;
          if (next < lines.length && isHeading(lines[next])) break;
          if (next >= lines.length) break;
          if (!nextMarker && (lines[next].match(/^\s*/)?.[0].length || 0) <= indent) break;
          content.push("");
          index++;
          continue;
        }
        const nextMarker = listMarker(lines[index]);
        if (nextMarker && nextMarker[1].length <= indent) break;
        if (isHeading(lines[index])) break;
        content.push(lines[index++]);
      }
      const text = content.join("\n").trim();
      entries.push({ key: `list:${text}`, summary: conciseTitle(text), detail: text });
      continue;
    }

    const paragraph: string[] = [];
    while (index < lines.length && lines[index].trim() && !(paragraph.length && isBlockStart(lines, index))) paragraph.push(lines[index++]);
    const text = paragraph.join("\n").trim();
    entries.push({ key: `paragraph:${text}`, summary: conciseTitle(text), detail: text });
  }
  return entries;
}

function informationEntryText(entry: InformationEntry): string {
  const source = entry.key.replace(/^(?:heading|list|paragraph):/, "");
  return entry.detail && entry.detail !== source ? `${source}\n\n${entry.detail}` : entry.detail || source;
}

function communicationMethod(entry: InformationEntry): string {
  const source = informationEntryText(entry).toLowerCase();
  if (/embedding|qwen|v1\/embeddings/.test(source)) return "HTTP";
  if (/\bmcp\b|\b(?:status|state|search|environment|domain|aspect|source_ownership|version_history|project)\s*\(/.test(source)) return "MCP";
  if (/web\s?socket/.test(source)) return "WebSocket";
  if (/\bgrpc\b/.test(source)) return "gRPC";
  if (/\bsse\b|server-sent events/.test(source)) return "SSE";
  if (/\bstdio\b|standard input\/output|标准输入输出/.test(source)) return "stdio";
  if (/\bhttps?\b|\b(?:get|post|put|patch|delete)\s+\//.test(source) || /\/api\//.test(source)) return "HTTP";
  return "其他通信";
}

function communicationCounterparty(entry: InformationEntry, environmentName: string): string {
  const source = informationEntryText(entry).toLowerCase();
  if (/embedding|qwen|v1\/embeddings/.test(source)) return "Embedding 服务";
  if (environmentName === "Backend ENV" && /\bmcp\b|\bagent\b/.test(source)) return "Agent";
  if (environmentName === "Agent" && /\bmcp\b/.test(source)) return "Alpha Workspace";
  if (environmentName === "UI ENV" && /backend env|backend_origin|后端|\/api\//.test(source)) return "后端";
  if (environmentName === "Backend ENV" && /ui env|前端|next\.js/.test(source)) return "前端";
  if (/ui env|前端|next\.js/.test(source)) return "前端";
  if (/backend env|后端|backend_origin|9765/.test(source)) return "后端";
    if (/\bagent\b/.test(source)) return "Agent";
  return "外部服务";
}

function communicationGroups(entries: InformationEntry[], environmentName: string): InformationEntry[] {
  const groups = new Map<string, string[]>();
  const methods = entries.map(communicationMethod);
  methods.forEach((method, index) => {
    if (method !== "其他通信") return;
    const previous = methods[index - 1];
    const next = methods[index + 1];
    if (previous && previous === next && previous !== "其他通信") methods[index] = previous;
    else if (previous && previous !== "其他通信") methods[index] = previous;
    else if (next && next !== "其他通信") methods[index] = next;
  });
  entries.forEach((entry, index) => {
    const title = `${communicationCounterparty(entry, environmentName)}：${methods[index]}`;
    const items = groups.get(title) || [];
    items.push(informationEntryText(entry));
    groups.set(title, items);
  });
  return [...groups].map(([title, items]) => ({
    key: `communication:${title}`,
    summary: title,
    detail: items.join("\n\n"),
  }));
}

function InformationCard({label,markdown,environmentName="",previousMarkdown=null,comparison=false,currentPresent=true,previousPresent=true,currentVersionLabel="当前版本",previousVersionLabel="历史版本"}: {
  label: string;
  markdown: string | null;
  environmentName?: string;
  previousMarkdown?: string | null;
  comparison?: boolean;
  currentPresent?: boolean;
  previousPresent?: boolean;
  currentVersionLabel?: string;
  previousVersionLabel?: string;
}) {
  const listId = useId();
  const [expandedCards, setExpandedCards] = useState<Record<string, boolean>>({});
  const groupByMethod = label === "通信";
  const currentEntries = currentPresent ? informationEntries(markdown) : [];
  const previousEntries = previousPresent ? informationEntries(previousMarkdown) : [];
  const currentCards = groupByMethod ? communicationGroups(currentEntries, environmentName) : currentEntries;
  const previousCards = groupByMethod ? communicationGroups(previousEntries, environmentName) : previousEntries;
  const cards: Array<{ current: InformationEntry | null; previous: InformationEntry | null; status: "added" | "removed" | "modified" | "same" }> = [];
  if (!comparison) {
    currentCards.forEach(current => cards.push({ current, previous: null, status: "same" }));
  } else {
    const usedPrevious = new Set<number>();
    currentCards.forEach((current, currentIndex) => {
      let previousIndex = previousCards.findIndex((entry, index) => !usedPrevious.has(index) && entry.key === current.key);
      if (previousIndex < 0 && !groupByMethod && previousCards[currentIndex] && !usedPrevious.has(currentIndex)) previousIndex = currentIndex;
      if (previousIndex < 0) cards.push({ current, previous: null, status: "added" });
      else {
        usedPrevious.add(previousIndex);
        const previous = previousCards[previousIndex];
        cards.push({ current, previous, status: current.summary === previous.summary && current.detail === previous.detail ? "same" : "modified" });
      }
    });
    previousCards.forEach((previous, index) => { if (!usedPrevious.has(index)) cards.push({ current: null, previous, status: "removed" }); });
  }
  if (!cards.length) cards.push({ current: currentPresent ? { key: "empty", summary: "暂无说明", detail: "" } : null, previous: previousPresent ? { key: "empty", summary: "暂无说明", detail: "" } : null, status: currentPresent === previousPresent ? "same" : currentPresent ? "added" : "removed" });
  return <div className={`workspace-info-card-list${comparison ? " is-comparison" : ""}`} aria-label={label}>
    {cards.map(({ current, previous, status }, index) => {
      const currentEntry = current || { key: "", summary: "", detail: "" };
      const previousEntry = previous || { key: "", summary: "", detail: "" };
      const hasSummaryDiff = comparison && (status !== "same" && (status !== "modified" || currentEntry.summary !== previousEntry.summary));
      const hasDetailDiff = comparison && status !== "same" && currentEntry.detail !== previousEntry.detail;
      const hasDetail = comparison ? Boolean(currentEntry.detail || previousEntry.detail) : Boolean(currentEntry.detail);
      const shownSummary = current ? currentEntry.summary : previousEntry.summary;
      const cardLabel = `${label}：${shownSummary || "暂无说明"}`;
      const cardKey = `${current?.key || "removed"}:${previous?.key || "current"}:${index}`;
      const expanded = expandedCards[cardKey] === true;
      const detailId = `${listId}-detail-${index}`;
      return <section className={`workspace-info-card${comparison ? ` is-comparison is-${status}` : ""}${expanded ? " is-expanded" : ""}`} aria-label={cardLabel} key={cardKey}>
        <button type="button" className="workspace-info-card__toggle" aria-expanded={expanded} aria-controls={detailId} onClick={() => setExpandedCards(currentState => ({ ...currentState, [cardKey]: !currentState[cardKey] }))}>
          <span className="workspace-info-card__title">
            {hasSummaryDiff ? <VersionedTextDetail currentLabel={currentVersionLabel} previousLabel={previousVersionLabel} currentText={currentEntry.summary || null} previousText={previousEntry.summary || null} currentPresent={Boolean(current)} previousPresent={Boolean(previous)} entityName={label} showHeader={false}/> : <MarkdownView markdown={shownSummary || "暂无说明"}/>}
          </span>
          <span className="workspace-info-card__chevron" aria-hidden="true" />
        </button>
        {hasDetail ? <div id={detailId} className="workspace-info-card__detail" hidden={!expanded}>
          {comparison && hasDetailDiff ? <VersionedTextDetail currentLabel={currentVersionLabel} previousLabel={previousVersionLabel} currentText={currentEntry.detail || null} previousText={previousEntry.detail || null} currentPresent={Boolean(current) && Boolean(currentEntry.detail)} previousPresent={Boolean(previous) && Boolean(previousEntry.detail)} entityName={label} showHeader={false}/> : <MarkdownView markdown={current ? currentEntry.detail : previousEntry.detail}/ >}
        </div> : null}
      </section>;
    })}
  </div>;
}

export function EnvironmentIntroComparison({currentOverview,previousOverview,currentExecution,previousExecution,environmentName,currentExists,activeTab,onActiveTabChange,currentVersionLabel,previousVersionLabel}:{currentOverview:EnvironmentOverview|null;previousOverview:EnvironmentOverview|null;currentExecution?:EnvironmentExecution;previousExecution?:EnvironmentExecution;environmentName:string;currentExists:boolean;activeTab:number;onActiveTabChange:(index:number)=>void;currentVersionLabel:string;previousVersionLabel:string}) {
  const id=useId();
  const {runtime,refreshRuntime}=useEnvironmentRuntime(environmentName,!currentExists);
  const field=(overview:EnvironmentOverview|null)=>overview?.[( ["description","dependencies","communication","startup"] as const)[activeTab]] ?? null;
  const currentSection=field(currentOverview),previousSection=field(previousOverview);
  const changed=(currentSection===null)!==(previousSection===null) || (currentSection!==null && previousSection!==null && currentSection!==previousSection);
  return <div className="environment-intro environment-intro--comparison">
    <EnvironmentIntroTabs id={id} activeTab={activeTab} onActiveTabChange={onActiveTabChange} runtime={runtime} execution={currentExecution} readOnly={!currentExists} onStartupSelected={()=>void refreshRuntime()}/>
    {activeTab===0 ? changed || !currentOverview ? <VersionedTextDetail currentLabel={currentVersionLabel} previousLabel={previousVersionLabel} currentText={currentSection} previousText={previousSection} currentPresent={currentOverview!==null && currentSection!==null} previousPresent={previousOverview!==null && previousSection!==null} entityName="Environment" showHeader={false}/> : currentSection ? <MarkdownView markdown={currentSection}/> : <p className="overview-section-empty">暂无简介</p>
      : activeTab<3 ? <InformationCard label={["依赖","通信"][activeTab-1]} markdown={currentSection} environmentName={environmentName} previousMarkdown={previousSection} comparison currentPresent={currentOverview!==null && currentSection!==null} previousPresent={previousOverview!==null && previousSection!==null} currentVersionLabel={currentVersionLabel} previousVersionLabel={previousVersionLabel}/>
      : <EnvironmentDevelopmentComparison currentCommand={currentExecution?.devStart} previousCommand={previousExecution?.devStart} currentStartup={currentOverview?.startup ?? null} previousStartup={previousOverview?.startup ?? null} currentVersionLabel={currentVersionLabel} previousVersionLabel={previousVersionLabel}/>}
  </div>;
}

function EnvironmentDevelopmentComparison({currentCommand,previousCommand,currentStartup,previousStartup,currentVersionLabel,previousVersionLabel}:{currentCommand?:EnvironmentScript;previousCommand?:EnvironmentScript;currentStartup:string|null;previousStartup:string|null;currentVersionLabel:string;previousVersionLabel:string}) {
  const commandText=(command:EnvironmentScript|undefined)=>command?.script ?? null;
  const currentCommandText=commandText(currentCommand),previousCommandText=commandText(previousCommand);
  return <section className="environment-startup environment-startup--comparison" aria-label="开发页签比较">
    <h3>开发命令</h3>
    <VersionedTextDetail currentLabel={currentVersionLabel} previousLabel={previousVersionLabel} currentText={currentCommandText} previousText={previousCommandText} currentPresent={currentCommandText!==null} previousPresent={previousCommandText!==null} entityName="Environment 开发命令" showHeader={false}/>
    <h3>启动说明</h3>
    <VersionedTextDetail currentLabel={currentVersionLabel} previousLabel={previousVersionLabel} currentText={currentStartup} previousText={previousStartup} currentPresent={currentStartup!==null} previousPresent={previousStartup!==null} entityName="Environment 启动说明" showHeader={false}/>
  </section>;
}

function EnvironmentIntroContent({id,side,overview,environmentName,activeTab,runtime,readOnly,floatingPreviewCount,onOpenFloatingPreview,execution}:{id:string;side:"current"|"history";overview:EnvironmentOverview;environmentName:string;activeTab:number;runtime:RuntimeSnapshot;readOnly:boolean;floatingPreviewCount:number;onOpenFloatingPreview:(target:FloatingPreviewTarget)=>void;execution?:EnvironmentExecution}) {
  const sections=[overview.description,overview.dependencies,overview.communication,overview.startup];
  const panelId=`${id}-${side}-panel`;
  const labels=["依赖","通信"];
  return <div role="tabpanel" id={panelId} aria-labelledby={`${id}-tab-${activeTab}`} className="overview-section-body">
    <div className="environment-intro__tab-panel" hidden={activeTab!==0}>{sections[0] ? <MarkdownView markdown={sections[0]}/> : <p className="overview-section-empty">暂无简介</p>}</div>
    {[1,2].map((sectionIndex,index)=><div key={sectionIndex} className="environment-intro__tab-panel" hidden={activeTab!==sectionIndex}><InformationCard label={labels[index]} markdown={sections[sectionIndex]} environmentName={environmentName}/></div>)}
    <div className="environment-intro__tab-panel" hidden={activeTab!==3}><EnvironmentDevelopment active={activeTab===3} environmentName={environmentName} startupMarkdown={sections[3] ?? ""} runtime={runtime} floatingPreviewCount={floatingPreviewCount} onOpenFloatingPreview={onOpenFloatingPreview} execution={execution} showRuntime={!readOnly}/></div>
  </div>;
}

export function EnvironmentIntro({overview,environmentName,activeTab,onActiveTabChange,floatingPreviewCount,onOpenFloatingPreview,execution,readOnly=false}:{overview:EnvironmentOverview;environmentName:string;activeTab:number;onActiveTabChange:(index:number)=>void;floatingPreviewCount:number;onOpenFloatingPreview:(target:FloatingPreviewTarget)=>void;execution?:EnvironmentExecution;readOnly?:boolean}) {
  const id=useId();
  const {runtime,refreshRuntime}=useEnvironmentRuntime(environmentName,readOnly);
  return <div className="environment-intro">
    <EnvironmentIntroTabs id={id} activeTab={activeTab} onActiveTabChange={onActiveTabChange} runtime={runtime} execution={execution} readOnly={readOnly} onStartupSelected={()=>void refreshRuntime()}/>
    <EnvironmentIntroContent id={id} side="current" overview={overview} environmentName={environmentName} activeTab={activeTab} runtime={runtime} readOnly={readOnly} floatingPreviewCount={floatingPreviewCount} onOpenFloatingPreview={onOpenFloatingPreview} execution={execution}/>
  </div>;
}

export function DomainOverview({markdown,featureCount,interfaceCount,previousMarkdown,comparison=false,currentPresent=true,previousPresent=true,currentVersionLabel,previousVersionLabel}:{markdown:string|null;featureCount:number;interfaceCount:number;previousMarkdown?:string|null;comparison?:boolean;currentPresent?:boolean;previousPresent?:boolean;currentVersionLabel?:string;previousVersionLabel?:string}) {
  return <section className="domain-summary-content" aria-label="Domain 简介"><header className="domain-summary-content__heading"><h4>Domain 简介</h4><div className="domain-summary-content__counts"><span className="domain-summary-content__feature-count" aria-label={`${featureCount} 个 Feature`}>Feature {featureCount}</span><span className="domain-summary-content__interface-count" aria-label={`${interfaceCount} 个 Interface`}>Interface {interfaceCount}</span></div></header>{comparison ? <VersionedTextDetail currentLabel={currentVersionLabel || "当前版本"} previousLabel={previousVersionLabel || "历史版本"} currentText={markdown} previousText={previousMarkdown || null} currentPresent={currentPresent} previousPresent={previousPresent} entityName="Domain" showHeader={false}/> : <MarkdownView markdown={markdown || "暂无简介"}/>}</section>;
}
