"use client";

import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { createPortal } from "react-dom";

type ModelOption = {
  model: string;
  displayName: string;
  description: string;
  reasoningEfforts: Array<{ effort: string; description: string }>;
  defaultReasoningEffort: string;
  isDefault: boolean;
};
type SettingsPayload = { models: ModelOption[]; configuration: { model: string; reasoningEffort: string } | null; isSaved: boolean; hasInvalidSavedConfiguration?: boolean; error?: string; failed?: Array<{ projectKey: string; taskId: string; reason: string }>; applied?: Array<{ projectKey: string; taskId: string }> };

export function ProjectAgentSettingsWindow({ onClose }: { onClose: () => void }) {
  const [settings, setSettings] = useState<SettingsPayload | null>(null);
  const [model, setModel] = useState("");
  const [effort, setEffort] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [applyFailures, setApplyFailures] = useState<Array<{ projectKey: string; taskId: string; reason: string }>>([]);
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null);
  const drag = useRef<{ pointerId: number; dx: number; dy: number } | null>(null);
  const selectedModel = useMemo(() => settings?.models.find(option => option.model === model) ?? null, [model, settings]);
  const selectedEffort = selectedModel?.reasoningEfforts.find(option => option.effort === effort);

  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/project/agent?settings=1", { cache: "no-store", signal: controller.signal })
      .then(async response => {
        const body = await response.json() as SettingsPayload;
        if (!response.ok) throw new Error(body.error || "读取 Agent 配置失败");
        setSettings(body);
        setModel(body.configuration?.model ?? "");
        setEffort(body.configuration?.reasoningEffort ?? "");
      })
      .catch(caught => { if (!controller.signal.aborted) setError(caught instanceof Error ? caught.message : "读取 Agent 配置失败"); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, []);

  const close = () => {
    const configuration = settings?.configuration;
    setModel(configuration?.model ?? "");
    setEffort(configuration?.reasoningEffort ?? "");
    onClose();
  };

  const save = async () => {
    if (!selectedModel || !selectedEffort) return;
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/project/agent", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ model, reasoningEffort: effort }),
      });
      const body = await response.json() as SettingsPayload;
      if (!response.ok || !body.configuration) throw new Error(body.error || "保存 Agent 配置失败");
      setSettings(current => current ? { ...current, configuration: body.configuration!, isSaved: body.isSaved !== false, hasInvalidSavedConfiguration: false } : current);
      setApplyFailures(body.failed ?? []);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "保存 Agent 配置失败");
    } finally {
      setSaving(false);
    }
  };

  const beginDrag = (event: ReactPointerEvent<HTMLElement>) => {
    if ((event.target as HTMLElement).closest("button")) return;
    const rect = event.currentTarget.parentElement?.getBoundingClientRect();
    if (!rect) return;
    drag.current = { pointerId: event.pointerId, dx: event.clientX - rect.left, dy: event.clientY - rect.top };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };
  const moveDrag = (event: ReactPointerEvent<HTMLElement>) => {
    if (!drag.current || drag.current.pointerId !== event.pointerId) return;
    const width = event.currentTarget.parentElement?.getBoundingClientRect().width ?? 440;
    const height = event.currentTarget.parentElement?.getBoundingClientRect().height ?? 420;
    setPosition({
      left: Math.max(8, Math.min(window.innerWidth - width - 8, event.clientX - drag.current.dx)),
      top: Math.max(8, Math.min(window.innerHeight - height - 8, event.clientY - drag.current.dy)),
    });
  };
  const endDrag = () => { drag.current = null; };

  if (typeof document === "undefined") return null;
  return createPortal(<section
    className="project-agent-settings-window"
    role="dialog"
    aria-modal="false"
    aria-labelledby="project-agent-settings-title"
    style={position ? { left: position.left, top: position.top, right: "auto", transform: "none" } : undefined}
  >
    <header className="project-agent-settings-window__header" onPointerDown={beginDrag} onPointerMove={moveDrag} onPointerUp={endDrag} onPointerCancel={endDrag}>
      <div><h2 id="project-agent-settings-title">Agent 配置</h2><p>适用于所有项目 Agent</p></div>
      <button type="button" className="project-agent-settings-window__close" onClick={close} aria-label="关闭 Agent 配置">×</button>
    </header>
    <div className="project-agent-settings-window__body">
      {loading ? <p role="status">正在读取本机 Codex 模型…</p> : null}
      {!loading && !settings?.models.length ? <p role="status">当前 app-server 没有可用模型。</p> : null}
      {settings?.hasInvalidSavedConfiguration ? <p className="project-agent-settings-window__notice" role="status">已保存的配置已不在当前 app-server 选项中，请重新选择并保存。</p> : null}
      {settings?.models.length ? <>
        <label className="project-agent-settings-window__field">模型
          <select value={model} onChange={event => {
            const nextModel = settings.models.find(option => option.model === event.currentTarget.value);
            setModel(nextModel?.model ?? "");
            setEffort(nextModel?.defaultReasoningEffort ?? "");
          }}>
            {settings.models.map(option => <option key={option.model} value={option.model}>{option.displayName}{option.isDefault ? " · 默认" : ""}</option>)}
          </select>
        </label>
        {selectedModel ? <p className="project-agent-settings-window__description">{selectedModel.description || "此模型未提供简介。"}</p> : null}
        <label className="project-agent-settings-window__field">推理强度
          <select value={effort} onChange={event => setEffort(event.currentTarget.value)} disabled={!selectedModel}>
            {selectedModel?.reasoningEfforts.map(option => <option key={option.effort} value={option.effort}>{option.effort}{option.effort === selectedModel.defaultReasoningEffort ? " · 推荐" : ""}</option>)}
          </select>
        </label>
        {selectedEffort?.description ? <p className="project-agent-settings-window__description">{selectedEffort.description}</p> : null}
        <p className="project-agent-settings-window__state" role="status">{settings.isSaved && settings.configuration?.model === model && settings.configuration.reasoningEffort === effort ? "全局配置已保存" : "当前为推荐值或尚未保存的修改"}</p>
      </> : null}
      {applyFailures.length ? <div className="project-agent-settings-window__notice" role="alert">
        <p>全局配置已保存，但以下项目的现有 Agent thread 尚未应用；下次恢复或发送前会重试：</p>
        <ul>{applyFailures.map(item => <li key={`${item.projectKey}:${item.taskId}`}><strong>{item.projectKey} · {item.taskId}</strong>：{item.reason}</li>)}</ul>
      </div> : null}
      {error ? <p className="project-agent-settings-window__error" role="alert">{error}</p> : null}
    </div>
    <footer className="project-agent-settings-window__footer">
      <button type="button" onClick={close}>取消</button>
      <button type="button" className="is-primary" disabled={loading || saving || !selectedModel || !selectedEffort} onClick={() => void save()}>{saving ? "保存中…" : "保存配置"}</button>
    </footer>
  </section>, document.body);
}
