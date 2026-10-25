import { EventEmitter } from "node:events";
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { createInterface } from "node:readline";
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";

type Json = Record<string, unknown>;
type Pending = { resolve: (value: Json) => void; reject: (error: Error) => void; timer: NodeJS.Timeout };
type LocalProvider = { baseUrl: string; model: string; apiKey?: string };
export type ChatModelOption = { model: string; displayName: string; description: string; isDefault: boolean; defaultReasoningEffort: string | null; supportedReasoningEfforts: Array<{ effort: string; description: string }> };
const CONFIG_NAME = "settings.json";
const MAX_MESSAGE_LENGTH = 40_000;
const MAX_LOCAL_SESSIONS = 100;
const LOCAL_SESSION_TTL_MS = 4 * 60 * 60 * 1000;
const localSessions = new Map<string, { messages: Array<{ role: "user" | "assistant"; content: string }>; touchedAt: number }>();

function codexHome() {
  return path.resolve(process.env.CODEX_HOME?.trim() || path.join(os.homedir(), ".codex"));
}

function codexBinary(): string | null {
  const explicit = process.env.HARNESS_CODEX_BIN?.trim();
  const candidates = [explicit, process.platform === "linux" ? "/usr/lib/chatgpt/resources/codex" : null,
    ...((process.env.PATH || "").split(path.delimiter).flatMap((directory) => process.platform === "win32"
      ? [path.join(directory, "codex.exe"), path.join(directory, "codex.cmd")]
      : [path.join(directory, "codex")]))].filter((item): item is string => !!item);
  return candidates.find((candidate) => {
    try { return fs.statSync(candidate).isFile(); } catch { return false; }
  }) || null;
}

function configPath() {
  const root = process.env.HARNESS_CHAT_CONFIG_DIR?.trim() || path.join(os.homedir(), ".config", "alpha-workspace", "harness");
  return path.join(path.resolve(root), CONFIG_NAME);
}

function normalizedProvider(input: unknown): LocalProvider {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("本地模型配置无效");
  const value = input as Record<string, unknown>;
  const baseUrl = typeof value.baseUrl === "string" ? value.baseUrl.trim().replace(/\/+$/, "") : "";
  const model = typeof value.model === "string" ? value.model.trim() : "";
  const apiKey = typeof value.apiKey === "string" ? value.apiKey.trim() : "";
  if (!baseUrl || !model || baseUrl.length > 500 || model.length > 200 || apiKey.length > 2000) throw new Error("请提供有效的本地模型地址和模型名称");
  let url: URL;
  try { url = new URL(baseUrl); } catch { throw new Error("模型地址必须是有效的本地 HTTP 地址"); }
  if (url.protocol !== "http:" || url.username || url.password || url.search || url.hash || !isLoopbackHost(url.hostname)) {
    throw new Error("为避免把本机模型凭据发送到外部，地址必须是 localhost、127.0.0.1 或 ::1 上的 HTTP 服务");
  }
  return { baseUrl: url.toString().replace(/\/$/, ""), model, ...(apiKey ? { apiKey } : {}) };
}

function isLoopbackHost(hostname: string) {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  return host === "localhost" || host === "::1" || host.startsWith("127.");
}

async function readLocalProvider(): Promise<LocalProvider | null> {
  try {
    const raw = JSON.parse(await fsp.readFile(configPath(), "utf8")) as { localProvider?: unknown };
    return normalizedProvider(raw.localProvider);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    if (error instanceof SyntaxError) throw new Error("本地 Harness 设置文件格式损坏");
    if (error instanceof Error && error.message.includes("本地模型")) return null;
    throw error;
  }
}

async function writeLocalProvider(provider: LocalProvider | null) {
  const file = configPath();
  await fsp.mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
  const payload = JSON.stringify(provider ? { localProvider: provider } : {}, null, 2) + "\n";
  const temporary = `${file}.${randomUUID()}.tmp`;
  await fsp.writeFile(temporary, payload, { mode: 0o600, flag: "wx" });
  try { await fsp.rename(temporary, file); await fsp.chmod(file, 0o600); }
  catch (error) { await fsp.rm(temporary, { force: true }); throw error; }
}

class CodexAppServer extends EventEmitter {
  private child: ChildProcessWithoutNullStreams | null = null;
  private pending = new Map<number, Pending>();
  private nextId = 0;
  private startPromise: Promise<void> | null = null;
  private sessions = new Map<string, { threadId: string; model: string; reasoningEffort: string; cwd: string }>();

  available() { return codexBinary() !== null; }

  private async ensureStarted() {
    if (this.child && this.child.exitCode === null) return;
    if (this.startPromise) return this.startPromise;
    const binary = codexBinary();
    if (!binary) throw new Error("找不到 Codex CLI；请安装 Codex CLI，或设置 HARNESS_CODEX_BIN 指向 codex 可执行文件");
    this.startPromise = (async () => {
      await fsp.mkdir(codexHome(), { recursive: true, mode: 0o700 });
      const child = spawn(binary, ["app-server"], {
        cwd: os.tmpdir(),
        env: { PATH: process.env.PATH || "", HOME: os.homedir(), CODEX_HOME: codexHome() },
        stdio: ["pipe", "pipe", "pipe"],
        windowsHide: true,
      });
      this.child = child;
      const lines = createInterface({ input: child.stdout });
      lines.on("line", (line) => this.receive(line));
      child.stderr.on("data", () => { /* diagnostics may contain local paths; never forward them to UI */ });
      child.once("error", (error) => this.fail(error));
      child.once("close", (code) => this.fail(new Error(`Codex App Server 已退出（${code ?? "unknown"}）`)));
      await this.rpc("initialize", { clientInfo: { name: "alpha-workspace-harness", title: "Alpha Workspace Harness", version: "1.0.0" }, capabilities: { experimentalApi: true } }, 20_000);
      this.notify("initialized", {});
    })().finally(() => { this.startPromise = null; });
    return this.startPromise;
  }

  private receive(line: string) {
    let message: Json;
    try { message = JSON.parse(line) as Json; } catch { return; }
    if (typeof message.id === "number") {
      const pending = this.pending.get(message.id);
      if (!pending) return;
      this.pending.delete(message.id);
      clearTimeout(pending.timer);
      const error = message.error as { message?: string } | undefined;
      if (error) pending.reject(new Error(error.message || "Codex App Server 请求失败"));
      else pending.resolve((message.result || {}) as Json);
      return;
    }
    if (typeof message.method === "string") this.emit("notification", message.method, (message.params || {}) as Json);
  }

  private fail(error: Error) {
    for (const pending of this.pending.values()) { clearTimeout(pending.timer); pending.reject(error); }
    this.pending.clear();
    this.child = null;
    this.sessions.clear();
    this.emit("processError", error);
  }

  private notify(method: string, params: Json) {
    if (!this.child || this.child.exitCode !== null) throw new Error("Codex App Server 未运行");
    this.child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", method, params })}\n`);
  }

  private async rpc(method: string, params: Json = {}, timeoutMs = 30_000): Promise<Json> {
    await this.ensureStarted();
    const child = this.child;
    if (!child || child.exitCode !== null) throw new Error("Codex App Server 未运行");
    const id = ++this.nextId;
    return new Promise<Json>((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(id); reject(new Error("Codex 请求超时")); }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`, (error) => {
        if (!error) return;
        const pending = this.pending.get(id);
        if (!pending) return;
        this.pending.delete(id); clearTimeout(pending.timer); pending.reject(error);
      });
    });
  }

  async status() {
    if (!this.available()) return { available: false, authenticated: false, accountLabel: null as string | null, error: "找不到 Codex CLI" };
    try {
      const result = await this.rpc("account/read", {});
      const account = result.account as Record<string, unknown> | null;
      return { available: true, authenticated: !!account, accountLabel: typeof account?.email === "string" ? account.email : typeof account?.displayName === "string" ? account.displayName : null, error: null };
    } catch (error) {
      return { available: true, authenticated: false, accountLabel: null, error: error instanceof Error ? error.message : "读取 Codex 账号失败" };
    }
  }

  async login() {
    const result = await this.rpc("account/login/start", { type: "chatgpt", appBrand: "codex", codexStreamlinedLogin: false, useHostedLoginSuccessPage: false });
    return { loginId: result.loginId, authorizationUrl: result.authUrl, deviceCode: result.userCode, verificationUrl: result.verificationUrl };
  }

  async logout() { await this.rpc("account/logout", {}); return this.status(); }

  async models(): Promise<ChatModelOption[]> {
    const result = await this.rpc("model/list", { limit: 100, includeHidden: false });
    const data = Array.isArray(result.data) ? result.data as Array<Record<string, unknown>> : [];
    return data.flatMap((entry) => {
      const model = typeof entry.model === "string" ? entry.model : "";
      if (!model || entry.hidden === true) return [];
      const options = Array.isArray(entry.supportedReasoningEfforts) ? entry.supportedReasoningEfforts as Array<Record<string, unknown>> : [];
      return [{
        model,
        displayName: typeof entry.displayName === "string" && entry.displayName ? entry.displayName : model,
        description: typeof entry.description === "string" ? entry.description : "",
        isDefault: entry.isDefault === true,
        defaultReasoningEffort: typeof entry.defaultReasoningEffort === "string" ? entry.defaultReasoningEffort : null,
        supportedReasoningEfforts: options.flatMap((option) => typeof option.reasoningEffort === "string" ? [{ effort: option.reasoningEffort, description: typeof option.description === "string" ? option.description : "" }] : []),
      }];
    });
  }

  close() {
    this.child?.kill();
    this.child = null;
    this.sessions.clear();
    for (const pending of this.pending.values()) { clearTimeout(pending.timer); pending.reject(new Error("Codex App Server 已关闭")); }
    this.pending.clear();
  }

  async sendMessage(conversationId: string, message: string, emit: (event: Json) => void, signal?: AbortSignal, selection: { model?: string; reasoningEffort?: string; cwd: string }) {
    let session = this.sessions.get(conversationId);
    const model = selection.model || "";
    const reasoningEffort = selection.reasoningEffort || "";
    const cwd = selection.cwd;
    if (!session) {
      const thread = await this.rpc("thread/start", {
        ...(model ? { model } : {}),
        cwd, ephemeral: true, sandbox: "read-only", approvalPolicy: "never", disabledPluginIds: [],
        config: { mcp_servers: {}, features: { multi_agent: false }, ...(reasoningEffort ? { model_reasoning_effort: reasoningEffort } : {}) },
        baseInstructions: "This is a standalone chat for the currently selected project. Answer conversationally. Do not invoke tools, read or modify files, or access a workspace.",
      });
      session = { threadId: String((thread.thread as Json).id), model, reasoningEffort, cwd };
      this.sessions.set(conversationId, session);
      emit({ type: "conversation", conversationId });
    } else {
      if (session.cwd !== cwd) {
        await this.rpc("thread/settings/update", { threadId: session.threadId, cwd });
        session = { ...session, cwd };
      }
      if (model && (session.model !== model || session.reasoningEffort !== reasoningEffort)) {
        await this.rpc("thread/resume", { threadId: session.threadId, model, config: { model_reasoning_effort: reasoningEffort || null } });
        session = { ...session, model, reasoningEffort };
      }
      this.sessions.set(conversationId, session);
    }
    const selectedThread = session.threadId;
    let turnError: string | null = null;
    const listener = (method: string, params: Json) => {
      if (params.threadId !== selectedThread) return;
      if (method === "item/agentMessage/delta") emit({ type: "delta", text: params.delta || "" });
      if (method === "turn/completed") {
        const turn = params.turn as Json | undefined;
        if (turn?.status === "failed") turnError = String((turn.error as Json | undefined)?.message || "Codex 回答失败");
        else emit({ type: "done" });
      }
    };
    this.on("notification", listener);
    const abort = () => { void this.rpc("turn/interrupt", { threadId: selectedThread }).catch(() => undefined); };
    signal?.addEventListener("abort", abort, { once: true });
    try {
      const completedTurn = new Promise<void>((resolve, reject) => {
        const completed = (method: string, params: Json) => {
          if (params.threadId !== selectedThread || method !== "turn/completed") return;
          cleanup(); resolve();
        };
        const onAbort = () => { cleanup(); reject(new Error("对话已取消")); };
        const cleanup = () => { this.off("notification", completed); signal?.removeEventListener("abort", onAbort); };
        this.on("notification", completed);
        signal?.addEventListener("abort", onAbort, { once: true });
      });
      await this.rpc("turn/start", { threadId: selectedThread, input: [{ type: "text", text: message, textElements: [] }] });
      await completedTurn;
      if (turnError) throw new Error(turnError);
    } finally {
      this.off("notification", listener);
      signal?.removeEventListener("abort", abort);
    }
  }
}

const codex = new CodexAppServer();

export async function getChatRuntimeStatus() {
  const [codexStatus, localProvider] = await Promise.all([codex.status(), readLocalProvider()]);
  return { codex: codexStatus, local: { configured: !!localProvider, baseUrl: localProvider?.baseUrl || null, model: localProvider?.model || null, apiKeyConfigured: !!localProvider?.apiKey } };
}

export async function startCodexLogin() { return codex.login(); }
export async function logoutCodex() { return codex.logout(); }
export function shutdownChatRuntime() { codex.close(); }

export async function configureLocalModel(input: unknown) {
  const provider = await withSavedApiKey(normalizedProvider(input));
  const result = await probeLocalModel(provider);
  await writeLocalProvider(provider);
  return { configured: true, model: provider.model, models: result.models, apiKeyConfigured: !!provider.apiKey };
}

export async function clearLocalModel() { await writeLocalProvider(null); }

export async function testLocalModel(input?: unknown) {
  const provider = input === undefined ? await readLocalProvider() : await withSavedApiKey(normalizedProvider(input));
  if (!provider) throw new Error("尚未保存本地模型连接配置");
  return probeLocalModel(provider);
}

export async function getChatModelOptions(provider: "codex" | "local") {
  if (provider === "codex") {
    const status = await codex.status();
    if (!status.authenticated) return { models: [], error: status.error || "请先完成 Codex 登录" };
    return { models: await codex.models(), error: null };
  }
  const local = await readLocalProvider();
  if (!local) return { models: [], error: "请先在设置页保存本地模型连接" };
  const result = await probeLocalModel(local);
  return { models: result.models.map((model) => ({ model, displayName: model, description: "", isDefault: model === local.model, defaultReasoningEffort: null, supportedReasoningEfforts: [] })), error: null };
}

async function withSavedApiKey(provider: LocalProvider) {
  if (provider.apiKey) return provider;
  const saved = await readLocalProvider();
  return saved?.baseUrl === provider.baseUrl && saved.apiKey ? { ...provider, apiKey: saved.apiKey } : provider;
}

function pruneLocalSessions() {
  const now = Date.now();
  for (const [id, session] of localSessions) if (now - session.touchedAt > LOCAL_SESSION_TTL_MS) localSessions.delete(id);
  while (localSessions.size >= MAX_LOCAL_SESSIONS) localSessions.delete(localSessions.keys().next().value as string);
}

function localSession(conversationId: string) {
  const id = conversationId.trim();
  if (!id || id.length > 128) throw new Error("对话标识无效");
  pruneLocalSessions();
  let session = localSessions.get(id);
  if (!session) {
    session = { messages: [], touchedAt: Date.now() };
    localSessions.set(id, session);
  }
  session.touchedAt = Date.now();
  return session;
}

async function probeLocalModel(provider: LocalProvider) {
  const url = `${provider.baseUrl}/models`;
  const headers: Record<string, string> = {};
  if (provider.apiKey) headers.Authorization = `Bearer ${provider.apiKey}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(url, { headers, signal: controller.signal, cache: "no-store" });
    if (!response.ok) throw new Error(`本地模型服务返回 HTTP ${response.status}`);
    const result = await response.json() as { data?: Array<{ id?: string }>; models?: Array<{ name?: string }> };
    const models = (result.data || []).map((item) => item.id).filter((item): item is string => !!item);
    models.push(...(result.models || []).map((item) => item.name).filter((item): item is string => !!item));
    return { connected: true, models: [...new Set(models)], selectedModelAvailable: models.includes(provider.model) };
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") throw new Error("连接本地模型超时");
    throw new Error(`连接本地模型失败：${error instanceof Error ? error.message : "未知错误"}`);
  } finally { clearTimeout(timer); }
}

export async function sendChatMessage(input: { provider: "codex" | "local"; conversationId: string; message: string; model?: string; configuration?: string; projectDir: string }, emit: (event: Json) => void, signal?: AbortSignal) {
  const message = input.message.trim();
  if (!message || message.length > MAX_MESSAGE_LENGTH) throw new Error("消息不能为空且不得超过 4 万字符");
  if (input.provider === "codex") {
    const status = await codex.status();
    if (!status.authenticated) throw new Error(status.error || "请先完成 Codex 登录");
    let reasoningEffort = input.configuration || "";
    if (input.model) {
      const selected = (await codex.models()).find((item) => item.model === input.model);
      if (!selected) throw new Error("所选 ChatGPT 模型当前不可用，请刷新模型列表");
      if (!reasoningEffort || reasoningEffort === "default") reasoningEffort = selected.defaultReasoningEffort || "";
      if (reasoningEffort && selected.supportedReasoningEfforts.length && !selected.supportedReasoningEfforts.some((option) => option.effort === reasoningEffort)) throw new Error("所选推理配置不受当前模型支持，请重新选择");
    }
    await codex.sendMessage(input.conversationId || randomUUID(), message, emit, signal, { model: input.model, reasoningEffort, cwd: input.projectDir });
    return;
  }
  const provider = await readLocalProvider();
  if (!provider) throw new Error("请先在设置页保存本地模型连接");
  const model = input.model || provider.model;
  if (!(await probeLocalModel(provider)).models.includes(model)) throw new Error("所选本地模型当前不可用，请刷新模型列表或检查本地服务");
  const session = localSession(input.conversationId || randomUUID());
  session.messages.push({ role: "user", content: message });
  while (session.messages.length > 40) session.messages.shift();
  const userMessageCount = session.messages.length;
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal?.addEventListener("abort", abort, { once: true });
  try {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (provider.apiKey) headers.Authorization = `Bearer ${provider.apiKey}`;
    const temperatures: Record<string, number> = { precise: 0.2, balanced: 0.7, creative: 1 };
    const temperature = input.configuration && input.configuration !== "default" ? temperatures[input.configuration] : undefined;
    if (input.configuration && input.configuration !== "default" && temperature === undefined) throw new Error("本地模型配置无效，请重新选择");
    const response = await fetch(`${provider.baseUrl}/chat/completions`, { method: "POST", headers, signal: controller.signal, cache: "no-store", body: JSON.stringify({ model, stream: true, ...(temperature !== undefined ? { temperature } : {}), messages: session.messages }) });
    if (!response.ok || !response.body) throw new Error(`本地模型请求失败（HTTP ${response.status}）`);
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let assistantText = "";
    let streamFinished = false;
    while (true) {
      const { value, done } = await reader.read();
      buffer += decoder.decode(value || new Uint8Array(), { stream: !done });
      const records = buffer.split("\n"); buffer = records.pop() || "";
      for (const record of records) {
        const line = record.trim();
        if (!line.startsWith("data:")) continue;
        const data = line.slice(5).trim();
        if (data === "[DONE]") { streamFinished = true; break; }
        try {
          const chunk = JSON.parse(data) as { choices?: Array<{ delta?: { content?: string } }> };
          const text = chunk.choices?.[0]?.delta?.content;
          if (text) { assistantText += text; emit({ type: "delta", text }); }
        } catch { /* Ignore non-JSON SSE records. */ }
      }
      if (done || streamFinished) break;
    }
    if (buffer.trim().startsWith("data:")) {
      const data = buffer.trim().slice(5).trim();
      if (data && data !== "[DONE]") {
        try {
          const chunk = JSON.parse(data) as { choices?: Array<{ delta?: { content?: string } }> };
          const text = chunk.choices?.[0]?.delta?.content;
          if (text) { assistantText += text; emit({ type: "delta", text }); }
        } catch { /* Ignore a final incomplete SSE record. */ }
      }
    }
    if (assistantText) session.messages.push({ role: "assistant", content: assistantText });
    session.touchedAt = Date.now();
    emit({ type: "done" });
  } catch (error) {
    session.messages.splice(userMessageCount - 1);
    throw error;
  } finally { signal?.removeEventListener("abort", abort); }
}
