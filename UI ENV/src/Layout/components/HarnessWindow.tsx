"use client";

import { Fragment, useCallback, useEffect, useRef, useState, type FormEvent, type PointerEvent } from "react";

type Model = { model: string; displayName: string; description?: string; defaultReasoningEffort?: string | null; supportedReasoningEfforts?: Array<{ reasoningEffort: string; description: string }> };
type Provider = "codex" | "cursor" | "local";
type Conversation = { id: string; title: string; provider: Provider; model: string; createdAt: string; updatedAt: string };
type Message = { role: "user" | "assistant"; content: string; turnId?: string; provider?: Provider };
type ConversationActivity = { id: string; createdAt: string; turnId?: string; kind: string; event: string; text?: string; bytes?: number; utf8Hex?: string; details?: Record<string, unknown> };
type ApprovalQuestion = { header?: string; question?: string };
type ApprovalParams = {
  reason?: string;
  message?: string;
  command?: string;
  cwd?: string;
  grantRoot?: string;
  questions?: ApprovalQuestion[];
  requestedSchema?: unknown;
  [key: string]: unknown;
};
type ApprovalRequest = { requestId: string; method: string; params: ApprovalParams; canAccept: boolean };
type ProviderConfig = { baseUrl: string; apiKey?: string };
type UsageWindowView = { usedPercent: number | null; remainingPercent: number | null; windowDurationMins: number | null; resetsAt: string | null };
type CodexUsageView = { status: "available" | "unavailable"; reason?: string; primary: UsageWindowView | null; secondary: UsageWindowView | null };
type CursorUsageView = { status: "unavailable"; reason: string };
type HarnessUsageView = { codex: CodexUsageView; cursor: CursorUsageView };
type ApiResponse = { error?: string; conversations?: Conversation[]; conversation?: Conversation; messages?: Message[]; activity?: ConversationActivity[]; models?: Model[]; login?: { authUrl?: string; verificationUrl?: string; userCode?: string }; codex?: { available: boolean; authenticated: boolean }; cursor?: { available: boolean; authenticated: boolean }; local?: { configured: boolean; config?: { baseUrl: string } | null }; usage?: HarnessUsageView };

export function formatUsageWindow(window: UsageWindowView | null, label: string) {
  if (!window) return `${label}：暂无数据`;
  const used = window.usedPercent === null ? "—" : `${Math.round(window.usedPercent)}%`;
  const remaining = window.remainingPercent === null ? "—" : `${Math.round(window.remainingPercent)}%`;
  const minutes = window.windowDurationMins;
  const duration = minutes === null ? "—"
    : minutes % 10080 === 0 ? `${minutes / 10080} 周`
      : minutes % 1440 === 0 ? `${minutes / 1440} 天`
        : minutes % 60 === 0 ? `${minutes / 60} 小时`
          : `${minutes} 分钟`;
  const resets = window.resetsAt ? new Date(window.resetsAt).toLocaleString("zh-CN", { hour12: false }) : "—";
  return `${label}：已用 ${used} · 剩余 ${remaining} · 窗口 ${duration} · 重置 ${resets}`;
}

export function processStepsForTurn(records: ConversationActivity[]) {
  const steps = new Map<string, ConversationActivity>();
  const summaries = new Map<string, Map<number, string>>();
  for (const record of records) {
    if (record.kind === "reasoning-summary") {
      const details = record.details || {};
      const itemId = typeof details.itemId === "string" ? details.itemId : "legacy";
      const parts = summaries.get(itemId) || new Map<number, string>();
      if (Array.isArray(details.summary)) {
        if (itemId === "legacy") summaries.clear();
        parts.clear();
        details.summary.forEach((part, index) => {
          const text = typeof part === "string" ? part : part && typeof part === "object" && "text" in part && typeof part.text === "string" ? part.text : "";
          if (text) parts.set(index, text);
        });
        summaries.set(itemId, parts);
      } else if (typeof record.text === "string") {
        const summaryIndex = typeof details.summaryIndex === "number" ? details.summaryIndex : 0;
        parts.set(summaryIndex, (parts.get(summaryIndex) || "") + record.text);
        summaries.set(itemId, parts);
      }
      continue;
    }
    if (record.kind !== "tool" && record.kind !== "approval") continue;
    const details = record.details || {};
    const key = `${record.kind}:${String(details.itemId || details.requestId || record.event)}`;
    steps.set(key, record);
  }
  const summary = [...summaries.values()].map((parts) => [...parts.entries()].sort(([left], [right]) => left - right).map(([, text]) => text).filter(Boolean).join("\n")).filter(Boolean).join("\n\n");
  return [
    ...(summary ? [{ id: `summary-${records[0]?.turnId || "legacy"}`, event: "Codex 摘要", text: summary, details: {} }] : []),
    ...steps.values()
  ];
}

export function formatTurnDuration(records: ConversationActivity[], now = Date.now()) {
  const started = records.find((item) => item.details?.method === "turn/started");
  if (!started) {
    const durationMs = records.find((item) => typeof item.details?.durationMs === "number")?.details?.durationMs;
    if (typeof durationMs !== "number") return "";
    const seconds = Math.max(0, Math.floor(durationMs / 1000));
    const minutes = Math.floor(seconds / 60);
    return minutes ? `用时 ${minutes}分 ${seconds % 60}秒` : `用时 ${seconds}秒`;
  }
  const completed = records.find((item) => item.details?.method === "turn/completed");
  const seconds = Math.max(0, Math.floor(((completed ? Date.parse(completed.createdAt) : now) - Date.parse(started.createdAt)) / 1000));
  const minutes = Math.floor(seconds / 60);
  return minutes ? `用时 ${minutes}分 ${seconds % 60}秒` : `用时 ${seconds}秒`;
}

function restoreMessageTurns(messages: Message[]) {
  let currentTurn = "";
  return messages.map((message, index) => {
    if (message.turnId) currentTurn = message.turnId;
    else if (message.role === "user") currentTurn = `restored-turn-${index}`;
    return { ...message, turnId: message.turnId || currentTurn || `restored-turn-${index}` };
  });
}

async function api(url: string, init?: RequestInit): Promise<ApiResponse> {
  const response = await fetch(url, { cache: "no-store", ...init });
  const value = await response.json() as ApiResponse;
  if (!response.ok) throw new Error(value.error || "Harness 请求失败");
  return value;
}

export function modelSelectOptions(models: Model[], provider: Provider) {
  if (!models.length) return [<option key={`empty-model-${provider}`} value="">{provider === "codex" ? "请登录 Codex" : provider === "cursor" ? "Cursor CLI 不可用或未登录" : "请先连接本地模型"}</option>];
  return models.map((item) => <option key={item.model} value={item.model}>{item.displayName}</option>);
}

export function HarnessWindow({ onClose }: { onClose: () => void }) {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [activity, setActivity] = useState<ConversationActivity[]>([]);
  const [approvalRequest, setApprovalRequest] = useState<ApprovalRequest | null>(null);
  const [approvalAnswer, setApprovalAnswer] = useState("");
  const [approvalBusy, setApprovalBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [provider, setProvider] = useState<Provider>("codex");
  const [models, setModels] = useState<Model[]>([]);
  const [model, setModel] = useState("");
  const [configuration, setConfiguration] = useState("");
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [codexStatus, setCodexStatus] = useState(false);
  const [cursorStatus, setCursorStatus] = useState({ available: false, authenticated: false });
  const [loginInfo, setLoginInfo] = useState<{ url: string; code?: string } | null>(null);
  const [localConfig, setLocalConfig] = useState<ProviderConfig>({ baseUrl: "http://127.0.0.1:11434/v1" });
  const [localConfigured, setLocalConfigured] = useState(false);
  const [usage, setUsage] = useState<HarnessUsageView | null>(null);
  const [usageLoading, setUsageLoading] = useState(false);
  const [usageError, setUsageError] = useState("");
  const [usageRefreshedAt, setUsageRefreshedAt] = useState<string | null>(null);
  const [windowPosition, setWindowPosition] = useState<{ left: number; top: number } | null>(null);
  const [windowSize, setWindowSize] = useState<{ width: number; height: number } | null>(null);
  const windowRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; x: number; y: number; left: number; top: number; width: number; height: number; resize: boolean } | null>(null);

  const applyStatus = useCallback((value: ApiResponse) => {
    setCodexStatus(!!value.codex?.authenticated);
    setCursorStatus({ available: !!value.cursor?.available, authenticated: !!value.cursor?.authenticated });
    setLocalConfigured(!!value.local?.configured);
    if (value.local?.config) setLocalConfig((current) => ({ ...current, ...value.local!.config }));
  }, []);
  const refreshConversations = useCallback(async () => {
    const value = await api("/api/harness?action=conversations");
    setConversations(value.conversations || []);
  }, []);
  const refreshStatus = useCallback(async () => {
    applyStatus(await api("/api/harness?action=assistant"));
  }, [applyStatus]);
  const refreshUsage = useCallback(async () => {
    setUsageLoading(true);
    setUsageError("");
    try {
      const value = await api("/api/harness?action=usage");
      if (!value.usage) throw new Error("Harness 未返回用量");
      setUsage(value.usage);
      setUsageRefreshedAt(new Date().toISOString());
    } catch (failure) {
      setUsageError(failure instanceof Error ? failure.message : "读取用量失败");
    } finally {
      setUsageLoading(false);
    }
  }, []);
  const applyModels = useCallback((result: ApiResponse) => {
    const items = result.models || [];
    setModels(items);
    setModel((current) => items.some((item) => item.model === current) ? current : items[0]?.model || "");
  }, []);
  const refreshModels = useCallback(async (selection: Provider) => {
    const result = await api(`/api/harness?action=models&provider=${selection}`);
    applyModels(result);
  }, [applyModels]);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([api("/api/harness?action=conversations"), api("/api/harness?action=assistant")])
      .then(([conversationValue, statusValue]) => {
        if (cancelled) return;
        setConversations(conversationValue.conversations || []);
        applyStatus(statusValue);
      })
      .catch((failure: unknown) => {
        if (!cancelled) setError(failure instanceof Error ? failure.message : "无法连接 Harness");
      });
    return () => { cancelled = true; };
  }, [applyStatus]);
  useEffect(() => {
    let cancelled = false;
    void api(`/api/harness?action=models&provider=${provider}`)
      .then((result) => { if (!cancelled) applyModels(result); })
      .catch((failure: unknown) => {
        if (cancelled) return;
        setModels([]);
        setModel("");
        setError(failure instanceof Error ? failure.message : "无法读取模型列表");
      });
    return () => { cancelled = true; };
  }, [provider, applyModels]);
  useEffect(() => { const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); }; window.addEventListener("keydown", onKey); return () => window.removeEventListener("keydown", onKey); }, [onClose]);
  useEffect(() => {
    if (!settingsOpen) return;
    let cancelled = false;
    void (async () => {
      setUsageLoading(true);
      setUsageError("");
      try {
        const value = await api("/api/harness?action=usage");
        if (cancelled) return;
        if (!value.usage) throw new Error("Harness 未返回用量");
        setUsage(value.usage);
        setUsageRefreshedAt(new Date().toISOString());
      } catch (failure) {
        if (!cancelled) setUsageError(failure instanceof Error ? failure.message : "读取用量失败");
      } finally {
        if (!cancelled) setUsageLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [settingsOpen]);

  const openConversation = async (id: string) => {
    try {
      const value = await api(`/api/harness?action=conversation&id=${encodeURIComponent(id)}`);
      setActiveId(id); setMessages(restoreMessageTurns(value.messages || [])); setActivity(value.activity || []); setApprovalRequest(null); setApprovalAnswer(""); setProgress(""); setProvider(value.conversation?.provider || "codex"); setModel(value.conversation?.model || ""); setError("");
    } catch (failure) { setError(failure instanceof Error ? failure.message : "读取对话失败"); }
  };
  const newConversation = () => { if (busy) return; setActiveId(""); setMessages([]); setActivity([]); setApprovalRequest(null); setApprovalAnswer(""); setProgress(""); setDraft(""); setError(""); };
  const resolveApproval = async (decision: "accept" | "decline") => {
    if (!approvalRequest || approvalBusy) return;
    setApprovalBusy(true);
    try { await api("/api/harness", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "approval", requestId: approvalRequest.requestId, decision, answer: approvalAnswer }) }); setApprovalRequest(null); setApprovalAnswer(""); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "处理 Codex 确认请求失败"); }
    finally { setApprovalBusy(false); }
  };
  const send = async (event: FormEvent) => {
    event.preventDefault();
    const text = draft.trim(); if (!text || busy || !model) return;
    setDraft(""); setError(""); setProgress(provider === "codex" ? "正在连接 Codex…" : provider === "cursor" ? "正在连接 Cursor CLI…" : "正在连接本地模型…"); setBusy(true);
    const id = activeId || crypto.randomUUID();
    const turnId = crypto.randomUUID();
    setActiveId(id);
    setMessages((current) => [...current, { role: "user", content: text, turnId }, { role: "assistant", content: "", turnId }]);
    try {
      const response = await fetch("/api/harness", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "chat", conversationId: id, turnId, message: text, provider, model, configuration }) });
      if (!response.ok || !response.body) { const value = await response.json() as ApiResponse; throw new Error(value.error || "聊天请求失败"); }
      const reader = response.body.getReader(); const decoder = new TextDecoder(); let buffer = "";
      while (true) {
        const { value, done } = await reader.read(); buffer += decoder.decode(value || new Uint8Array(), { stream: !done });
        const records = buffer.split("\n"); buffer = records.pop() || "";
        for (const record of records) {
          if (!record.startsWith("data:")) continue;
          const packet = JSON.parse(record.slice(5).trim()) as { type?: string; text?: string; error?: string; conversation?: Conversation; label?: string; activity?: ConversationActivity; request?: ApprovalRequest };
          if (packet.type === "delta") setMessages((current) => current.map((item, index) => index === current.length - 1 ? { ...item, content: item.content + (packet.text || "") } : item));
          if (packet.type === "activity" && packet.activity) setActivity((current) => [...current, packet.activity!].slice(-1000));
          if (packet.type === "approval-request" && packet.request) { setApprovalRequest(packet.request); setApprovalAnswer(""); }
          if (packet.type === "approval-resolved") { setApprovalRequest(null); setApprovalAnswer(""); }
          if (packet.type === "progress") setProgress(packet.label || "Codex 正在处理…");
          if (packet.type === "conversation" && packet.conversation) setConversations((current) => [packet.conversation!, ...current.filter((item) => item.id !== packet.conversation!.id)]);
          if (packet.type === "error") throw new Error(packet.error || "聊天请求失败");
        }
        if (done) break;
      }
      await refreshConversations();
    } catch (failure) { setError(failure instanceof Error ? failure.message : "聊天请求失败"); }
    finally { setBusy(false); setProgress(""); }
  };
  const saveLocal = async (event: FormEvent) => {
    event.preventDefault();
    try { await api("/api/harness", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "local-save", config: localConfig }) }); setLocalConfigured(true); await refreshModels("local"); setError(""); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "保存本地模型失败"); }
  };
  const loginCodex = async () => {
    try {
      const value = await api("/api/harness", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "codex-login" }) });
      const url = value.login?.authUrl || value.login?.verificationUrl;
      setLoginInfo(url ? { url, code: value.login?.userCode } : null);
      setError(url ? "请完成 Codex 登录，然后刷新模型状态。" : "已启动 Codex 登录流程，请完成登录后刷新状态。");
    }
    catch (failure) { setError(failure instanceof Error ? failure.message : "Codex 登录失败"); }
  };

  const startMove = (event: PointerEvent<HTMLElement>, resize = false) => {
    if (event.button !== 0 || (!resize && (event.target as HTMLElement).closest("button, input, textarea, select, a"))) return;
    const rect = windowRef.current?.getBoundingClientRect(); if (!rect) return;
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, left: rect.left, top: rect.top, width: rect.width, height: rect.height, resize };
    setWindowPosition({ left: rect.left, top: rect.top }); setWindowSize({ width: rect.width, height: rect.height });
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const move = (event: PointerEvent<HTMLElement>) => {
    const value = drag.current; if (!value || value.id !== event.pointerId) return;
    if (value.resize) setWindowSize({ width: Math.min(window.innerWidth - 24, Math.max(560, value.width + event.clientX - value.x)), height: Math.min(window.innerHeight - 24, Math.max(400, value.height + event.clientY - value.y)) });
    else setWindowPosition({ left: Math.max(0, Math.min(window.innerWidth - 120, value.left + event.clientX - value.x)), top: Math.max(0, Math.min(window.innerHeight - 60, value.top + event.clientY - value.y)) });
  };
  const stopMove = (event: PointerEvent<HTMLElement>) => { if (drag.current?.id === event.pointerId) drag.current = null; };

  return <div className="harness-window-backdrop" onPointerDown={(event) => { if (event.target === event.currentTarget && !busy) onClose(); }}>
    <section ref={windowRef} className="harness-window" role="dialog" aria-modal="false" aria-label="Harness 聊天" style={{ ...(windowPosition ? { left: windowPosition.left, top: windowPosition.top, transform: "none" } : {}), ...(windowSize ? { width: windowSize.width, height: windowSize.height } : {}) }}>
      <header className="harness-window__header" onPointerDown={(event) => startMove(event)} onPointerMove={move} onPointerUp={stopMove} onPointerCancel={stopMove}>
        <div className="harness-window__brand"><span>H</span><strong>Harness Chat</strong><small>独立聊天环境</small></div>
        <div className="harness-window__header-actions"><button type="button" aria-label="设置" title="模型连接设置" onClick={() => setSettingsOpen((value) => !value)}>⚙</button><button type="button" aria-label="关闭 Harness" title="关闭" onClick={onClose}>×</button></div>
      </header>
      <div className="harness-window__body">
        <aside className="harness-window__sidebar"><button type="button" className="harness-window__new" onClick={newConversation}>＋ 新对话</button><div className="harness-window__conversations">{conversations.map((item) => <button type="button" key={item.id} className={item.id === activeId ? "is-active" : ""} onClick={() => void openConversation(item.id)}><strong>{item.title || "新对话"}</strong><small>{new Date(item.updatedAt).toLocaleString("zh-CN", { hour12: false })}</small></button>)}</div></aside>
        <main className="harness-window__chat">
          {settingsOpen ? <section className="harness-window__settings" aria-label="模型连接设置">
            <header className="harness-window__settings-header"><h2>模型连接</h2><p>连接状态、用量与本地 API 分区展示；现有登录、刷新与保存操作保持不变。</p></header>
            <div className="harness-window__settings-grid">
              <article className="harness-window__settings-card">
                <div className="harness-window__settings-card-head"><h3>连接状态</h3><button type="button" onClick={() => void refreshStatus()}>刷新连接</button></div>
                <div className="harness-window__settings-rows">
                  <div><span>Codex</span><strong>{codexStatus ? "已连接" : "未登录"}</strong><button type="button" onClick={() => void loginCodex()}>{codexStatus ? "重新登录" : "登录 Codex"}</button></div>
                  <div><span>Cursor CLI</span><strong>{!cursorStatus.available ? "未找到 CLI" : cursorStatus.authenticated ? "已连接" : "未登录"}</strong><small>{!cursorStatus.available ? <>可设 <code>ALPHA_HARNESS_CURSOR_BIN</code></> : cursorStatus.authenticated ? "沿用本机 CLI" : <>终端运行 <code>agent login</code></>}</small></div>
                </div>
                {loginInfo ? <p className="harness-window__settings-login">登录地址：<a href={loginInfo.url} target="_blank" rel="noreferrer">{loginInfo.url}</a>{loginInfo.code ? `；验证码：${loginInfo.code}` : ""}</p> : null}
              </article>
              <article className="harness-window__settings-card">
                <div className="harness-window__settings-card-head">
                  <h3>用量</h3>
                  <button type="button" disabled={usageLoading} onClick={() => void refreshUsage()}>{usageLoading ? "刷新中…" : "刷新用量"}</button>
                </div>
                {usageLoading && !usage ? <p className="harness-window__settings-muted" role="status">正在读取用量…</p> : null}
                {usageError ? <p className="harness-window__settings-error" role="alert">用量读取失败：{usageError}</p> : null}
                {usage ? <>
                  <div className="harness-window__settings-usage">
                    <p><strong>Codex</strong>{usage.codex.status === "available" ? "可用" : "不可用"}</p>
                    {usage.codex.status === "unavailable" ? <small>{usage.codex.reason || "用量不可用"}</small> : <>
                      <small>{formatUsageWindow(usage.codex.primary, "主窗口")}</small>
                      <small>{formatUsageWindow(usage.codex.secondary, "次窗口")}</small>
                    </>}
                    <p><strong>Cursor CLI</strong>不可读额度</p>
                    <small>{usage.cursor.reason}</small>
                  </div>
                  {usageRefreshedAt ? <small className="harness-window__settings-muted">最近刷新：{new Date(usageRefreshedAt).toLocaleString("zh-CN", { hour12: false })}</small> : null}
                </> : null}
              </article>
              <article className="harness-window__settings-card harness-window__settings-card--wide">
                <div className="harness-window__settings-card-head"><h3>本地 API</h3>{localConfigured ? <span className="harness-window__settings-badge">已连接</span> : <span className="harness-window__settings-badge">未配置</span>}</div>
                <p className="harness-window__settings-muted">OpenAI 兼容 Base URL 与可选 API Key 仅保存在本机；保存后读取模型列表，再在对话中选择模型。</p>
                <form onSubmit={(event) => void saveLocal(event)}>
                  <label>OpenAI 兼容 API Base URL<input type="url" value={localConfig.baseUrl} onChange={(event) => setLocalConfig((current) => ({ ...current, baseUrl: event.target.value }))} placeholder="https://api.example.com/v1" required /></label>
                  <label>API Key（可选）<input type="password" value={localConfig.apiKey || ""} onChange={(event) => setLocalConfig((current) => ({ ...current, apiKey: event.target.value }))} autoComplete="new-password" /></label>
                  <button type="submit">保存并读取模型列表</button>
                </form>
              </article>
            </div>
          </section> : <>
            <div className="harness-window__model-row"><label>模型来源<select value={provider} onChange={(event) => setProvider(event.target.value as Provider)}><option value="codex">Codex</option><option value="cursor">Cursor CLI</option><option value="local">本地模型</option></select></label><label>模型<select value={model} onChange={(event) => setModel(event.target.value)}>{modelSelectOptions(models, provider)}</select></label>{provider === "codex" && models.find((item) => item.model === model)?.supportedReasoningEfforts?.length ? <label>推理<select value={configuration} onChange={(event) => setConfiguration(event.target.value)}>{models.find((item) => item.model === model)?.supportedReasoningEfforts?.map((item) => <option key={item.reasoningEffort} value={item.reasoningEffort}>{item.reasoningEffort}</option>)}</select></label> : null}<button type="button" aria-label="刷新模型" onClick={() => void refreshModels(provider)}>↻</button></div>
            <div className="harness-window__messages">{messages.length ? messages.map((item, index) => {
              const lastAssistant = [...messages].reverse().find((message) => message.role === "assistant")?.turnId;
              const turnRecords = item.role === "assistant" ? activity.filter((record) => record.turnId === item.turnId || (!record.turnId && item.turnId === lastAssistant)) : [];
              const steps = processStepsForTurn(turnRecords);
              const duration = formatTurnDuration(turnRecords);
              const isCurrentTurn = busy && index === messages.length - 1;
              return <Fragment key={`${item.turnId || index}:${item.role}`}>
                {item.role === "assistant" && turnRecords.length ? <details className="harness-window__turn-process"><summary><span>{duration || (isCurrentTurn ? "正在处理" : "查看过程")}</span><small>{steps.length ? `${steps.length} 个步骤` : "过程"}</small></summary><div className="harness-window__turn-steps">{steps.map((step) => <details key={step.id} className="harness-window__turn-step"><summary>{step.event}</summary>{step.text ? <p>{step.text}</p> : null}{step.details && Object.keys(step.details).length ? <pre>{JSON.stringify(step.details, null, 2)}</pre> : null}</details>)}</div></details> : null}
                <article className={`harness-window__message harness-window__message--${item.role}`}><small>{item.role === "user" ? "你" : item.provider === "codex" ? "Codex" : item.provider === "cursor" ? "Cursor CLI" : item.provider === "local" ? "本地模型" : provider === "cursor" ? "Cursor CLI" : provider === "local" ? "本地模型" : "Codex"}</small><p>{item.content || (busy ? "正在生成回答…" : "")}</p></article>
              </Fragment>;
            }) : <div className="harness-window__empty"><strong>开始一段新对话</strong><p>Codex 和 Cursor CLI 会沿用各自本机 CLI 配置中的 Agent 工具；本地 OpenAI 兼容模型用于普通聊天。</p></div>}
              {progress ? <small className="harness-window__progress" role="status">{progress}</small> : null}
            </div>
            <form className="harness-window__composer" onSubmit={(event) => void send(event)}><textarea aria-label="聊天消息" value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="输入消息…" disabled={busy} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); event.currentTarget.form?.requestSubmit(); } }} /><button type="submit" disabled={busy || !model || !draft.trim()}>{busy ? "发送中…" : "发送"}</button></form>
          </>}
          {approvalRequest ? <section className="harness-window__approval" role="alert"><strong>Codex 请求操作确认</strong>{approvalRequest.params.reason ? <p>{approvalRequest.params.reason}</p> : null}{approvalRequest.params.message ? <p>{approvalRequest.params.message}</p> : null}{approvalRequest.params.command ? <><pre>{approvalRequest.params.command}</pre><small>工作目录：{approvalRequest.params.cwd || "未提供"}</small></> : null}{approvalRequest.params.grantRoot ? <p>请求写入权限：{approvalRequest.params.grantRoot}</p> : null}{approvalRequest.params.questions?.length ? <><p>{approvalRequest.params.questions.map((question) => [question.header, question.question].filter(Boolean).join("：")).join("\n")}</p><textarea aria-label="Codex 请求的补充信息" value={approvalAnswer} onChange={(event) => setApprovalAnswer(event.target.value)} /></> : null}{approvalRequest.method === "mcpServer/elicitation/request" ? <><p>MCP 请求的字段：{JSON.stringify(approvalRequest.params.requestedSchema || {})}</p><textarea aria-label="MCP 交互响应 JSON" value={approvalAnswer || "{}"} onChange={(event) => setApprovalAnswer(event.target.value)} /></> : null}<details><summary>请求详情</summary><pre>{JSON.stringify({ method: approvalRequest.method, params: approvalRequest.params }, null, 2)}</pre></details><div>{approvalRequest.canAccept ? <button type="button" disabled={approvalBusy} onClick={() => void resolveApproval("accept")}>允许</button> : <small>此类交互目前不能在 Harness 中填写，将由你拒绝或在 Codex 客户端处理。</small>}<button type="button" disabled={approvalBusy} onClick={() => void resolveApproval("decline")}>拒绝</button></div></section> : null}
          {error ? <p className="harness-window__error" role="alert">{error}</p> : null}
        </main>
      </div>
      <button type="button" className="harness-window__resize" aria-label="调整 Harness 浮窗大小" onPointerDown={(event) => startMove(event, true)} onPointerMove={move} onPointerUp={stopMove} onPointerCancel={stopMove} />
    </section>
  </div>;
}
