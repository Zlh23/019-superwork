"use client";

import { useEffect, useState, type FormEvent } from "react";

type ChatModel = {
  model: string;
  displayName: string;
  description: string;
  isDefault: boolean;
  defaultReasoningEffort: string | null;
  supportedReasoningEfforts: Array<{ effort: string; description: string }>;
};
type ChatStatus = {
  codex: { available: boolean; authenticated: boolean };
  local: { configured: boolean; model: string | null };
};
type Message = { role: "user" | "assistant"; content: string; modelLabel?: string };
type ModelCatalog = { models?: ChatModel[]; error?: string | null };

const localConfigurations = [
  { id: "default", label: "模型默认", description: "不覆盖模型服务的默认采样参数。" },
  { id: "precise", label: "稳定 · 0.2", description: "降低随机性，适合事实问答与格式化输出。" },
  { id: "balanced", label: "均衡 · 0.7", description: "兼顾稳定性和表达变化。" },
  { id: "creative", label: "灵活 · 1.0", description: "提高生成变化，适合发散表达。" },
];

function effortLabel(value: string) {
  const labels: Record<string, string> = { none: "关闭", minimal: "极低", low: "低", medium: "中", high: "高", xhigh: "极高", max: "最大" };
  return labels[value] || value;
}

export function HarnessChatPage({ project, onOpenSettings }: { project: string; onOpenSettings: () => void }) {
  const [status, setStatus] = useState<ChatStatus | null>(null);
  const [provider, setProvider] = useState<"codex" | "local">("codex");
  const [models, setModels] = useState<ChatModel[]>([]);
  const [modelsLoading, setModelsLoading] = useState(false);
  const [modelsError, setModelsError] = useState("");
  const [modelsReload, setModelsReload] = useState(0);
  const [selectedModel, setSelectedModel] = useState("");
  const [configuration, setConfiguration] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [conversationId, setConversationId] = useState("");

  useEffect(() => {
    let active = true;
    void fetch(`/api/harness?project=${encodeURIComponent(project)}&action=assistant`, { cache: "no-store" })
      .then(async (response) => { if (!response.ok) throw new Error("读取聊天连接状态失败"); return response.json() as Promise<{ assistant: ChatStatus }>; })
      .then((result) => { if (active) setStatus(result.assistant); })
      .catch((failure) => { if (active) setError(failure instanceof Error ? failure.message : "读取聊天连接状态失败"); });
    return () => { active = false; };
  }, [project]);

  useEffect(() => {
    const connected = provider === "codex" ? status?.codex.authenticated : status?.local.configured;
    if (!connected) {
      setModels([]);
      setSelectedModel("");
      setConfiguration("");
      setModelsError(provider === "codex" ? "请先在设置页登录 Codex。" : "请先在设置页连接本地模型。");
      return;
    }
    let active = true;
    setModelsLoading(true);
    setModelsError("");
    void fetch(`/api/harness?project=${encodeURIComponent(project)}&action=models&provider=${provider}`, { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json() as ModelCatalog;
        if (!response.ok || result.error) throw new Error(result.error || "读取模型列表失败");
        return result.models || [];
      })
      .then((result) => {
        if (!active) return;
        setModels(result);
        const preferred = selectedModel && result.some((item) => item.model === selectedModel)
          ? selectedModel
          : provider === "local" && status?.local.model && result.some((item) => item.model === status.local.model)
            ? status.local.model
            : result.find((item) => item.isDefault)?.model || result[0]?.model || "";
        setSelectedModel(preferred);
        const selected = result.find((item) => item.model === preferred);
        setConfiguration(provider === "codex" ? selected?.defaultReasoningEffort || selected?.supportedReasoningEfforts[0]?.effort || "default" : "default");
        if (!result.length) setModelsError("服务商没有返回可用模型。");
      })
      .catch((failure) => { if (active) { setModels([]); setSelectedModel(""); setConfiguration(""); setModelsError(failure instanceof Error ? failure.message : "读取模型列表失败"); } })
      .finally(() => { if (active) setModelsLoading(false); });
    return () => { active = false; };
  }, [project, provider, status?.codex.authenticated, status?.local.configured, status?.local.model, selectedModel, modelsReload]);

  const selectedModelOption = models.find((item) => item.model === selectedModel);
  const connected = provider === "codex" ? !!status?.codex.authenticated : !!status?.local.configured;
  const available = connected && !!selectedModelOption && !modelsLoading && !busy;
  const configurationOptions = provider === "codex"
    ? selectedModelOption?.supportedReasoningEfforts.length
      ? selectedModelOption.supportedReasoningEfforts.map((option) => ({ id: option.effort, label: `${effortLabel(option.effort)}推理`, description: option.description }))
      : [{ id: "default", label: "模型默认", description: "使用所选 ChatGPT 模型公布的默认推理配置。" }]
    : localConfigurations;
  const configurationLabel = provider === "codex" ? "推理配置" : "生成配置";

  const send = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const text = draft.trim();
    if (!text || !available || busy || !selectedModel) return;
    const id = conversationId || crypto.randomUUID();
    setConversationId(id);
    setDraft(""); setError(""); setBusy(true);
    const modelLabel = selectedModelOption?.displayName || selectedModel;
    setMessages((current) => [...current, { role: "user", content: text }, { role: "assistant", content: "", modelLabel }]);
    try {
      const response = await fetch(`/api/harness?project=${encodeURIComponent(project)}`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "chat", provider, model: selectedModel, configuration, conversation_id: id, message: text }),
      });
      if (!response.ok || !response.body) {
        const payload = await response.json().catch(() => ({})) as { error?: string };
        throw new Error(payload.error || "聊天请求失败");
      }
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      while (true) {
        const { value, done } = await reader.read();
        buffer += decoder.decode(value || new Uint8Array(), { stream: !done });
        const events = buffer.split("\n\n"); buffer = events.pop() || "";
        for (const eventText of events) {
          const dataLine = eventText.split("\n").find((line) => line.startsWith("data:"));
          if (!dataLine) continue;
          const data = JSON.parse(dataLine.slice(5).trim()) as { type?: string; text?: string; error?: string };
          if (data.type === "delta" && data.text) setMessages((current) => current.map((message, index) => index === current.length - 1 ? { ...message, content: message.content + data.text } : message));
          if (data.type === "error") throw new Error(data.error || "聊天请求失败");
        }
        if (done) break;
      }
    } catch (failure) {
      const message = failure instanceof Error ? failure.message : "聊天请求失败";
      setError(message);
      setMessages((current) => current.at(-1)?.content ? current : current.slice(0, -1));
    } finally { setBusy(false); }
  };

  const selectProvider = (value: "codex" | "local") => {
    if (value === provider) return;
    setProvider(value);
    setModels([]); setSelectedModel(""); setConfiguration(""); setModelsError("");
  };

  const selectModel = (value: string) => {
    const model = models.find((item) => item.model === value);
    setSelectedModel(value);
    setConfiguration(provider === "codex" ? model?.defaultReasoningEffort || model?.supportedReasoningEfforts[0]?.effort || "default" : "default");
  };

  return <div className="harness-chat-page" aria-label="纯聊天">
    <aside className="harness-chat-sidebar">
      <div className="harness-chat-sidebar__heading"><div><small>CONVERSATIONS</small><h2>对话</h2></div><button type="button" aria-label="新建对话" onClick={() => { setConversationId(""); setMessages([]); setError(""); }} title="新建对话">＋</button></div>
      <button type="button" className="harness-chat-new-row" onClick={() => { setConversationId(""); setMessages([]); setError(""); }}>＋ 新对话</button>
      <p>聊天记录仅保存在当前页面会话中。</p>
    </aside>
    <main className="harness-chat-conversation">
      <div className="harness-chat-toolbar">
        <div className="harness-chat-model-selectors">
          <label>服务商<select aria-label="模型服务商" value={provider} onChange={(event) => selectProvider(event.target.value as "codex" | "local")}>
            <option value="codex">ChatGPT</option><option value="local">本地模型</option>
          </select></label>
          <label>模型<select aria-label="聊天模型" value={selectedModel} onChange={(event) => selectModel(event.target.value)} disabled={!connected || modelsLoading || !models.length}>
            {models.length ? models.map((model) => <option key={model.model} value={model.model}>{model.displayName}{model.isDefault ? " · 默认" : ""}</option>) : <option value="">{modelsLoading ? "读取模型…" : "暂无可用模型"}</option>}
          </select></label>
          <label>{configurationLabel}<select aria-label="模型配置" value={configuration} onChange={(event) => setConfiguration(event.target.value)} disabled={!selectedModelOption || !configurationOptions.length}>
            {configurationOptions.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
            {provider === "local" && !configurationOptions.length ? <option value="default">模型默认</option> : null}
          </select></label>
          <button type="button" className="harness-chat-refresh-models" aria-label="刷新模型列表" title="刷新模型列表" disabled={!connected || modelsLoading} onClick={() => { setModels([]); setSelectedModel(""); setConfiguration(""); setModelsReload((current) => current + 1); }}>
            ↻
          </button>
        </div>
        <button type="button" className="harness-text-button" onClick={onOpenSettings}>连接设置</button>
      </div>
      {selectedModelOption?.description ? <p className="harness-chat-model-description">{selectedModelOption.description}</p> : null}
      {modelsError ? <p className="harness-chat-model-error" role="status">{modelsError}{!connected ? <button type="button" className="harness-text-button" onClick={onOpenSettings}>打开连接设置</button> : null}</p> : null}
      {messages.length ? <div className="harness-chat-messages" aria-live="polite">{messages.map((message, index) => <article className={`harness-chat-message harness-chat-message--${message.role}`} key={`${index}:${message.role}`}><small>{message.role === "user" ? "你" : message.modelLabel || (provider === "codex" ? "ChatGPT" : "本地模型")}</small><p>{message.content || (busy && message.role === "assistant" ? "正在思考…" : "")}</p></article>)}</div> : <div className="harness-chat-empty"><span aria-hidden="true">H</span><small>HARNESS CHAT</small><h1>开始一段纯聊天</h1><p>选择服务商、模型和模型配置，再开始对话。每条新消息都使用当前选择。</p>
        {!connected ? <div className="harness-chat-unavailable" role="status"><strong>{provider === "codex" ? "ChatGPT 尚未登录" : "本地模型尚未连接"}</strong><span>{provider === "codex" ? "请先在设置页登录 Codex。" : "请先在设置页填写本地模型地址和模型名称。"}</span><button type="button" className="harness-text-button" onClick={onOpenSettings}>打开连接设置</button></div> : null}
      </div>}
      {error ? <p className="harness-chat-error" role="alert">{error}</p> : null}
      <form className="harness-chat-composer" onSubmit={(event) => void send(event)}><textarea value={draft} onChange={(event) => setDraft(event.target.value)} disabled={!available || busy} rows={3} aria-label="聊天消息" placeholder={available ? "输入消息…" : modelsError || "请先选择可用的服务商、模型和配置"} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); event.currentTarget.form?.requestSubmit(); } }}/><button className="harness-primary-button" disabled={!available || busy || !draft.trim()} type="submit">{busy ? "生成中…" : "发送"}</button></form>
    </main>
  </div>;
}
