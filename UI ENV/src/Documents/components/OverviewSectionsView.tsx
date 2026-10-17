"use client";

import { useCallback, useEffect, useMemo, useState, useId } from "react";
import { MarkdownView } from "@/Documents/components/MarkdownView";
import { environmentStartupInfo, type FloatingPreviewTarget } from "@/shared/environmentRuntime";
import { parseEnvironmentIntro } from "../../shared/bridge/ProjectDocuments/overviewSections";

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

export function EnvironmentIntro({ markdown, environmentName, floatingPreviewCount, onOpenFloatingPreview }: { markdown: string; environmentName: string; floatingPreviewCount: number; onOpenFloatingPreview: (target: FloatingPreviewTarget) => void }) {
  const [active, setActive] = useState(0);
  const id = useId();
  const [runtime, setRuntime] = useState<RuntimeSnapshot>(checkingSnapshot);
  const [actionError, setActionError] = useState("");
  const [busy, setBusy] = useState(false);
  const sections = useMemo(() => parseEnvironmentIntro(markdown), [markdown]);
  const tabNames = ["依赖", "通信", "启动"];
  const refreshRuntime = useCallback(async () => {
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
  }, [environmentName]);

  useEffect(() => {
    const initial = window.setTimeout(() => void refreshRuntime(), 0);
    const timer = window.setInterval(() => void refreshRuntime(), 2000);
    return () => { window.clearTimeout(initial); window.clearInterval(timer); };
  }, [refreshRuntime]);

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

  return <div className="environment-intro">
    <nav role="tablist" aria-label="Environment 简介" aria-orientation="vertical" className="environment-intro-tabs">
      {tabNames.map((title, index) => <button key={title} role="tab" id={`${id}-tab-${index}`} aria-label={index === 2 ? `${title}，${runtime.status === "running" ? "运行中" : runtime.status === "stopped" ? "未启动" : "状态未知"}` : title} aria-selected={active === index} aria-controls={`${id}-panel`} onClick={() => { setActive(index); if (index === 2) void refreshRuntime(); }}>
        {index === 2 ? <span className={`environment-startup__light is-${runtime.status}`} aria-hidden="true" /> : null}{title}
      </button>)}
    </nav>
    <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-tab-${active}`} className="overview-section-body">
      <div className="environment-intro__tab-panel" hidden={active !== 0}>{sections[0] ? <MarkdownView markdown={sections[0]} /> : <p className="overview-section-empty">暂无说明</p>}</div>
      <div className="environment-intro__tab-panel" hidden={active !== 1}>{sections[1] ? <MarkdownView markdown={sections[1]} /> : <p className="overview-section-empty">暂无说明</p>}</div>
      <div className="environment-intro__tab-panel" hidden={active !== 2}><EnvironmentStartup environmentName={environmentName} startupMarkdown={sections[2]} runtime={runtime} onAction={controlRuntime} busy={busy} error={busy ? "正在执行操作…" : actionError} floatingPreviewCount={floatingPreviewCount} onOpenFloatingPreview={onOpenFloatingPreview} /></div>
    </div>
  </div>;
}

export function DomainOverview({markdown}:{markdown:string}) {
  return <section className="domain-summary-content" aria-label="Domain 简介"><h4>简介</h4><MarkdownView markdown={markdown || "暂无简介"}/></section>;
}
