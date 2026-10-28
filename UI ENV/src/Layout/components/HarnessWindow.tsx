"use client";

import { Fragment, useCallback, useEffect, useRef, useState, type FormEvent, type PointerEvent } from "react";
import { MarkdownView } from "@/Documents/components/MarkdownView";
import { HarnessTicketsPanel } from "./HarnessTicketsPanel";
import { HarnessAspectReviewPanel } from "./HarnessAspectReviewPanel";

type Model = { model: string; displayName: string; description?: string; defaultReasoningEffort?: string; supportedReasoningEfforts?: Array<{ effort: string; description?: string }> };
type HarnessRole = { id: string; name: string; description: string; provider: "local" | "codex"; model: string; configuration?: string; allowedTools?: string[]; rolePrompt: string; createdAt: string; updatedAt: string };
type Conversation = { id: string; title: string; provider: string; model: string; roleId?: string; roleSnapshot?: HarnessRole; activeTurnId?: string; createdAt: string; updatedAt: string };
type Message = { role: "user" | "assistant"; content: string; turnId?: string; provider?: string };
type ConversationActivity = { id: string; createdAt: string; turnId?: string; kind: string; event: string; text?: string; bytes?: number; utf8Hex?: string; details?: Record<string, unknown> };
type CodexApproval = {
  requestId: string;
  method: string;
  params: Record<string, unknown> & {
    reason?: string;
    message?: string;
    command?: string;
    cwd?: string;
    grantRoot?: string;
    questions?: Array<{ header?: string; question?: string }>;
    requestedSchema?: unknown;
  };
  canAccept: boolean;
};
type ProviderConfig = { baseUrl: string; apiKey?: string };
type ProjectTool = { name: string; description: string };
type ApiResponse = { error?: string; conversations?: Conversation[]; conversation?: Conversation; roles?: HarnessRole[]; role?: HarnessRole; messages?: Message[]; activity?: ConversationActivity[]; models?: Model[]; tools?: ProjectTool[]; login?: { authUrl?: string; verificationUrl?: string; userCode?: string }; codex?: { available: boolean; authenticated: boolean }; local?: { configured: boolean; config?: { baseUrl: string } | null } };

export function processStepsForTurn(records: ConversationActivity[]) {
  const steps = new Map<string, ConversationActivity>();
  for (const record of records) {
    const details = record.details || {};
    if (record.kind === "reasoning-summary") {
      const identity = details.itemId || details.summaryIndex || record.id;
      const key = `reasoning-summary:${String(identity)}`;
      const previous = steps.get(key);
      const finalSummary = Array.isArray(details.summary) ? details.summary.join("\n") : typeof details.summary === "string" ? details.summary : "";
      const text = finalSummary || `${previous?.text || ""}${record.text || ""}`;
      steps.set(key, {
        ...record,
        event: "推理摘要",
        text,
        details: { itemId: identity },
      });
      continue;
    }
    if (record.kind !== "tool") continue;
    const identity = details.callId || details.itemId || details.requestId || record.id;
    const key = `tool:${String(identity)}`;
    steps.set(key, record);
  }
  return [...steps.values()];
}

export function formatTurnDuration(records: ConversationActivity[], now = Date.now()) {
  const started = records.find((item) => item.event === "本轮开始" || item.details?.method === "turn/started");
  if (!started) {
    const durationMs = records.find((item) => typeof item.details?.durationMs === "number")?.details?.durationMs;
    if (typeof durationMs !== "number") return "";
    const seconds = Math.max(0, Math.floor(durationMs / 1000));
    const minutes = Math.floor(seconds / 60);
    return minutes ? `用时 ${minutes}分 ${seconds % 60}秒` : `用时 ${seconds}秒`;
  }
  const completed = records.find((item) => item.event === "本轮完成" || item.details?.method === "turn/completed");
  const startedAt = String(started.details?.startedAt || started.createdAt);
  const completedAt = String(completed?.details?.completedAt || completed?.createdAt || "");
  const seconds = Math.max(0, Math.floor(((completedAt ? Date.parse(completedAt) : now) - Date.parse(startedAt)) / 1000));
  const minutes = Math.floor(seconds / 60);
  return minutes ? `用时 ${minutes}分 ${seconds % 60}秒` : `用时 ${seconds}秒`;
}

function formatCompletedAt(value: unknown) {
  if (typeof value !== "string" || !value) return "尚未完成";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "时间未知" : date.toLocaleString("zh-CN", { hour12: false });
}

function formatTokenUsage(value: unknown) {
  if (!value || typeof value !== "object") return "未提供";
  const usage = value as Record<string, unknown>;
  const total = usage.totalTokens;
  const input = usage.inputTokens;
  const output = usage.outputTokens;
  if (typeof total === "number") return `${total.toLocaleString()}（输入 ${typeof input === "number" ? input.toLocaleString() : "?"} · 输出 ${typeof output === "number" ? output.toLocaleString() : "?"}）`;
  if (typeof input === "number" || typeof output === "number") return `输入 ${typeof input === "number" ? input.toLocaleString() : "?"} · 输出 ${typeof output === "number" ? output.toLocaleString() : "?"}`;
  return "未提供";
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

export function modelSelectOptions(models: Model[], provider: "local" | "codex" = "local") {
  if (!models.length) return [<option key={`empty-model-${provider}`} value="">{provider === "codex" ? "请登录 Codex 或刷新模型" : "请先配置本地模型"}</option>];
  return models.map((item) => <option key={item.model} value={item.model}>{item.displayName}</option>);
}

export function HarnessWindow({ onClose, projectName, ticketOpenRequest }: { onClose: () => void; projectName: string; ticketOpenRequest?: { ticketId: string; nonce: number } | null }) {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [collapsedMessages, setCollapsedMessages] = useState<Record<string, boolean>>({});
  const [activity, setActivity] = useState<ConversationActivity[]>([]);
  const [approvalRequest, setApprovalRequest] = useState<CodexApproval | null>(null);
  const [approvalAnswer, setApprovalAnswer] = useState("");
  const [approvalBusy, setApprovalBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [models, setModels] = useState<Model[]>([]);
  const [model, setModel] = useState("");
  const [projectTools, setProjectTools] = useState<ProjectTool[]>([]);
  const [roles, setRoles] = useState<HarnessRole[]>([]);
  const [selectedRoleId, setSelectedRoleId] = useState("");
  const [editingRoleId, setEditingRoleId] = useState("");
  const [roleName, setRoleName] = useState("");
  const [roleDescription, setRoleDescription] = useState("");
  const [rolePrompt, setRolePrompt] = useState("");
  const [roleProvider, setRoleProvider] = useState<"local" | "codex">("local");
  const [configuration, setConfiguration] = useState("");
  const [allowedTools, setAllowedTools] = useState<string[]>([]);
  const [toolSearch, setToolSearch] = useState("");
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [clockTick, setClockTick] = useState(0);
  const [error, setError] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [activeModule, setActiveModule] = useState<"chat" | "tickets" | "review">("chat");
  const [settingsPage, setSettingsPage] = useState<"roles" | "connections" | "local-api">("roles");
  const [localConfig, setLocalConfig] = useState<ProviderConfig>({ baseUrl: "http://127.0.0.1:11434/v1" });
  const [localConfigured, setLocalConfigured] = useState(false);
  const [codexStatus, setCodexStatus] = useState({ available: false, authenticated: false });
  const [codexLogin, setCodexLogin] = useState<{ authUrl?: string; userCode?: string } | null>(null);
  const [windowPosition, setWindowPosition] = useState<{ left: number; top: number } | null>(null);
  const [windowSize, setWindowSize] = useState<{ width: number; height: number } | null>(null);
  const windowRef = useRef<HTMLDivElement>(null);
  const activeConversationId = useRef("");
  const openConversationRef = useRef<(id: string) => Promise<void>>(async () => {});
  const drag = useRef<{ id: number; x: number; y: number; left: number; top: number; width: number; height: number; resize: boolean } | null>(null);

  useEffect(() => {
    if (ticketOpenRequest) { setSettingsOpen(false); setActiveModule("tickets"); }
  }, [ticketOpenRequest]);

  useEffect(() => {
    if (!busy) return;
    const timer = window.setInterval(() => setClockTick(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [busy]);

  const applyStatus = useCallback((value: ApiResponse) => {
    setLocalConfigured(!!value.local?.configured);
    setCodexStatus(value.codex || { available: false, authenticated: false });
    if (value.local?.config) setLocalConfig((current) => ({ ...current, ...value.local!.config }));
  }, []);
  const refreshConversations = useCallback(async () => {
    const value = await api("/api/harness?action=conversations");
    const items = value.conversations || [];
    setConversations(items);
    return items;
  }, []);
  const refreshRoles = useCallback(async () => {
    const value = await api("/api/harness?action=roles");
    setRoles(value.roles || []);
    setSelectedRoleId((current) => (value.roles || []).some((role) => role.id === current) ? current : (value.roles || [])[0]?.id || "");
  }, []);
  const refreshStatus = useCallback(async () => {
    applyStatus(await api("/api/harness?action=assistant"));
  }, [applyStatus]);
  const refreshProjectTools = useCallback(async () => {
    try {
      const result = await api("/api/harness?action=tools");
      setProjectTools(result.tools || []);
    } catch (failure) {
      setProjectTools([]);
      setError(failure instanceof Error ? failure.message : "无法读取项目工具清单");
    }
  }, []);
  const applyModels = useCallback((result: ApiResponse) => {
    const items = result.models || [];
    setModels(items);
    setModel((current) => items.some((item) => item.model === current) ? current : items[0]?.model || "");
  }, []);
  const refreshModels = useCallback(async (provider: "local" | "codex" = roleProvider) => {
    const result = await api(`/api/harness?action=models&provider=${provider}`);
    applyModels(result);
  }, [applyModels, roleProvider]);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([api("/api/harness?action=conversations"), api("/api/harness?action=assistant"), api("/api/harness?action=roles")])
      .then(([conversationValue, statusValue, roleValue]) => {
        if (cancelled) return;
        setConversations(conversationValue.conversations || []);
        const runningConversation = (conversationValue.conversations || []).find((item) => item.activeTurnId);
        if (runningConversation) {
          activeConversationId.current = runningConversation.id;
          setActiveId(runningConversation.id);
          void api(`/api/harness?action=conversation&id=${encodeURIComponent(runningConversation.id)}`)
            .then((value) => {
              if (cancelled || activeConversationId.current !== runningConversation.id) return;
              setMessages(restoreMessageTurns(value.messages || []));
              setActivity(value.activity || []);
              if (value.conversation?.roleId) setSelectedRoleId(value.conversation.roleId);
            })
            .catch((failure: unknown) => {
              if (!cancelled) setError(failure instanceof Error ? failure.message : "读取对话失败");
            });
        }
        setRoles(roleValue.roles || []);
        setSelectedRoleId(roleValue.roles?.[0]?.id || "");
        const firstRole = roleValue.roles?.[0];
        if (firstRole) {
          setEditingRoleId(firstRole.id);
          setRoleName(firstRole.name);
          setRoleDescription(firstRole.description);
          setRolePrompt(firstRole.rolePrompt);
          setRoleProvider(firstRole.provider || "local");
          setConfiguration(firstRole.configuration || "");
          setModel(firstRole.model);
          setAllowedTools(firstRole.allowedTools || []);
        }
        applyStatus(statusValue);
      })
      .catch((failure: unknown) => {
        if (!cancelled) setError(failure instanceof Error ? failure.message : "无法连接 Harness");
      });
    return () => { cancelled = true; };
  }, [applyStatus]);
  useEffect(() => {
    const timer = window.setTimeout(() => { void refreshProjectTools(); }, 0);
    return () => window.clearTimeout(timer);
  }, [refreshProjectTools]);
  useEffect(() => {
    const onProjectChanged = (event: Event) => {
      const detail = (event as CustomEvent<{ project?: string; paths?: string[] }>).detail;
      if (activeModule !== "chat" || detail?.project !== projectName) return;
      const changedId = detail.paths?.map((item) => item.match(/\.Alpha_Workspace\/harness\/conversations\/([0-9a-f-]{36})\.(?:json|jsonl)$/i)?.[1]).find(Boolean);
      if (!changedId && !detail.paths?.includes("*")) return;
      if (activeId && changedId && changedId !== activeId) return;
      if (activeId && !busy) {
        void api(`/api/harness?action=conversation&id=${encodeURIComponent(activeId)}`)
          .then((value) => {
            setMessages(restoreMessageTurns(value.messages || []));
            setActivity(value.activity || []);
            if (value.conversation?.roleId) setSelectedRoleId(value.conversation.roleId);
          })
          .catch(() => {});
      } else if (!activeId && !busy) {
        void refreshConversations().then((items) => {
          const latest = (changedId && items.find((item) => item.id === changedId)) || items.find((item) => item.activeTurnId);
          if (latest) void openConversationRef.current(latest.id);
        }).catch(() => {});
      }
    };
    window.addEventListener("alpha-workspace:project-changed", onProjectChanged);
    return () => window.removeEventListener("alpha-workspace:project-changed", onProjectChanged);
  }, [projectName, activeModule, activeId, busy, refreshConversations]);
  useEffect(() => {
    let cancelled = false;
    void api(`/api/harness?action=models&provider=${roleProvider}`)
      .then((result) => { if (!cancelled) applyModels(result); })
      .catch((failure: unknown) => {
        if (cancelled) return;
        setModels([]);
        setModel("");
        setError(failure instanceof Error ? failure.message : "无法读取模型列表");
      });
    return () => { cancelled = true; };
  }, [applyModels, roleProvider]);
  useEffect(() => { const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); }; window.addEventListener("keydown", onKey); return () => window.removeEventListener("keydown", onKey); }, [onClose]);

  const openConversation = useCallback(async (id: string) => {
    activeConversationId.current = id;
    setActiveId(id); setMessages([]); setActivity([]); setProgress("");
    try {
      const value = await api(`/api/harness?action=conversation&id=${encodeURIComponent(id)}`);
      if (activeConversationId.current !== id) return;
      setActiveId(id); setMessages(restoreMessageTurns(value.messages || [])); setActivity(value.activity || []); setProgress(""); setSelectedRoleId(value.conversation?.roleId || ""); setError("");
    } catch (failure) { if (activeConversationId.current === id) setError(failure instanceof Error ? failure.message : "读取对话失败"); }
  }, []);
  useEffect(() => { openConversationRef.current = openConversation; }, [openConversation]);
  const newConversation = () => { if (busy) return; activeConversationId.current = ""; setActiveId(""); setMessages([]); setActivity([]); setProgress(""); setDraft(""); setError(""); };
  const send = async (event: FormEvent) => {
    event.preventDefault();
    const activeConversation = conversations.find((item) => item.id === activeId);
    const roleId = activeConversation?.roleId || selectedRoleId;
    const role = activeConversation?.roleSnapshot || roles.find((item) => item.id === roleId);
    const text = draft.trim(); if (!text || busy || !role || role.provider !== "local" && role.provider !== "codex" || activeConversation?.provider && activeConversation.provider !== role.provider) { if (!role) setError("请先选择角色"); return; }
    setDraft(""); setError(""); setProgress(role.provider === "codex" ? "正在连接 Codex…" : "正在连接本地模型…"); setBusy(true);
    const id = activeId || crypto.randomUUID();
    const turnId = crypto.randomUUID();
    activeConversationId.current = id;
    setActiveId(id);
    setMessages((current) => [...current, { role: "user", content: text, turnId }, { role: "assistant", content: "", turnId }]);
    try {
      const response = await fetch("/api/harness", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "chat", conversationId: id, turnId, message: text, roleId: role.id }) });
      if (!response.ok || !response.body) { const value = await response.json() as ApiResponse; throw new Error(value.error || "聊天请求失败"); }
      const reader = response.body.getReader(); const decoder = new TextDecoder(); let buffer = "";
      while (true) {
        const { value, done } = await reader.read(); buffer += decoder.decode(value || new Uint8Array(), { stream: !done });
        const records = buffer.split("\n"); buffer = records.pop() || "";
        for (const record of records) {
          if (!record.startsWith("data:")) continue;
          const packet = JSON.parse(record.slice(5).trim()) as { type?: string; text?: string; error?: string; conversation?: Conversation; label?: string; activity?: ConversationActivity; request?: CodexApproval };
          if (packet.type === "delta" && activeConversationId.current === id) setMessages((current) => {
            const assistantIndex = current.findIndex((item) => item.role === "assistant" && item.turnId === turnId);
            if (assistantIndex < 0) return [...current, { role: "assistant", content: packet.text || "", turnId }];
            return current.map((item, index) => index === assistantIndex ? { ...item, content: item.content + (packet.text || "") } : item);
          });
          if (packet.type === "activity" && packet.activity && activeConversationId.current === id) setActivity((current) => [...current, packet.activity!].slice(-1000));
          if (packet.type === "approval-request" && packet.request && activeConversationId.current === id) { setApprovalRequest(packet.request); setApprovalAnswer(""); }
          if (packet.type === "approval-resolved") { setApprovalRequest(null); setApprovalAnswer(""); }
          if (packet.type === "progress" && activeConversationId.current === id) setProgress(packet.label || "本地模型正在处理…");
          if (packet.type === "conversation" && packet.conversation) setConversations((current) => [packet.conversation!, ...current.filter((item) => item.id !== packet.conversation!.id)]);
          if (packet.type === "error") throw new Error(packet.error || "聊天请求失败");
        }
        if (done) break;
      }
      await refreshConversations();
      if (activeConversationId.current === id) {
        const latest = await api(`/api/harness?action=conversation&id=${encodeURIComponent(id)}`);
        if (activeConversationId.current === id) {
          setMessages(restoreMessageTurns(latest.messages || []));
          setActivity(latest.activity || []);
        }
      }
    } catch (failure) { if (activeConversationId.current === id) setError(failure instanceof Error ? failure.message : "聊天请求失败"); }
    finally { setBusy(false); setProgress(""); }
  };
  const editRole = (role: HarnessRole) => {
    setEditingRoleId(role.id); setRoleName(role.name); setRoleDescription(role.description); setRolePrompt(role.rolePrompt); setRoleProvider(role.provider || "local"); setConfiguration(role.configuration || ""); setModel(role.model); setAllowedTools(role.allowedTools || []); setToolSearch(""); setError("");
  };
  const resetRoleDraft = () => { setEditingRoleId(""); setRoleName(""); setRoleDescription(""); setRolePrompt(""); setRoleProvider("local"); setConfiguration(""); setModel(""); setAllowedTools([]); setToolSearch(""); };
  const saveRole = async (event: FormEvent) => {
    event.preventDefault();
    try {
      const value = await api("/api/harness", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "role-save", id: editingRoleId || undefined, name: roleName, description: roleDescription, provider: roleProvider, model, configuration, rolePrompt, ...(roleProvider === "local" ? { allowedTools } : {}) }) });
      await refreshRoles(); setSelectedRoleId(value.role?.id || selectedRoleId); resetRoleDraft(); setError("");
    } catch (failure) { setError(failure instanceof Error ? failure.message : "保存角色失败"); }
  };
  const deleteRole = async (id: string) => {
    try { await api("/api/harness", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "role-delete", id }) }); await refreshRoles(); if (editingRoleId === id) resetRoleDraft(); setError(""); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "删除角色失败"); }
  };
  const saveLocal = async (event: FormEvent) => {
    event.preventDefault();
    try { await api("/api/harness", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "local-save", config: localConfig }) }); setLocalConfigured(true); await refreshModels("local"); setError(""); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "保存本地模型失败"); }
  };
  const loginCodex = async () => {
    try { const result = await api("/api/harness", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "codex-login" }) }); const authUrl = result.login?.authUrl || result.login?.verificationUrl; setCodexLogin(authUrl ? { authUrl, userCode: result.login?.userCode } : null); await refreshStatus(); setError(""); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "无法连接 Codex"); }
  };
  const resolveApproval = async (decision: "accept" | "decline") => {
    if (!approvalRequest || approvalBusy) return;
    setApprovalBusy(true);
    try { await api("/api/harness", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "approval", requestId: approvalRequest.requestId, decision, answer: approvalAnswer }) }); setApprovalRequest(null); setApprovalAnswer(""); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "处理 Codex 确认请求失败"); }
    finally { setApprovalBusy(false); }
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
  const activeConversation = conversations.find((item) => item.id === activeId);
  const activeModuleLabel = activeModule === "tickets" ? "工单" : activeModule === "review" ? "审查" : "聊天";
  const visibleMessages = activeConversation?.activeTurnId && !messages.some((item) => item.role === "assistant" && item.turnId === activeConversation.activeTurnId)
    ? [...messages, { role: "assistant" as const, content: "", turnId: activeConversation.activeTurnId }]
    : messages;
  const selectedRole = activeConversation?.roleSnapshot || roles.find((item) => item.id === (activeConversation?.roleId || selectedRoleId));
  const visibleProjectTools = projectTools.filter((tool) => `${tool.name} ${tool.description}`.toLocaleLowerCase().includes(toolSearch.trim().toLocaleLowerCase()));

  return <div className="harness-window-backdrop" onPointerDown={(event) => { if (event.target === event.currentTarget && !busy) onClose(); }}>
    <section ref={windowRef} className="harness-window" role="dialog" aria-modal="false" aria-label="Harness 聊天" style={{ ...(windowPosition ? { left: windowPosition.left, top: windowPosition.top, transform: "none" } : {}), ...(windowSize ? { width: windowSize.width, height: windowSize.height } : {}) }}>
      <header className="harness-window__header" onPointerDown={(event) => startMove(event)} onPointerMove={move} onPointerUp={stopMove} onPointerCancel={stopMove}>
        <div className="harness-window__brand"><span>H</span><strong>Harness Chat</strong><small>独立聊天环境</small></div>
        <div className="harness-window__header-actions"><button type="button" aria-label={settingsOpen ? `返回${activeModuleLabel}` : "设置"} title={settingsOpen ? `返回${activeModuleLabel}` : "设置"} onClick={() => { setSettingsOpen((value) => !value); setSettingsPage("roles"); }}>{settingsOpen ? "←" : "⚙"}</button><button type="button" aria-label="关闭 Harness" title="关闭" onClick={onClose}>×</button></div>
      </header>
      {!settingsOpen ? <nav className="harness-window__module-tabs" role="tablist" aria-label="Harness 模块">
        <button type="button" role="tab" id="harness-module-tab-chat" aria-selected={activeModule === "chat"} aria-controls="harness-module-panel-chat" onClick={() => setActiveModule("chat")}>聊天</button>
        <button type="button" role="tab" id="harness-module-tab-tickets" aria-selected={activeModule === "tickets"} aria-controls="harness-module-panel-tickets" onClick={() => setActiveModule("tickets")}>工单</button>
        <button type="button" role="tab" id="harness-module-tab-review" aria-selected={activeModule === "review"} aria-controls="harness-module-panel-review" onClick={() => setActiveModule("review")}>审查</button>
      </nav> : null}
      <div className={`harness-window__body${settingsOpen ? " harness-window__body--settings" : ""}`}>
        <section className="harness-window__module-panel harness-window__module-panel--chat" id="harness-module-panel-chat" role="tabpanel" aria-labelledby="harness-module-tab-chat" hidden={!settingsOpen && activeModule !== "chat"}>
        {settingsOpen || activeModule === "chat" ? <>
        {!settingsOpen ? <aside className="harness-window__sidebar"><button type="button" className="harness-window__new" onClick={newConversation}>＋ 新对话</button><div className="harness-window__conversations">{conversations.map((item) => <button type="button" key={item.id} className={item.id === activeId ? "is-active" : ""} onClick={() => void openConversation(item.id)}><strong>{item.title || "新对话"}</strong><small>{item.activeTurnId ? "正在生成…" : new Date(item.updatedAt).toLocaleString("zh-CN", { hour12: false })}</small></button>)}</div></aside> : null}
        <main className="harness-window__chat">
          {settingsOpen ? <section className="harness-window__settings" aria-label="角色与模型设置">
            <header className="harness-window__settings-header"><div><h2>Harness 设置</h2><p>角色预设与模型连接分开管理；当前模块在设置期间隐藏。</p></div><button type="button" className="harness-window__settings-back" onClick={() => setSettingsOpen(false)}>返回{activeModuleLabel}</button></header>
            <nav className="harness-window__settings-tabs" role="tablist" aria-label="Harness 设置分页">
              <button type="button" role="tab" id="harness-settings-tab-roles" aria-selected={settingsPage === "roles"} aria-controls="harness-settings-panel" onClick={() => setSettingsPage("roles")}>角色预设</button>
              <button type="button" role="tab" id="harness-settings-tab-connections" aria-selected={settingsPage === "connections"} aria-controls="harness-settings-panel" onClick={() => setSettingsPage("connections")}>连接与用量</button>
              <button type="button" role="tab" id="harness-settings-tab-local-api" aria-selected={settingsPage === "local-api"} aria-controls="harness-settings-panel" onClick={() => setSettingsPage("local-api")}>本地 API</button>
            </nav>
            <div className="harness-window__settings-grid" role="tabpanel" id="harness-settings-panel" aria-labelledby={`harness-settings-tab-${settingsPage}`}>
              {settingsPage === "roles" ? <article className="harness-window__settings-card harness-window__settings-card--wide harness-window__settings-card--roles">
                <div className="harness-window__settings-card-head"><div><h3>角色预设</h3><p className="harness-window__settings-muted">角色固定连接、模型与提示词；只有本地 API 角色可配置 Harness 项目工具。</p></div><button type="button" onClick={resetRoleDraft}>＋ 新建角色</button></div>
                <div className="harness-window__role-layout">
                  <aside className="harness-window__role-catalog" aria-label="角色列表">
                    <div className="harness-window__role-catalog-head"><strong>已保存角色</strong><span>{roles.length}</span></div>
                    {roles.length ? roles.map((role) => <div className={`harness-window__role-item${editingRoleId === role.id ? " is-active" : ""}`} key={role.id}>
                      <button type="button" className="harness-window__role-item-select" aria-pressed={editingRoleId === role.id} onClick={() => editRole(role)}><strong>{role.name}</strong><span>{role.model}</span><small>{role.provider === "codex" ? "Codex · 仅角色提示词" : `${role.allowedTools?.length || 0} 个已授权工具`}</small></button>
                      <button type="button" className="harness-window__role-item-delete" aria-label={`删除角色 ${role.name}`} onClick={() => void deleteRole(role.id)}>删除</button>
                    </div>) : <p className="harness-window__role-empty">还没有角色。点击“新建角色”开始配置。</p>}
                  </aside>
                  <form className="harness-window__role-form" onSubmit={(event) => void saveRole(event)}>
                    <div className="harness-window__role-editor-heading"><div><span>角色配置</span><h4>{editingRoleId ? roleName || "编辑角色" : "新建角色"}</h4></div><small>{roleProvider === "codex" ? "Codex 角色仅使用角色提示词" : "本地角色可配置 Harness 工具权限"}</small></div>
                    <section className="harness-window__role-section" aria-labelledby="harness-role-basic-heading">
                      <div className="harness-window__role-section-heading"><span>01</span><div><h5 id="harness-role-basic-heading">基本信息</h5><p>给角色一个容易识别的名称和说明。</p></div></div>
                      <div className="harness-window__role-fields"><label>角色名称<input value={roleName} onChange={(event) => setRoleName(event.target.value)} maxLength={80} required placeholder="例如：代码审查助手" /></label><label>角色说明<input value={roleDescription} onChange={(event) => setRoleDescription(event.target.value)} maxLength={500} placeholder="简要说明这个角色适合处理什么任务" /></label></div>
                    </section>
                    <section className="harness-window__role-section" aria-labelledby="harness-role-model-heading">
                      <div className="harness-window__role-section-heading"><span>02</span><div><h5 id="harness-role-model-heading">模型连接</h5><p>角色使用此连接和模型；聊天时选择角色即可。</p></div></div>
                      <div className="harness-window__role-model-field"><label>连接<select aria-label="角色连接" value={roleProvider} onChange={(event) => { const value = event.target.value as "local" | "codex"; setRoleProvider(value); setModel(""); setAllowedTools([]); void refreshModels(value).catch((failure) => setError(failure instanceof Error ? failure.message : "无法读取模型列表")); }}><option value="local">本地 API</option><option value="codex">Codex</option></select></label><label>模型<select value={model} onChange={(event) => setModel(event.target.value)}>{modelSelectOptions(models, roleProvider)}</select></label><button type="button" onClick={() => void refreshModels()}>刷新模型列表</button></div>
                      {roleProvider === "codex" && models.find((item) => item.model === model)?.supportedReasoningEfforts?.length ? <label className="harness-window__role-model-effort">推理强度<select value={configuration} onChange={(event) => setConfiguration(event.target.value)}><option value="">默认</option>{models.find((item) => item.model === model)?.supportedReasoningEfforts?.map((item) => <option key={item.effort} value={item.effort}>{item.effort}</option>)}</select></label> : null}
                    </section>
                    {roleProvider === "local" ? <section className="harness-window__role-section" aria-labelledby="harness-role-tools-heading">
                      <div className="harness-window__role-section-heading"><span>03</span><div><h5 id="harness-role-tools-heading">工具权限</h5><p>只向此角色开放勾选的项目工具；不勾选即不提供项目操作工具。</p></div><strong className="harness-window__role-count">已选 {allowedTools.length} / {projectTools.length}</strong></div>
                      <div className="harness-window__tool-picker">
                        <div className="harness-window__tool-toolbar"><label>筛选工具<input type="search" value={toolSearch} onChange={(event) => setToolSearch(event.target.value)} placeholder="按名称或说明搜索" /></label><div><button type="button" disabled={!projectTools.length} onClick={() => setAllowedTools(projectTools.map((tool) => tool.name))}>全选</button><button type="button" onClick={() => setAllowedTools([])}>清空</button><button type="button" onClick={() => void refreshProjectTools()}>刷新清单</button></div></div>
                        {projectTools.length ? <div className="harness-window__tool-list">{visibleProjectTools.length ? visibleProjectTools.map((tool) => <label key={tool.name}><input type="checkbox" checked={allowedTools.includes(tool.name)} onChange={(event) => setAllowedTools((current) => event.target.checked ? [...new Set([...current, tool.name])] : current.filter((name) => name !== tool.name))} /><span><strong>{tool.name}</strong>{tool.description ? <small>{tool.description}</small> : null}</span></label>) : <p className="harness-window__role-empty">没有匹配的工具。</p>}</div> : <p className="harness-window__role-empty">工具清单暂不可用，请确认 Backend 正在运行后刷新。</p>}
                      </div>
                    </section> : null}
                    <section className="harness-window__role-section harness-window__role-section--prompt" aria-labelledby="harness-role-prompt-heading">
                      <div className="harness-window__role-section-heading"><span>{roleProvider === "local" ? "04" : "03"}</span><div><h5 id="harness-role-prompt-heading">角色提示词</h5><p>{roleProvider === "codex" ? "作为本角色的对话指令发送给 Codex。" : "首次发送消息时注入；之后作为角色设定持续生效。"}</p></div></div>
                      <label className="harness-window__role-prompt"><span>系统提示词</span><textarea value={rolePrompt} onChange={(event) => setRolePrompt(event.target.value)} maxLength={20000} required rows={7} placeholder="定义角色目标、语气、约束和工作方式…" /></label>
                    </section>
                    <footer className="harness-window__role-footer"><span>{editingRoleId ? "修改尚未保存" : "新角色尚未创建"}</span><div><button type="submit">{editingRoleId ? "保存更改" : "创建角色"}</button>{editingRoleId ? <button type="button" className="harness-window__role-cancel" onClick={resetRoleDraft}>取消</button> : null}</div></footer>
                  </form>
                </div>
              </article> : null}
              {settingsPage === "connections" ? <article className="harness-window__settings-card harness-window__settings-card--wide">
                <div className="harness-window__settings-card-head"><h3>Codex 连接</h3><span className="harness-window__settings-badge">{codexStatus.authenticated ? "已登录" : codexStatus.available ? "未登录" : "不可用"}</span><button type="button" onClick={() => void refreshStatus()}>刷新状态</button></div>
                <p className="harness-window__settings-muted">Codex 通过本机 App Server 连接，并沿用 Codex CLI 自身的工具与访问配置。Harness 角色只向 Codex 提供角色提示词，不叠加项目工具权限。</p>
                <button type="button" onClick={() => void loginCodex()}>{codexStatus.authenticated ? "重新登录 Codex" : "登录 Codex"}</button>
                {codexLogin?.authUrl ? <p>登录地址：<a href={codexLogin.authUrl} target="_blank" rel="noreferrer">{codexLogin.authUrl}</a>{codexLogin.userCode ? ` · 验证码：${codexLogin.userCode}` : ""}</p> : null}
              </article> : null}
              {settingsPage === "local-api" ? <article className="harness-window__settings-card harness-window__settings-card--wide">
                <div className="harness-window__settings-card-head"><h3>本地 API</h3><span className="harness-window__settings-badge">{localConfigured ? "已连接" : "未配置"}</span><button type="button" onClick={() => void refreshStatus()}>刷新状态</button></div>
                <p className="harness-window__settings-muted">OpenAI 兼容 Base URL 与可选 API Key 仅保存在本机；保存后读取模型列表，再在对话中选择模型。</p>
                <form onSubmit={(event) => void saveLocal(event)}>
                  <label>OpenAI 兼容 API Base URL<input type="url" value={localConfig.baseUrl} onChange={(event) => setLocalConfig((current) => ({ ...current, baseUrl: event.target.value }))} placeholder="https://api.example.com/v1" required /></label>
                  <label>API Key（可选）<input type="password" value={localConfig.apiKey || ""} onChange={(event) => setLocalConfig((current) => ({ ...current, apiKey: event.target.value }))} autoComplete="new-password" /></label>
                  <button type="submit">保存并读取模型列表</button>
                </form>
              </article> : null}
            </div>
          </section> : <>
            <div className="harness-window__model-row"><label>聊天角色<select aria-label="聊天角色" value={activeConversation?.roleId || selectedRoleId} disabled={!!activeId} onChange={(event) => setSelectedRoleId(event.target.value)}><option value="">选择角色</option>{roles.map((role) => <option key={role.id} value={role.id}>{role.name} · {role.provider === "codex" ? "Codex" : "本地模型"}</option>)}</select></label>{selectedRole ? <small>{selectedRole.model}</small> : <small>请先在设置中配置角色</small>}<button type="button" aria-label="角色设置" onClick={() => setSettingsOpen(true)}>⚙</button></div>
            {activeConversation && activeConversation.provider !== "local" && activeConversation.provider !== "codex" ? <p className="harness-window__settings-muted" role="status">这条历史对话使用当前不支持的模型连接，仍可查看；请新建对话继续。</p> : null}
            <div className="harness-window__messages">{visibleMessages.length ? visibleMessages.map((item, index) => {
              const lastAssistant = [...visibleMessages].reverse().find((message) => message.role === "assistant")?.turnId;
              const turnRecords = item.role === "assistant" ? activity.filter((record) => record.turnId === item.turnId || (!record.turnId && item.turnId === lastAssistant)) : [];
              const steps = processStepsForTurn(turnRecords);
              const isCurrentTurn = (busy && index === visibleMessages.length - 1) || (!!activeConversation?.activeTurnId && item.turnId === activeConversation.activeTurnId);
              const duration = formatTurnDuration(turnRecords);
              const startedAt = turnRecords.find((record) => record.event === "本轮开始")?.details?.startedAt;
              const completedTurn = turnRecords.find((record) => record.event === "本轮完成" || record.event === "本轮失败") || turnRecords.find((record) => record.details?.method === "turn/completed");
              const turnDetails = completedTurn?.details || {};
              const elapsed = duration || (isCurrentTurn && startedAt ? formatTurnDuration(turnRecords, clockTick) : "");
              const assistantName = selectedRole?.name || "本地模型";
              const messageText = item.content || (isCurrentTurn ? "正在生成回答…" : "");
              const messagePreview = messageText.replace(/\s+/g, " ").trim() || "空消息";
              const messageKey = `${activeId || "draft"}:${item.turnId || "restored"}:${index}:${item.role}`;
              return <Fragment key={`${item.turnId || index}:${item.role}`}>
                <>
                  <details
                    open={collapsedMessages[messageKey] === false}
                    onToggle={(event) => {
                      const collapsed = !event.currentTarget.open;
                      setCollapsedMessages((current) => current[messageKey] === collapsed ? current : { ...current, [messageKey]: collapsed });
                    }}
                    className={`harness-window__message harness-window__message--${item.role}`}
                  >
                    <summary className="harness-window__message-summary">
                      <small>{item.role === "user" ? "你" : assistantName}</small>
                      <span className="harness-window__message-preview">{messagePreview}</span>
                    </summary>
                    <div className="harness-window__message-content">
                      {item.role === "assistant" ? <>
                        <details className="harness-window__turn-process">
                          <summary><span>{elapsed || (isCurrentTurn ? "正在处理" : "查看过程")}</span><small>{steps.length ? `${steps.length} 个步骤` : "本轮没有可显示的工具活动"}</small></summary>
                          {steps.length ? <div className="harness-window__turn-steps">{steps.map((step) => <details key={step.id} className="harness-window__turn-step"><summary>{step.event}</summary>{step.text ? <p>{step.text}</p> : null}{step.details && Object.keys(step.details).length ? <pre>{JSON.stringify(step.details, null, 2)}</pre> : null}</details>)}</div> : <p className="harness-window__turn-empty">本轮没有记录到工具调用。</p>}
                        </details>
                        <MarkdownView className="harness-window__message-markdown" markdown={messageText}/>
                      </> : <p>{item.content}</p>}
                    </div>
                  </details>
                  {item.role === "assistant" ? <div className="harness-window__turn-metadata" aria-label="本轮运行信息">
                    <span>{elapsed || "用时未提供"}</span>
                    <span>完成于 {formatCompletedAt(turnDetails.completedAt || completedTurn?.createdAt)}</span>
                    <span>Token {formatTokenUsage(turnDetails.usage)}</span>
                  </div> : null}
                </>
              </Fragment>;
            }) : <div className="harness-window__empty"><strong>{roles.length ? "开始一段新对话" : "先创建一个角色"}</strong><p>{roles.length ? "选择预设角色后发送消息。角色会固定连接、模型和提示词；本地 API 角色还可限制项目工具。" : "打开设置创建角色，并为它配置连接、模型、角色提示词；本地 API 角色还可选择项目工具。"}</p></div>}
              {progress ? <small className="harness-window__progress" role="status">{progress}</small> : null}
            </div>
            <form className="harness-window__composer" onSubmit={(event) => void send(event)}><textarea aria-label="聊天消息" value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="输入消息…" disabled={busy} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); event.currentTarget.form?.requestSubmit(); } }} /><button type="submit" disabled={busy || !selectedRole || !draft.trim()}>{busy ? "发送中…" : "发送"}</button></form>
          </>}
          {approvalRequest ? <section className="harness-window__approval" role="alert"><strong>Codex 请求操作确认</strong>{approvalRequest.params.reason ? <p>{approvalRequest.params.reason}</p> : null}{approvalRequest.params.message ? <p>{approvalRequest.params.message}</p> : null}{approvalRequest.params.command ? <><pre>{approvalRequest.params.command}</pre><small>工作目录：{approvalRequest.params.cwd || "未提供"}</small></> : null}{approvalRequest.params.grantRoot ? <p>请求写入权限：{approvalRequest.params.grantRoot}</p> : null}{approvalRequest.params.questions?.length ? <><p>{approvalRequest.params.questions.map((question) => [question.header, question.question].filter(Boolean).join("：")).join("\n")}</p><textarea aria-label="Codex 请求的补充信息" value={approvalAnswer} onChange={(event) => setApprovalAnswer(event.target.value)} /></> : null}{approvalRequest.method === "mcpServer/elicitation/request" ? <><p>MCP 请求的字段：{JSON.stringify(approvalRequest.params.requestedSchema || {})}</p><textarea aria-label="MCP 交互响应 JSON" value={approvalAnswer || "{}"} onChange={(event) => setApprovalAnswer(event.target.value)} /></> : null}<details><summary>请求详情</summary><pre>{JSON.stringify({ method: approvalRequest.method, params: approvalRequest.params }, null, 2)}</pre></details><div>{approvalRequest.canAccept ? <button type="button" disabled={approvalBusy} onClick={() => void resolveApproval("accept")}>允许</button> : <small>此类交互目前不能在 Harness 中填写，请在 Codex 客户端处理。</small>}<button type="button" disabled={approvalBusy} onClick={() => void resolveApproval("decline")}>拒绝</button></div></section> : null}
          {error ? <p className="harness-window__error" role="alert">{error}</p> : null}
        </main>
        </> : null}
        </section>
        <section className="harness-window__module-panel" id="harness-module-panel-tickets" role="tabpanel" aria-labelledby="harness-module-tab-tickets" hidden={settingsOpen || activeModule !== "tickets"}>
          {!settingsOpen && activeModule === "tickets" ? <HarnessTicketsPanel projectName={projectName} initialTicketId={ticketOpenRequest?.ticketId || ""} onClose={() => setActiveModule("chat")} /> : null}
        </section>
        <section className="harness-window__module-panel" id="harness-module-panel-review" role="tabpanel" aria-labelledby="harness-module-tab-review" hidden={settingsOpen || activeModule !== "review"}>
          {!settingsOpen && activeModule === "review" ? <HarnessAspectReviewPanel /> : null}
        </section>
      </div>
      <button type="button" className="harness-window__resize" aria-label="调整 Harness 浮窗大小" onPointerDown={(event) => startMove(event, true)} onPointerMove={move} onPointerUp={stopMove} onPointerCancel={stopMove} />
    </section>
  </div>;
}
