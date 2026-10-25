"use client";

import { useEffect, useState, type FormEvent } from "react";
import type { HarnessStatus } from "@/Layout/components/HarnessWorkspace";

type AssistantStatus = {
  codex: { available: boolean; authenticated: boolean; accountLabel: string | null; error: string | null };
  local: { configured: boolean; baseUrl: string | null; model: string | null; apiKeyConfigured: boolean };
};

export function HarnessSettingsPage({ project, status }: { project: string; status: HarnessStatus | null }) {
  const [assistant, setAssistant] = useState<AssistantStatus | null>(null);
  const [baseUrl, setBaseUrl] = useState("http://localhost:11434/v1");
  const [model, setModel] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [checking, setChecking] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loginUrl, setLoginUrl] = useState("");
  const [loginCode, setLoginCode] = useState("");

  const refresh = async () => {
    const response = await fetch(`/api/harness?project=${encodeURIComponent(project)}&action=assistant`, { cache: "no-store" });
    const result = await response.json() as { assistant?: AssistantStatus; error?: string };
    if (!response.ok || !result.assistant) throw new Error(result.error || "读取账号和模型状态失败");
    setAssistant(result.assistant);
    if (result.assistant.local.configured) {
      setBaseUrl(result.assistant.local.baseUrl || baseUrl);
      setModel(result.assistant.local.model || model);
    }
  };

  useEffect(() => {
    let active = true;
    void fetch(`/api/harness?project=${encodeURIComponent(project)}&action=assistant`, { cache: "no-store" })
      .then(async (response) => { const result = await response.json() as { assistant?: AssistantStatus; error?: string }; if (!response.ok || !result.assistant) throw new Error(result.error || "读取账号和模型状态失败"); return result.assistant; })
      .then((result) => { if (active) { setAssistant(result); if (result.local.configured) { setBaseUrl(result.local.baseUrl || ""); setModel(result.local.model || ""); } } })
      .catch((failure) => { if (active) setError(failure instanceof Error ? failure.message : "读取账号和模型状态失败"); });
    return () => { active = false; };
  }, [project]);

  useEffect(() => {
    if (!loginUrl) return;
    const timer = window.setInterval(() => {
      void fetch(`/api/harness?project=${encodeURIComponent(project)}&action=assistant`, { cache: "no-store" })
        .then(async (response) => { const result = await response.json() as { assistant?: AssistantStatus }; if (response.ok && result.assistant) { setAssistant(result.assistant); if (result.assistant.codex.authenticated) { setMessage("Codex 登录已完成，可以返回聊天页面使用。"); setLoginUrl(""); } } })
        .catch(() => undefined);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [loginUrl, project]);

  const post = async (payload: Record<string, unknown>) => {
    const response = await fetch(`/api/harness?project=${encodeURIComponent(project)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    const result = await response.json() as { login?: { authorizationUrl?: string; verificationUrl?: string; deviceCode?: string }; error?: string; local?: { models?: string[]; selectedModelAvailable?: boolean }; assistant?: unknown };
    if (!response.ok) throw new Error(result.error || "设置操作失败");
    return result;
  };

  const login = async () => {
    setError(""); setMessage("");
    try {
      const result = await post({ action: "codex-login" });
      const url = result.login?.authorizationUrl || result.login?.verificationUrl || "";
      setLoginUrl(url); setLoginCode(result.login?.deviceCode || "");
      if (!url) throw new Error("Codex 未返回登录地址");
      setMessage("已创建官方登录会话。点击下面的链接完成登录，之后回来刷新状态。");
    } catch (failure) { setError(failure instanceof Error ? failure.message : "启动 Codex 登录失败"); }
  };

  const saveModel = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setChecking(true); setError(""); setMessage("");
    try {
    const result = await post({ action: "local-model-save", config: { baseUrl, model, ...(apiKey ? { apiKey } : {}) } });
      setApiKey(""); setMessage(`本地模型已连接。${result.local?.models?.length ? `检测到 ${result.local.models.length} 个模型。` : "连接成功。"}`);
      await refresh();
    } catch (failure) { setError(failure instanceof Error ? failure.message : "连接本地模型失败"); }
    finally { setChecking(false); }
  };

  const testModel = async () => {
    setChecking(true); setError(""); setMessage("");
    try {
      const result = await post({ action: "local-model-test", config: { baseUrl, model, ...(apiKey ? { apiKey } : {}) } });
      setMessage(`连接成功${result.local?.models?.length ? `，服务提供 ${result.local.models.length} 个模型` : ""}${result.local?.selectedModelAvailable ? "，已找到所选模型" : ""}。`);
    } catch (failure) { setError(failure instanceof Error ? failure.message : "连接测试失败"); }
    finally { setChecking(false); }
  };

  const clearModel = async () => {
    setChecking(true); setError(""); setMessage("");
    try { await post({ action: "local-model-clear" }); setApiKey(""); setMessage("已清除本机保存的模型连接。"); await refresh(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "清除本地模型设置失败"); }
    finally { setChecking(false); }
  };

  const logout = async () => {
    setChecking(true); setError(""); setMessage("");
    try { await post({ action: "codex-logout" }); setMessage("已退出 Codex 登录。"); await refresh(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "退出 Codex 失败"); }
    finally { setChecking(false); }
  };

  const connections: Array<[string, string, boolean | undefined]> = [
    ["数据目录", "HARNESS_MCP_DATA_DIR", status?.dataDirectoryConfigured],
    ["项目仓库", "HARNESS_MCP_REPOSITORY_ROOT", status?.repositoryConfigured],
    ["托管 Worktree", "HARNESS_MCP_MANAGED_WORKTREE_ROOT", status?.managedWorktreeConfigured],
    ["用户端 API", "harness_ui_api", status?.userApiBuilt],
  ];

  return <main className="harness-settings-page">
    <header className="harness-page-title"><small>账号、模型与连接</small><h1>设置</h1><p>登录 Codex，或连接本机运行的 Ollama、LM Studio 等 OpenAI 兼容模型服务。</p></header>
    {error ? <p className="harness-settings-feedback is-error" role="alert">{error}</p> : null}
    {message ? <p className="harness-settings-feedback" role="status">{message}</p> : null}
    <div className="harness-settings-grid">
      <section className="harness-settings-card"><div><div><small>身份与认证</small><h2>Codex / ChatGPT 登录</h2></div><span className={`harness-settings-badge${assistant?.codex.authenticated ? " is-ready" : " is-unavailable"}`}>{assistant?.codex.authenticated ? "已登录" : assistant?.codex.available ? "未登录" : "未安装"}</span></div>
        <p>使用 Codex 官方 App Server OAuth。认证凭据交给 Codex 自己管理，Harness 不读取或保存密码和令牌。</p>
        {assistant?.codex.accountLabel ? <p className="harness-settings-account">当前账号：{assistant.codex.accountLabel}</p> : null}
        {!assistant?.codex.authenticated ? <button className="harness-primary-button" type="button" onClick={() => void login()} disabled={!assistant?.codex.available || checking}>使用 Codex 登录</button> : <button className="harness-secondary-button" type="button" onClick={() => void logout()} disabled={checking}>退出登录</button>}
        {loginUrl ? <div className="harness-settings-login-link"><a href={loginUrl} target="_blank" rel="noreferrer">继续 Codex 官方登录</a>{loginCode ? <p>设备验证码：<code>{loginCode}</code></p> : null}<button className="harness-text-button" type="button" onClick={() => void refresh()}>我已完成登录，刷新状态</button></div> : null}
        {assistant?.codex.error ? <small className="harness-settings-runtime-error">{assistant.codex.error}</small> : null}
      </section>
      <section className="harness-settings-card"><div><div><small>模型提供方</small><h2>本地模型连接</h2></div><span className={`harness-settings-badge${assistant?.local.configured ? " is-ready" : " is-unavailable"}`}>{assistant?.local.configured ? "已配置" : "未连接"}</span></div>
        <p>模型服务需在本机运行，并提供 OpenAI 兼容 API。Ollama 默认地址为 <code>http://localhost:11434/v1</code>；LM Studio 可填写其本机服务器地址。</p>
        <form className="harness-local-model-form" onSubmit={(event) => void saveModel(event)}>
          <label>本机 API 地址<input aria-label="本机 API 地址" value={baseUrl} onChange={(event) => setBaseUrl(event.target.value)} placeholder="http://localhost:11434/v1" autoComplete="url" required /></label>
          <label>模型名称<input aria-label="模型名称" value={model} onChange={(event) => setModel(event.target.value)} placeholder="例如 qwen2.5:7b" required /></label>
          <label>API Key（可选）<input aria-label="本地模型 API Key" type="password" value={apiKey} onChange={(event) => setApiKey(event.target.value)} placeholder="仅服务要求时填写" autoComplete="new-password" /></label>
          <div className="harness-settings-form-actions"><button className="harness-secondary-button" type="button" onClick={() => void testModel()} disabled={checking || !baseUrl || !model}>测试连接</button><button className="harness-primary-button" type="submit" disabled={checking || !baseUrl || !model}>{checking ? "连接中…" : "保存并连接"}</button>{assistant?.local.configured ? <button className="harness-text-button" type="button" onClick={() => void clearModel()} disabled={checking}>清除</button> : null}</div>
        </form>
        <small className="harness-settings-security-note">仅允许访问 localhost / 127.0.0.1 / ::1。设置保存在本机用户配置目录，权限为 0600；API Key 不会返回前端、写入项目文档或浏览器存储。{assistant?.local.apiKeyConfigured ? "API Key 已保存；留空会继续使用已保存密钥。" : ""}</small>
      </section>
      <section className="harness-settings-card harness-settings-card--connection"><div><div><small>Harness 服务</small><h2>工单与 Agent MCP 连接</h2></div><span className={`harness-settings-badge${status?.ready ? " is-ready" : " is-unavailable"}`}>{status?.ready ? "已连接" : "未连接"}</span></div><p>工作台和 Agent STDIO MCP 必须共用同一个工单数据目录；Backend 使用的路径由本机环境变量提供。</p>
        <div className="harness-settings-env">{connections.map(([label, key, ready]) => <div key={key}><span>{label}</span><code>{key}</code><small className={ready ? "is-configured" : ""}>{ready ? "已配置" : "未配置"}</small></div>)}</div>
        <p className="harness-settings-note">数据目录、项目仓库和托管 Worktree 必须彼此独立；Backend 与 Agent MCP 的数据目录必须完全相同。</p>
      </section>
    </div>
  </main>;
}
