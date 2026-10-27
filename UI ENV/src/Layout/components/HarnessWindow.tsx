"use client";

import { Fragment, useCallback, useEffect, useRef, useState, type FormEvent, type PointerEvent } from "react";
import { MarkdownView } from "@/Documents/components/MarkdownView";

type Model = { model: string; displayName: string; description?: string };
type HarnessRole = { id: string; name: string; description: string; provider: "local"; model: string; allowedTools: string[]; rolePrompt: string; createdAt: string; updatedAt: string };
type Conversation = { id: string; title: string; provider: string; model: string; roleId?: string; roleSnapshot?: HarnessRole; activeTurnId?: string; createdAt: string; updatedAt: string };
type Message = { role: "user" | "assistant"; content: string; turnId?: string; provider?: string };
type ConversationActivity = { id: string; createdAt: string; turnId?: string; kind: string; event: string; text?: string; bytes?: number; utf8Hex?: string; details?: Record<string, unknown> };
type ProviderConfig = { baseUrl: string; apiKey?: string };
type ProjectTool = { name: string; description: string };
type ApiResponse = { error?: string; conversations?: Conversation[]; conversation?: Conversation; roles?: HarnessRole[]; role?: HarnessRole; messages?: Message[]; activity?: ConversationActivity[]; models?: Model[]; tools?: ProjectTool[]; local?: { configured: boolean; config?: { baseUrl: string } | null } };

export function processStepsForTurn(records: ConversationActivity[]) {
  const steps = new Map<string, ConversationActivity>();
  for (const record of records) {
    if (record.kind !== "tool") continue;
    const details = record.details || {};
    const identity = details.callId || details.itemId || details.requestId || record.id;
    const key = `${record.kind}:${String(identity)}`;
    steps.set(key, record);
  }
  return [...steps.values()];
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

export function modelSelectOptions(models: Model[]) {
  if (!models.length) return [<option key="empty-model-local" value="">请先配置本地模型</option>];
  return models.map((item) => <option key={item.model} value={item.model}>{item.displayName}</option>);
}

export function HarnessWindow({ onClose, projectName }: { onClose: () => void; projectName: string }) {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [collapsedMessages, setCollapsedMessages] = useState<Record<string, boolean>>({});
  const [activity, setActivity] = useState<ConversationActivity[]>([]);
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
  const [allowedTools, setAllowedTools] = useState<string[]>([]);
  const [toolSearch, setToolSearch] = useState("");
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsPage, setSettingsPage] = useState<"roles" | "local-api">("roles");
  const [localConfig, setLocalConfig] = useState<ProviderConfig>({ baseUrl: "http://127.0.0.1:11434/v1" });
  const [localConfigured, setLocalConfigured] = useState(false);
  const [windowPosition, setWindowPosition] = useState<{ left: number; top: number } | null>(null);
  const [windowSize, setWindowSize] = useState<{ width: number; height: number } | null>(null);
  const windowRef = useRef<HTMLDivElement>(null);
  const activeConversationId = useRef("");
  const openConversationRef = useRef<(id: string) => Promise<void>>(async () => {});
  const drag = useRef<{ id: number; x: number; y: number; left: number; top: number; width: number; height: number; resize: boolean } | null>(null);

  const applyStatus = useCallback((value: ApiResponse) => {
    setLocalConfigured(!!value.local?.configured);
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
  const refreshModels = useCallback(async () => {
    const result = await api("/api/harness?action=models");
    applyModels(result);
  }, [applyModels]);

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
  useEffect(() => { void refreshProjectTools(); }, [refreshProjectTools]);
  useEffect(() => {
    let refreshQueued = false;
    const onProjectChanged = (event: Event) => {
      const detail = (event as CustomEvent<{ project?: string; paths?: string[] }>).detail;
      if (detail?.project !== projectName || !detail.paths?.some((item) => item === ".Alpha_Workspace/harness" || item.startsWith(".Alpha_Workspace/harness/")) || refreshQueued) return;
      refreshQueued = true;
      window.setTimeout(() => { refreshQueued = false; }, 150);
      void refreshConversations().then((items) => {
        if (activeId && !busy) {
          void api(`/api/harness?action=conversation&id=${encodeURIComponent(activeId)}`)
            .then((value) => {
              setMessages(restoreMessageTurns(value.messages || []));
              setActivity(value.activity || []);
              if (value.conversation?.roleId) setSelectedRoleId(value.conversation.roleId);
            })
            .catch(() => {});
        } else if (!activeId && !busy && items.length) {
          const changedId = detail?.paths?.map((item) => item.match(/\.Alpha_Workspace\/harness\/conversations\/([0-9a-f-]{36})\.(?:json|jsonl)$/i)?.[1]).find(Boolean);
          const latest = (changedId && items.find((item) => item.id === changedId)) || items.find((item) => item.activeTurnId);
          if (latest) void openConversationRef.current(latest.id);
        }
      }).catch(() => {});
      void refreshRoles().catch(() => {});
    };
    window.addEventListener("alpha-workspace:project-changed", onProjectChanged);
    return () => window.removeEventListener("alpha-workspace:project-changed", onProjectChanged);
  }, [projectName, activeId, busy, refreshConversations, refreshRoles]);
  useEffect(() => {
    let cancelled = false;
    void api("/api/harness?action=models")
      .then((result) => { if (!cancelled) applyModels(result); })
      .catch((failure: unknown) => {
        if (cancelled) return;
        setModels([]);
        setModel("");
        setError(failure instanceof Error ? failure.message : "无法读取模型列表");
      });
    return () => { cancelled = true; };
  }, [applyModels]);
  useEffect(() => { const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); }; window.addEventListener("keydown", onKey); return () => window.removeEventListener("keydown", onKey); }, [onClose]);

  const openConversation = async (id: string) => {
    activeConversationId.current = id;
    setActiveId(id); setMessages([]); setActivity([]); setProgress("");
    try {
      const value = await api(`/api/harness?action=conversation&id=${encodeURIComponent(id)}`);
      if (activeConversationId.current !== id) return;
      setActiveId(id); setMessages(restoreMessageTurns(value.messages || [])); setActivity(value.activity || []); setProgress(""); setSelectedRoleId(value.conversation?.roleId || ""); setError("");
    } catch (failure) { if (activeConversationId.current === id) setError(failure instanceof Error ? failure.message : "读取对话失败"); }
  };
  openConversationRef.current = openConversation;
  const newConversation = () => { if (busy) return; activeConversationId.current = ""; setActiveId(""); setMessages([]); setActivity([]); setProgress(""); setDraft(""); setError(""); };
  const send = async (event: FormEvent) => {
    event.preventDefault();
    const activeConversation = conversations.find((item) => item.id === activeId);
    const roleId = activeConversation?.roleId || selectedRoleId;
    const role = activeConversation?.roleSnapshot || roles.find((item) => item.id === roleId);
    const text = draft.trim(); if (!text || busy || !role || role.provider !== "local" || activeConversation?.provider && activeConversation.provider !== "local") { if (!role || role.provider !== "local") setError("请新建本地模型角色对话后继续"); return; }
    setDraft(""); setError(""); setProgress("正在连接本地模型…"); setBusy(true);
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
          const packet = JSON.parse(record.slice(5).trim()) as { type?: string; text?: string; error?: string; conversation?: Conversation; label?: string; activity?: ConversationActivity };
          if (packet.type === "delta" && activeConversationId.current === id) setMessages((current) => {
            const assistantIndex = current.findIndex((item) => item.role === "assistant" && item.turnId === turnId);
            if (assistantIndex < 0) return [...current, { role: "assistant", content: packet.text || "", turnId }];
            return current.map((item, index) => index === assistantIndex ? { ...item, content: item.content + (packet.text || "") } : item);
          });
          if (packet.type === "activity" && packet.activity && activeConversationId.current === id) setActivity((current) => [...current, packet.activity!].slice(-1000));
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
    setEditingRoleId(role.id); setRoleName(role.name); setRoleDescription(role.description); setRolePrompt(role.rolePrompt); setModel(role.model); setAllowedTools(role.allowedTools || []); setToolSearch(""); setError("");
  };
  const resetRoleDraft = () => { setEditingRoleId(""); setRoleName(""); setRoleDescription(""); setRolePrompt(""); setModel(""); setAllowedTools([]); setToolSearch(""); };
  const saveRole = async (event: FormEvent) => {
    event.preventDefault();
    try {
      const value = await api("/api/harness", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "role-save", id: editingRoleId || undefined, name: roleName, description: roleDescription, model, rolePrompt, allowedTools }) });
      await refreshRoles(); setSelectedRoleId(value.role?.id || selectedRoleId); resetRoleDraft(); setError("");
    } catch (failure) { setError(failure instanceof Error ? failure.message : "保存角色失败"); }
  };
  const deleteRole = async (id: string) => {
    try { await api("/api/harness", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "role-delete", id }) }); await refreshRoles(); if (editingRoleId === id) resetRoleDraft(); setError(""); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "删除角色失败"); }
  };
  const saveLocal = async (event: FormEvent) => {
    event.preventDefault();
    try { await api("/api/harness", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "local-save", config: localConfig }) }); setLocalConfigured(true); await refreshModels(); setError(""); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "保存本地模型失败"); }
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
  const visibleMessages = activeConversation?.activeTurnId && !messages.some((item) => item.role === "assistant" && item.turnId === activeConversation.activeTurnId)
    ? [...messages, { role: "assistant" as const, content: "", turnId: activeConversation.activeTurnId }]
    : messages;
  const selectedRole = activeConversation?.roleSnapshot || roles.find((item) => item.id === (activeConversation?.roleId || selectedRoleId));
  const visibleProjectTools = projectTools.filter((tool) => `${tool.name} ${tool.description}`.toLocaleLowerCase().includes(toolSearch.trim().toLocaleLowerCase()));

  return <div className="harness-window-backdrop" onPointerDown={(event) => { if (event.target === event.currentTarget && !busy) onClose(); }}>
    <section ref={windowRef} className="harness-window" role="dialog" aria-modal="false" aria-label="Harness 聊天" style={{ ...(windowPosition ? { left: windowPosition.left, top: windowPosition.top, transform: "none" } : {}), ...(windowSize ? { width: windowSize.width, height: windowSize.height } : {}) }}>
      <header className="harness-window__header" onPointerDown={(event) => startMove(event)} onPointerMove={move} onPointerUp={stopMove} onPointerCancel={stopMove}>
        <div className="harness-window__brand"><span>H</span><strong>Harness Chat</strong><small>独立聊天环境</small></div>
        <div className="harness-window__header-actions"><button type="button" aria-label={settingsOpen ? "返回聊天" : "设置"} title={settingsOpen ? "返回聊天" : "设置"} onClick={() => { setSettingsOpen((value) => !value); setSettingsPage("roles"); }}>{settingsOpen ? "←" : "⚙"}</button><button type="button" aria-label="关闭 Harness" title="关闭" onClick={onClose}>×</button></div>
      </header>
      <div className={`harness-window__body${settingsOpen ? " harness-window__body--settings" : ""}`}>
        {!settingsOpen ? <aside className="harness-window__sidebar"><button type="button" className="harness-window__new" onClick={newConversation}>＋ 新对话</button><div className="harness-window__conversations">{conversations.map((item) => <button type="button" key={item.id} className={item.id === activeId ? "is-active" : ""} onClick={() => void openConversation(item.id)}><strong>{item.title || "新对话"}</strong><small>{item.activeTurnId ? "正在生成…" : new Date(item.updatedAt).toLocaleString("zh-CN", { hour12: false })}</small></button>)}</div></aside> : null}
        <main className="harness-window__chat">
          {settingsOpen ? <section className="harness-window__settings" aria-label="角色与模型设置">
            <header className="harness-window__settings-header"><div><h2>Harness 设置</h2><p>角色预设与模型连接分开管理；聊天侧栏在设置期间隐藏。</p></div><button type="button" className="harness-window__settings-back" onClick={() => setSettingsOpen(false)}>返回聊天</button></header>
            <nav className="harness-window__settings-tabs" role="tablist" aria-label="Harness 设置分页">
              <button type="button" role="tab" id="harness-settings-tab-roles" aria-selected={settingsPage === "roles"} aria-controls="harness-settings-panel" onClick={() => setSettingsPage("roles")}>角色预设</button>
              <button type="button" role="tab" id="harness-settings-tab-local-api" aria-selected={settingsPage === "local-api"} aria-controls="harness-settings-panel" onClick={() => setSettingsPage("local-api")}>本地 API</button>
            </nav>
            <div className="harness-window__settings-grid" role="tabpanel" id="harness-settings-panel" aria-labelledby={`harness-settings-tab-${settingsPage}`}>
              {settingsPage === "roles" ? <article className="harness-window__settings-card harness-window__settings-card--wide harness-window__settings-card--roles">
                <div className="harness-window__settings-card-head"><div><h3>角色预设</h3><p className="harness-window__settings-muted">每个角色固定本地模型、首次提示词与可用工具。</p></div><button type="button" onClick={resetRoleDraft}>＋ 新建角色</button></div>
                <div className="harness-window__role-layout">
                  <aside className="harness-window__role-catalog" aria-label="角色列表">
                    <div className="harness-window__role-catalog-head"><strong>已保存角色</strong><span>{roles.length}</span></div>
                    {roles.length ? roles.map((role) => <div className={`harness-window__role-item${editingRoleId === role.id ? " is-active" : ""}`} key={role.id}>
                      <button type="button" className="harness-window__role-item-select" aria-pressed={editingRoleId === role.id} onClick={() => editRole(role)}><strong>{role.name}</strong><span>{role.model}</span><small>{role.allowedTools?.length || 0} 个已授权工具</small></button>
                      <button type="button" className="harness-window__role-item-delete" aria-label={`删除角色 ${role.name}`} onClick={() => void deleteRole(role.id)}>删除</button>
                    </div>) : <p className="harness-window__role-empty">还没有角色。点击“新建角色”开始配置。</p>}
                  </aside>
                  <form className="harness-window__role-form" onSubmit={(event) => void saveRole(event)}>
                    <div className="harness-window__role-editor-heading"><div><span>角色配置</span><h4>{editingRoleId ? roleName || "编辑角色" : "新建角色"}</h4></div><small>提示词与工具权限仅作用于这个角色</small></div>
                    <section className="harness-window__role-section" aria-labelledby="harness-role-basic-heading">
                      <div className="harness-window__role-section-heading"><span>01</span><div><h5 id="harness-role-basic-heading">基本信息</h5><p>给角色一个容易识别的名称和说明。</p></div></div>
                      <div className="harness-window__role-fields"><label>角色名称<input value={roleName} onChange={(event) => setRoleName(event.target.value)} maxLength={80} required placeholder="例如：代码审查助手" /></label><label>角色说明<input value={roleDescription} onChange={(event) => setRoleDescription(event.target.value)} maxLength={500} placeholder="简要说明这个角色适合处理什么任务" /></label></div>
                    </section>
                    <section className="harness-window__role-section" aria-labelledby="harness-role-model-heading">
                      <div className="harness-window__role-section-heading"><span>02</span><div><h5 id="harness-role-model-heading">本地模型</h5><p>角色使用此模型；聊天时可直接选择角色。</p></div></div>
                      <div className="harness-window__role-model-field"><label>模型<select value={model} onChange={(event) => setModel(event.target.value)}>{modelSelectOptions(models)}</select></label><button type="button" onClick={() => void refreshModels()}>刷新模型列表</button></div>
                    </section>
                    <section className="harness-window__role-section" aria-labelledby="harness-role-tools-heading">
                      <div className="harness-window__role-section-heading"><span>03</span><div><h5 id="harness-role-tools-heading">工具权限</h5><p>只向此角色开放勾选的项目工具；不勾选即不提供项目操作工具。</p></div><strong className="harness-window__role-count">已选 {allowedTools.length} / {projectTools.length}</strong></div>
                      <div className="harness-window__tool-picker">
                        <div className="harness-window__tool-toolbar"><label>筛选工具<input type="search" value={toolSearch} onChange={(event) => setToolSearch(event.target.value)} placeholder="按名称或说明搜索" /></label><div><button type="button" disabled={!projectTools.length} onClick={() => setAllowedTools(projectTools.map((tool) => tool.name))}>全选</button><button type="button" onClick={() => setAllowedTools([])}>清空</button><button type="button" onClick={() => void refreshProjectTools()}>刷新清单</button></div></div>
                        {projectTools.length ? <div className="harness-window__tool-list">{visibleProjectTools.length ? visibleProjectTools.map((tool) => <label key={tool.name}><input type="checkbox" checked={allowedTools.includes(tool.name)} onChange={(event) => setAllowedTools((current) => event.target.checked ? [...new Set([...current, tool.name])] : current.filter((name) => name !== tool.name))} /><span><strong>{tool.name}</strong>{tool.description ? <small>{tool.description}</small> : null}</span></label>) : <p className="harness-window__role-empty">没有匹配的工具。</p>}</div> : <p className="harness-window__role-empty">工具清单暂不可用，请确认 Backend 正在运行后刷新。</p>}
                      </div>
                    </section>
                    <section className="harness-window__role-section harness-window__role-section--prompt" aria-labelledby="harness-role-prompt-heading">
                      <div className="harness-window__role-section-heading"><span>04</span><div><h5 id="harness-role-prompt-heading">角色提示词</h5><p>首次发送消息时注入；之后作为角色设定持续生效。</p></div></div>
                      <label className="harness-window__role-prompt"><span>系统提示词</span><textarea value={rolePrompt} onChange={(event) => setRolePrompt(event.target.value)} maxLength={20000} required rows={7} placeholder="定义角色目标、语气、约束和工作方式…" /></label>
                    </section>
                    <footer className="harness-window__role-footer"><span>{editingRoleId ? "修改尚未保存" : "新角色尚未创建"}</span><div><button type="submit">{editingRoleId ? "保存更改" : "创建角色"}</button>{editingRoleId ? <button type="button" className="harness-window__role-cancel" onClick={resetRoleDraft}>取消</button> : null}</div></footer>
                  </form>
                </div>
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
            <div className="harness-window__model-row"><label>聊天角色<select aria-label="聊天角色" value={activeConversation?.roleId || selectedRoleId} disabled={!!activeId} onChange={(event) => setSelectedRoleId(event.target.value)}><option value="">选择角色</option>{roles.map((role) => <option key={role.id} value={role.id}>{role.name} · 本地模型</option>)}</select></label>{selectedRole ? <small>{selectedRole.model}</small> : <small>请先在设置中配置角色</small>}<button type="button" aria-label="角色设置" onClick={() => setSettingsOpen(true)}>⚙</button></div>
            {activeConversation && activeConversation.provider !== "local" ? <p className="harness-window__settings-muted" role="status">这条历史对话使用当前不支持的模型连接，仍可查看；请新建本地模型对话继续。</p> : null}
            <div className="harness-window__messages">{visibleMessages.length ? visibleMessages.map((item, index) => {
              const lastAssistant = [...visibleMessages].reverse().find((message) => message.role === "assistant")?.turnId;
              const turnRecords = item.role === "assistant" ? activity.filter((record) => record.turnId === item.turnId || (!record.turnId && item.turnId === lastAssistant)) : [];
              const steps = processStepsForTurn(turnRecords);
              const duration = formatTurnDuration(turnRecords);
              const isCurrentTurn = (busy && index === visibleMessages.length - 1) || (!!activeConversation?.activeTurnId && item.turnId === activeConversation.activeTurnId);
              const assistantName = selectedRole?.name || "本地模型";
              const messageText = item.content || (isCurrentTurn ? "正在生成回答…" : "");
              const messagePreview = messageText.replace(/\s+/g, " ").trim() || "空消息";
              const messageKey = `${activeId || "draft"}:${item.turnId || "restored"}:${index}:${item.role}`;
              return <Fragment key={`${item.turnId || index}:${item.role}`}>
                {item.role === "assistant" ? <details className="harness-window__turn-process"><summary><span>{duration || (isCurrentTurn ? "正在处理" : "查看过程")}</span><small>{steps.length ? `${steps.length} 个步骤` : "本轮没有可显示的工具活动"}</small></summary>{steps.length ? <div className="harness-window__turn-steps">{steps.map((step) => <details key={step.id} className="harness-window__turn-step"><summary>{step.event}</summary>{step.text ? <p>{step.text}</p> : null}{step.details && Object.keys(step.details).length ? <pre>{JSON.stringify(step.details, null, 2)}</pre> : null}</details>)}</div> : <p className="harness-window__turn-empty">本轮没有记录到工具调用。</p>}</details> : null}
                <details open={!collapsedMessages[messageKey]} onToggle={(event) => { const collapsed = !event.currentTarget.open; setCollapsedMessages((current) => current[messageKey] === collapsed ? current : { ...current, [messageKey]: collapsed }); }} className={`harness-window__message harness-window__message--${item.role}`}><summary className="harness-window__message-summary"><small>{item.role === "user" ? "你" : assistantName}</small><span className="harness-window__message-preview">{messagePreview}</span></summary><div className="harness-window__message-content">{item.role === "assistant" ? <MarkdownView className="harness-window__message-markdown" markdown={messageText}/> : <p>{item.content}</p>}</div></details>
              </Fragment>;
            }) : <div className="harness-window__empty"><strong>{roles.length ? "开始一段新对话" : "先创建一个角色"}</strong><p>{roles.length ? "选择预设角色后发送消息。角色会固定模型配置，并在首次发送时注入角色提示词。" : "打开设置创建角色，并为它配置本地模型、可选项目工具和角色提示词。"}</p></div>}
              {progress ? <small className="harness-window__progress" role="status">{progress}</small> : null}
            </div>
            <form className="harness-window__composer" onSubmit={(event) => void send(event)}><textarea aria-label="聊天消息" value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="输入消息…" disabled={busy} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); event.currentTarget.form?.requestSubmit(); } }} /><button type="submit" disabled={busy || !selectedRole || !draft.trim()}>{busy ? "发送中…" : "发送"}</button></form>
          </>}
          {error ? <p className="harness-window__error" role="alert">{error}</p> : null}
        </main>
      </div>
      <button type="button" className="harness-window__resize" aria-label="调整 Harness 浮窗大小" onPointerDown={(event) => startMove(event, true)} onPointerMove={move} onPointerUp={stopMove} onPointerCancel={stopMove} />
    </section>
  </div>;
}
