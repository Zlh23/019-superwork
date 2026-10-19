"use client";

import { useCallback, useEffect, useState, useId } from "react";
import { MarkdownView } from "@/Documents/components/MarkdownView";
import { environmentStartupInfo, type FloatingPreviewTarget } from "@/shared/environmentRuntime";
import type { EnvironmentOverview } from "@/shared/bridge/appBridge";
import { VersionedTextDetail } from "@/Layout/components/VersionedTextDetail";

type RuntimeStatus = "checking" | "running" | "stopped" | "unknown";
type RuntimeSnapshot = { status: RuntimeStatus; managed: boolean; canStart: boolean; canStop: boolean };

const checkingSnapshot: RuntimeSnapshot = { status: "checking", managed: false, canStart: false, canStop: false };

function EnvironmentStartup({ environmentName, startupMarkdown, runtime, onAction, error, busy, floatingPreviewCount, onOpenFloatingPreview }: {
  environmentName: string;
  startupMarkdown: string;
  runtime: RuntimeSnapshot;
  onAction: (action: "start" | "stop") => Promise<void>;
  error: string;
  busy: boolean;
  floatingPreviewCount: number;
  onOpenFloatingPreview: (target: FloatingPreviewTarget) => void;
}) {
  const info = environmentStartupInfo[environmentName];
  const reasonId = useId();
  const visibleStatus = info ? runtime.status : "unknown";
  const label = visibleStatus === "running" ? "运行中" : visibleStatus === "stopped" ? "未启动" : visibleStatus === "checking" ? "检查中" : "状态未知";
  const reason = !info ? "此 Environment 尚未配置启动说明。"
    : info.managedByWorkbench && visibleStatus === "running" && !runtime.managed ? "服务正在运行，但不是由此工作台启动，因此不能从这里关闭。"
    : info.managedByWorkbench && visibleStatus === "running" ? "服务由此工作台启动，可以在这里关闭。"
    : info.managedByWorkbench && visibleStatus === "stopped" ? "服务未启动，可以由此工作台启动。"
    : info.managedByWorkbench && visibleStatus === "checking" ? "正在读取服务状态。"
    : info.managedByWorkbench ? "无法读取服务状态，请检查工作台服务。"
    : "这是当前工作台自身的前端服务；它可以显示状态，但不能从自己的页面安全地启动或关闭。";
  const disabled = busy || !info || (!runtime.canStart && !runtime.canStop);
  return <section className="environment-startup" aria-label={`${environmentName} 启动状态`}>
    <div className="environment-startup__status-row">
      <span role="status" aria-live="polite">{label}</span>
      {info ? <span className="environment-startup__port">端口 {info.port}</span> : null}
      <button type="button" disabled={disabled} aria-describedby={reasonId} onClick={() => void onAction(visibleStatus === "running" ? "stop" : "start")}>
        {visibleStatus === "running" ? "关闭" : "启动"}
      </button>
      {info?.previewUrl ? <button type="button" className="environment-startup__preview-button" aria-pressed={floatingPreviewCount > 0} aria-label={`${environmentName}已打开 ${floatingPreviewCount} 个浮动预览，再开一个`} disabled={visibleStatus !== "running"} onClick={() => onOpenFloatingPreview({ environmentName, previewUrl: info.previewUrl! })}>
        <span className={`environment-startup__preview-light${floatingPreviewCount > 0 ? " is-open" : ""}`} aria-hidden="true" />
        {floatingPreviewCount > 0 ? `再开一个（${floatingPreviewCount}）` : "打开预览"}
      </button> : null}
    </div>
    <p id={reasonId} className="environment-startup__reason">{error || reason}</p>
    {startupMarkdown ? <div className="environment-startup__description"><MarkdownView markdown={startupMarkdown} /></div> : null}
    {info ? <div className="environment-startup__instructions">
      <h3>启动方式</h3>
      <ol>
        <li>在项目根目录的终端进入 Environment：<code>cd &quot;{info.directory}&quot;</code></li>
        <li>运行：<code>{info.command}</code></li>
      </ol>
    </div> : <p className="overview-section-empty">此 Environment 尚未配置启动说明。</p>}
  </section>;
}

function useEnvironmentRuntime(environmentName:string,readOnly:boolean) {
  const [runtime, setRuntime] = useState<RuntimeSnapshot>(checkingSnapshot);
  const [actionError, setActionError] = useState("");
  const [busy, setBusy] = useState(false);
  const refreshRuntime = useCallback(async () => {
    if (readOnly) return;
    const info = environmentStartupInfo[environmentName];
    if (!info) {
      setRuntime({ status: "unknown", managed: false, canStart: false, canStop: false });
      return;
    }
    try {
      const response = await fetch(`/api/environment-runtime?name=${encodeURIComponent(environmentName)}`, { cache: "no-store" });
      if (!response.ok) throw new Error("状态查询失败");
      const result = await response.json() as Partial<RuntimeSnapshot>;
      setRuntime({
        status: result.status === "running" ? "running" : result.status === "stopped" ? "stopped" : "unknown",
        managed: result.managed === true,
        canStart: result.canStart === true,
        canStop: result.canStop === true,
      });
    } catch {
      setRuntime({ status: "unknown", managed: false, canStart: false, canStop: false });
    }
  }, [environmentName, readOnly]);

  useEffect(() => {
    if (readOnly) return;
    const initial = window.setTimeout(() => void refreshRuntime(), 0);
    const timer = window.setInterval(() => void refreshRuntime(), 2000);
    return () => { window.clearTimeout(initial); window.clearInterval(timer); };
  }, [readOnly, refreshRuntime]);

  const controlRuntime = useCallback(async (action: "start" | "stop") => {
    setBusy(true);
    setActionError("");
    try {
      const response = await fetch("/api/environment-runtime", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: environmentName, action }),
      });
      const result = await response.json() as Partial<RuntimeSnapshot> & { error?: string };
      if (!response.ok) throw new Error(result.error || "操作失败");
      setRuntime({
        status: result.status === "running" ? "running" : result.status === "stopped" ? "stopped" : "unknown",
        managed: result.managed === true,
        canStart: result.canStart === true,
        canStop: result.canStop === true,
      });
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "操作失败");
      await refreshRuntime();
    } finally {
      setBusy(false);
    }
  }, [environmentName, refreshRuntime]);

  return {runtime,actionError,busy,refreshRuntime,controlRuntime};
}

function EnvironmentIntroTabs({id,activeTab,onActiveTabChange,runtime,readOnly,onStartupSelected,orientation="vertical"}:{id:string;activeTab:number;onActiveTabChange:(index:number)=>void;runtime:RuntimeSnapshot;readOnly:boolean;onStartupSelected:()=>void;orientation?:"horizontal"|"vertical"}) {
  const tabNames = ["简介", "依赖", "通信", "启动"];
  return <nav role="tablist" aria-label="Environment 简介" aria-orientation={orientation} className="environment-intro-tabs">
    {tabNames.map((title,index)=><button key={title} type="button" role="tab" id={`${id}-tab-${index}`} aria-label={index===3&&!readOnly?`${title}，${runtime.status==="running"?"运行中":runtime.status==="stopped"?"未启动":"状态未知"}`:title} aria-selected={activeTab===index} aria-controls={`${id}-current-panel ${id}-history-panel`} onClick={()=>{onActiveTabChange(index);if(index===3&&!readOnly)onStartupSelected();}}>
      {index===3&&!readOnly?<span className={`environment-startup__light is-${runtime.status}`} aria-hidden="true"/>:null}{title}
    </button>)}
  </nav>;
}

function EnvironmentIntroContent({id,side,overview,environmentName,activeTab,runtime,readOnly,actionError,busy,controlRuntime,floatingPreviewCount,onOpenFloatingPreview}:{id:string;side:"current"|"history";overview:EnvironmentOverview;environmentName:string;activeTab:number;runtime:RuntimeSnapshot;readOnly:boolean;actionError:string;busy:boolean;controlRuntime:(action:"start"|"stop")=>Promise<void>;floatingPreviewCount:number;onOpenFloatingPreview:(target:FloatingPreviewTarget)=>void}) {
  const sections=[overview.description,overview.dependencies,overview.communication,overview.startup];
  const panelId=`${id}-${side}-panel`;
  return <div role="tabpanel" id={panelId} aria-labelledby={`${id}-tab-${activeTab}`} className="overview-section-body">
    <div className="environment-intro__tab-panel" hidden={activeTab!==0}>{sections[0]?<MarkdownView markdown={sections[0]}/>:<p className="overview-section-empty">暂无简介</p>}</div>
    <div className="environment-intro__tab-panel" hidden={activeTab!==1}>{sections[1]?<MarkdownView markdown={sections[1]}/>:<p className="overview-section-empty">暂无说明</p>}</div>
    <div className="environment-intro__tab-panel" hidden={activeTab!==2}>{sections[2]?<MarkdownView markdown={sections[2]}/>:<p className="overview-section-empty">暂无说明</p>}</div>
    <div className="environment-intro__tab-panel" hidden={activeTab!==3}>{readOnly?<MarkdownView markdown={sections[3]}/>:<EnvironmentStartup environmentName={environmentName} startupMarkdown={sections[3]} runtime={runtime} onAction={controlRuntime} busy={busy} error={busy?"正在执行操作…":actionError} floatingPreviewCount={floatingPreviewCount} onOpenFloatingPreview={onOpenFloatingPreview}/>}</div>
  </div>;
}

export function EnvironmentIntro({ overview, environmentName, activeTab, onActiveTabChange, floatingPreviewCount, onOpenFloatingPreview, readOnly = false }: { overview: EnvironmentOverview; environmentName: string; activeTab: number; onActiveTabChange: (index:number)=>void; floatingPreviewCount: number; onOpenFloatingPreview: (target: FloatingPreviewTarget) => void; readOnly?: boolean }) {
  const id=useId();
  const {runtime,actionError,busy,refreshRuntime,controlRuntime}=useEnvironmentRuntime(environmentName,readOnly);
  return <div className="environment-intro">
    <EnvironmentIntroTabs id={id} activeTab={activeTab} onActiveTabChange={onActiveTabChange} runtime={runtime} readOnly={readOnly} onStartupSelected={()=>void refreshRuntime()}/>
    <EnvironmentIntroContent id={id} side="current" overview={overview} environmentName={environmentName} activeTab={activeTab} runtime={runtime} readOnly={readOnly} actionError={actionError} busy={busy} controlRuntime={controlRuntime} floatingPreviewCount={floatingPreviewCount} onOpenFloatingPreview={onOpenFloatingPreview}/>
  </div>;
}

export function EnvironmentIntroComparison({currentOverview,previousOverview,environmentName,currentExists,activeTab,onActiveTabChange,currentVersionLabel,previousVersionLabel,floatingPreviewCount,onOpenFloatingPreview}:{currentOverview:EnvironmentOverview|null;previousOverview:EnvironmentOverview|null;environmentName:string;currentExists:boolean;activeTab:number;onActiveTabChange:(index:number)=>void;currentVersionLabel:string;previousVersionLabel:string;floatingPreviewCount:number;onOpenFloatingPreview:(target:FloatingPreviewTarget)=>void}) {
  const id=useId();
  const {runtime,actionError,busy,refreshRuntime,controlRuntime}=useEnvironmentRuntime(environmentName,!currentExists);
  const field=(overview:EnvironmentOverview|null)=>overview?.[(["description","dependencies","communication","startup"] as const)[activeTab]] ?? null;
  const currentSection=field(currentOverview),previousSection=field(previousOverview);
  const changed=(currentSection===null)!==(previousSection===null) || (currentSection!==null && previousSection!==null && currentSection!==previousSection);
  const currentSupplement=activeTab===3&&currentExists&&currentOverview?<EnvironmentStartup environmentName={environmentName} startupMarkdown="" runtime={runtime} onAction={controlRuntime} busy={busy} error={busy?"正在执行操作…":actionError} floatingPreviewCount={floatingPreviewCount} onOpenFloatingPreview={onOpenFloatingPreview}/>:null;
  return <div className="environment-intro environment-intro--comparison">
    <EnvironmentIntroTabs id={id} activeTab={activeTab} onActiveTabChange={onActiveTabChange} runtime={runtime} readOnly={!currentExists} onStartupSelected={()=>void refreshRuntime()}/>
    {changed ? <VersionedTextDetail currentLabel={currentVersionLabel} previousLabel={previousVersionLabel} currentText={currentSection} previousText={previousSection} currentPresent={currentOverview!==null} previousPresent={previousOverview!==null} entityName="Environment" currentSupplement={currentSupplement}/>
      : currentOverview ? activeTab===3 ? <EnvironmentStartup environmentName={environmentName} startupMarkdown={currentSection??""} runtime={runtime} onAction={controlRuntime} busy={busy} error={busy?"正在执行操作…":actionError} floatingPreviewCount={floatingPreviewCount} onOpenFloatingPreview={onOpenFloatingPreview}/> : currentSection ? <MarkdownView markdown={currentSection}/> : <p className="overview-section-empty">暂无说明</p>
      : <VersionedTextDetail currentLabel={currentVersionLabel} previousLabel={previousVersionLabel} currentText={null} previousText={previousSection} currentPresent={false} previousPresent={previousOverview!==null} entityName="Environment"/>}
  </div>;
}
export function DomainOverview({markdown,interfaceCount}:{markdown:string;interfaceCount:number}) {
  return <section className="domain-summary-content" aria-label="Domain 简介"><div className="domain-summary-content__heading"><h4>简介</h4><span className="domain-summary-content__interface-count" aria-label={`${interfaceCount} 个 Interface`}>Interface {interfaceCount}</span></div><MarkdownView markdown={markdown || "暂无简介"}/></section>;
}
