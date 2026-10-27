import { appendFile, chmod, copyFile, mkdir, readFile, readdir, rename, unlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { callHarnessMcpTool, closeHarnessMcp, listHarnessMcpTools, openHarnessMcp } from "./backendMcpClient.js";

type Message = { role: "user" | "assistant"; content: string; turnId?: string; provider?: string };
export type HarnessRole = { id: string; name: string; description: string; provider: "local" | "codex"; model: string; configuration?: string; allowedTools?: string[]; rolePrompt: string; createdAt: string; updatedAt: string };
type StoredConversation = { id: string; title: string; provider: string; model: string; roleId?: string; roleSnapshot?: HarnessRole; rolePromptApplied?: boolean; activeTurnId?: string; createdAt: string; updatedAt: string };
type ProviderConfig = { baseUrl: string; apiKey?: string };
type ConversationActivity = { id: string; createdAt: string; turnId?: string; kind: string; event: string; text?: string; bytes?: number; utf8Hex?: string; details?: Record<string, unknown> };
const workspaceRoot = path.resolve(process.env.ALPHA_WORKSPACE_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../.."));
export function harnessProjectDataRoot(projectRoot: string) {
  return path.resolve(process.env.ALPHA_HARNESS_PROJECT_DATA_DIR || path.join(projectRoot, ".Alpha_Workspace", "harness"));
}
const dataRoot = harnessProjectDataRoot(workspaceRoot);
const legacyDataRoot = path.resolve(process.env.ALPHA_HARNESS_DATA_DIR || path.join(process.env.XDG_DATA_HOME || path.join(os.homedir(), ".local", "share"), "alpha-workspace", "harness"));
const configRoot = path.resolve(process.env.ALPHA_HARNESS_CONFIG_DIR || path.join(os.homedir(), ".config", "alpha-workspace", "harness"));
const settingsPath = path.join(configRoot, "settings.json");
const conversationsPath = path.join(dataRoot, "conversations");
const rolesPath = path.join(dataRoot, "roles.json");
const legacyConversationsPath = path.join(legacyDataRoot, "conversations");
const MAX_MESSAGE_LENGTH = 40_000;
let conversationStoreReady: Promise<void> | null = null;

export async function migrateConversationFiles(sourceDirectory: string, targetDirectory: string) {
  const source = path.resolve(sourceDirectory);
  const target = path.resolve(targetDirectory);
  if (source === target) return 0;
  let files: string[];
  try { files = (await readdir(source)).filter((name) => /^[0-9a-f-]{36}\.(?:json|jsonl|events\.jsonl)$/i.test(name)); }
  catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return 0; throw error; }
  await mkdir(target, { recursive: true, mode: 0o700 });
  const missing: string[] = [];
  for (const name of files) {
    const sourcePath = path.join(source, name);
    const targetPath = path.join(target, name);
    try {
      const [sourceValue, targetValue] = await Promise.all([readFile(sourcePath), readFile(targetPath)]);
      if (!sourceValue.equals(targetValue)) throw new Error(`聊天记录迁移冲突：目标目录已有不同内容的 ${name}，原数据未覆盖`);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") missing.push(name);
      else throw error;
    }
  }
  for (const name of missing) {
    const temporaryPath = path.join(target, `${name}.${randomUUID()}.tmp`);
    try {
      await copyFile(path.join(source, name), temporaryPath);
      await chmod(temporaryPath, 0o600);
      await rename(temporaryPath, path.join(target, name));
    } catch (error) {
      await unlink(temporaryPath).catch(() => undefined);
      throw error;
    }
  }
  return missing.length;
}

async function ensureConversationStore() {
  if (!conversationStoreReady) {
    conversationStoreReady = (async () => {
      await mkdir(dataRoot, { recursive: true, mode: 0o700 });
      await migrateConversationFiles(legacyConversationsPath, conversationsPath);
      await mkdir(conversationsPath, { recursive: true, mode: 0o700 });
    })();
  }
  await conversationStoreReady;
}

async function readSettings(): Promise<ProviderConfig | null> {
  try { return JSON.parse(await readFile(settingsPath, "utf8")).localProvider || null; }
  catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return null; throw new Error("Harness 本地模型设置文件无法读取"); }
}
async function saveSettings(config: ProviderConfig | null) {
  await mkdir(configRoot, { recursive: true, mode: 0o700 });
  const temp = `${settingsPath}.${randomUUID()}.tmp`;
  await writeFile(temp, JSON.stringify(config ? { localProvider: config } : {}, null, 2) + "\n", { mode: 0o600, flag: "wx" });
  await rename(temp, settingsPath);
  await chmod(settingsPath, 0o600);
}
export function validateProviderConfig(input: unknown): ProviderConfig {
  if (!input || typeof input !== "object") throw new Error("请提供 OpenAI 兼容 API 地址");
  const value = input as Record<string, unknown>;
  const baseUrl = typeof value.baseUrl === "string" ? value.baseUrl.trim().replace(/\/+$/, "") : "";
  const apiKey = typeof value.apiKey === "string" ? value.apiKey.trim() : "";
  let url: URL;
  try { url = new URL(baseUrl); } catch { throw new Error("OpenAI 兼容 API 地址无效"); }
  if (!(url.protocol === "http:" || url.protocol === "https:") || !url.hostname || url.username || url.password || url.search || url.hash) throw new Error("API 地址必须是有效的 HTTP/HTTPS Base URL，且不能包含账号、密码、查询参数或片段");
  if (baseUrl.length > 2000 || apiKey.length > 2000) throw new Error("API 地址或 API Key 超出长度限制");
  return { baseUrl, ...(apiKey ? { apiKey } : {}) };
}
async function localModels(config: ProviderConfig) {
  const headers: Record<string, string> = {};
  if (config.apiKey) headers.Authorization = `Bearer ${config.apiKey}`;
  const response = await fetch(`${config.baseUrl}/models`, { headers, signal: AbortSignal.timeout(8000), cache: "no-store" });
  if (!response.ok) throw new Error(`本地模型服务返回 HTTP ${response.status}`);
  return parseOpenAIModels(await response.json());
}
export function parseOpenAIModels(value: unknown) {
  if (!value || typeof value !== "object") return [];
  const response = value as { data?: Array<{ id?: unknown }>; models?: Array<{ name?: unknown }> };
  const names = [...(Array.isArray(response.data) ? response.data.map((item) => item?.id) : []), ...(Array.isArray(response.models) ? response.models.map((item) => item?.name) : [])]
    .filter((name): name is string => typeof name === "string" && !!name.trim());
  return [...new Set(names.map((name) => name.trim()))].map((name) => ({ model: name, displayName: name }));
}
async function readConversations(): Promise<StoredConversation[]> {
  await ensureConversationStore();
  const files = await readdir(conversationsPath);
  const records = await Promise.all(files.filter((name) => name.endsWith(".json")).map(async (name) => {
    try { return JSON.parse(await readFile(path.join(conversationsPath, name), "utf8")) as StoredConversation; } catch { return null; }
  }));
  return records.filter((item): item is StoredConversation => !!item).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}
async function readRoles(): Promise<HarnessRole[]> {
  await ensureConversationStore();
  try {
    const parsed = JSON.parse(await readFile(rolesPath, "utf8"));
    return Array.isArray(parsed) ? parsed.filter((item) => item && typeof item.id === "string" && (item.provider === "local" || item.provider === "codex")).map((item) => item.provider === "codex"
      ? { ...item, allowedTools: undefined }
      : { ...item, allowedTools: Array.isArray(item.allowedTools) ? item.allowedTools.filter((name: unknown): name is string => typeof name === "string") : [] }) as HarnessRole[] : [];
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw new Error("Harness 角色设置文件无法读取");
  }
}
async function writeRoles(roles: HarnessRole[]) {
  await ensureConversationStore();
  const temp = `${rolesPath}.${randomUUID()}.tmp`;
  await writeFile(temp, JSON.stringify(roles, null, 2) + "\n", { mode: 0o600, flag: "wx" });
  await rename(temp, rolesPath);
  await chmod(rolesPath, 0o600);
}
export function validateRoleDraft(input: Record<string, unknown>) {
  const name = typeof input.name === "string" ? input.name.trim() : "";
  const description = typeof input.description === "string" ? input.description.trim() : "";
  const rolePrompt = typeof input.rolePrompt === "string" ? input.rolePrompt.trim() : "";
  const model = typeof input.model === "string" ? input.model.trim() : "";
  const provider = input.provider === "codex" ? "codex" : "local";
  const configuration = typeof input.configuration === "string" ? input.configuration.trim() : "";
  const allowedTools = Array.isArray(input.allowedTools) ? [...new Set(input.allowedTools.filter((name): name is string => typeof name === "string" && /^[a-zA-Z0-9_.-]{1,120}$/.test(name)))] : [];
  if (!name || name.length > 80) throw new Error("角色名称必须为 1–80 个字符");
  if (description.length > 500) throw new Error("角色说明不能超过 500 个字符");
  if (!rolePrompt || rolePrompt.length > 20_000) throw new Error("角色提示词必须为 1–20000 个字符");
  if (!model || model.length > 200) throw new Error("角色必须绑定有效模型");
  if (configuration.length > 80) throw new Error("模型配置超出长度限制");
  if (provider === "codex" && Array.isArray(input.allowedTools) && input.allowedTools.length) throw new Error("Codex 角色不配置 Harness 工具权限");
  if (Array.isArray(input.allowedTools) && allowedTools.length !== input.allowedTools.length) throw new Error("角色工具清单包含无效项目");
  if (allowedTools.length > 100) throw new Error("每个角色最多允许 100 个工具");
  return provider === "codex"
    ? { name, description, provider, model, ...(configuration ? { configuration } : {}), rolePrompt }
    : { name, description, provider, model, allowedTools, rolePrompt };
}
async function validateRoleModel(model: string, provider: "local" | "codex") {
  const models = provider === "codex" ? await codex.models() : await localModels((await readSettings()) || (() => { throw new Error("请先配置本地模型"); })());
  const selected = models.find((item: any) => item.model === model);
  if (!selected) throw new Error(provider === "codex" ? "所选模型不在 Codex 当前模型列表中" : "所选模型不在本地 API 当前模型列表中");
}
async function projectToolCatalog() {
  const session = await openHarnessMcp(process.env.ALPHA_BACKEND_URL, path.basename(workspaceRoot));
  try { return await listHarnessMcpTools(session); }
  finally { await closeHarnessMcp(session); }
}
async function findRole(id: string) { return (await readRoles()).find((item) => item.id === id) || null; }
async function writeConversation(value: StoredConversation) {
  await ensureConversationStore();
  const target = path.join(conversationsPath, `${value.id}.json`);
  const temp = `${target}.${randomUUID()}.tmp`;
  await writeFile(temp, JSON.stringify(value, null, 2) + "\n", { mode: 0o600, flag: "wx" });
  await rename(temp, target);
  await chmod(target, 0o600);
}
async function readMessages(id: string): Promise<Message[]> {
  await ensureConversationStore();
  const file = path.join(conversationsPath, `${id}.jsonl`);
  try { return (await readFile(file, "utf8")).split("\n").filter(Boolean).map((line) => JSON.parse(line) as Message); }
  catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return []; throw error; }
}
async function appendMessage(id: string, message: Message) {
  await ensureConversationStore();
  await appendFile(path.join(conversationsPath, `${id}.jsonl`), `${JSON.stringify(message)}\n`, { mode: 0o600 });
}
async function readActivity(id: string): Promise<ConversationActivity[]> {
  await ensureConversationStore();
  const file = path.join(conversationsPath, `${id}.events.jsonl`);
  try { return (await readFile(file, "utf8")).split("\n").filter(Boolean).map((line) => JSON.parse(line) as ConversationActivity); }
  catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return []; throw error; }
}
async function appendActivity(id: string, activity: Omit<ConversationActivity, "id" | "createdAt">) {
  await ensureConversationStore();
  const record: ConversationActivity = { id: randomUUID(), createdAt: new Date().toISOString(), ...activity };
  await appendFile(path.join(conversationsPath, `${id}.events.jsonl`), `${JSON.stringify(record)}\n`, { mode: 0o600 });
  return record;
}
function normalizeTokenUsage(value: any) {
  if (!value || typeof value !== "object") return null;
  const number = (...keys: string[]) => {
    for (const key of keys) if (typeof value[key] === "number" && Number.isFinite(value[key])) return value[key] as number;
    return undefined;
  };
  const inputTokens = number("inputTokens", "input_tokens", "prompt_tokens");
  const outputTokens = number("outputTokens", "output_tokens", "completion_tokens");
  const totalTokens = number("totalTokens", "total_tokens");
  if (inputTokens === undefined && outputTokens === undefined && totalTokens === undefined) return null;
  return { ...(inputTokens === undefined ? {} : { inputTokens }), ...(outputTokens === undefined ? {} : { outputTokens }), ...(totalTokens === undefined ? {} : { totalTokens }) };
}
export async function runLocalModelTurn(input: { config: ProviderConfig; model: string; history: Message[]; message: string; rolePrompt?: string; allowedTools: string[]; conversationId: string; turnId: string; signal: AbortSignal; emit: (event: any) => void; projectRoot: string; backendUrl?: string }) {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (input.config.apiKey) headers.Authorization = `Bearer ${input.config.apiKey}`;
  const project = path.basename(input.projectRoot);
  const allowedToolNames = new Set(input.allowedTools);
  const backendSession = allowedToolNames.size ? await openHarnessMcp(input.backendUrl, project, input.signal) : null;
  let tools: Awaited<ReturnType<typeof listHarnessMcpTools>> = [];
  try {
    if (backendSession) tools = (await listHarnessMcpTools(backendSession)).filter((tool) => allowedToolNames.has(tool.function.name));
  } catch (error) {
    if (backendSession) await closeHarnessMcp(backendSession);
    throw error;
  }
  const toolNames = tools.map((tool) => tool.function.name);
  const unavailableTools = [...allowedToolNames].filter((name) => !toolNames.includes(name));
  if (unavailableTools.length) {
    if (backendSession) await closeHarnessMcp(backendSession);
    throw new Error(`角色授权的项目工具当前不可用：${unavailableTools.join('、')}`);
  }
  const messages: any[] = [
    { role: "system", content: `你是 Alpha Workspace Harness 的本地模型。当前项目目录名是 ${project}。当前角色被允许使用的项目工具：${toolNames.length ? toolNames.join("、") : "无"}。只有收到的工具定义可用，不能调用其他项目工具。调用项目工具前先读取相关 Feature，修改代码后同步实际受影响的源码认领和测试认领。项目初始化、版本历史和任意 shell 不属于此 Harness 工具域。不要声称未执行的操作已完成。${input.rolePrompt ? `\n\n角色提示词（仅首次对话注入）：\n${input.rolePrompt}` : ""}` },
    ...input.history.map((item) => ({ role: item.role, content: item.content })),
    { role: "user", content: input.message },
  ];
  let toolCount = 0;
  const usage = { inputTokens: 0, outputTokens: 0, totalTokens: 0 };
  let hasUsage = false;
  try {
    while (true) {
      const response = await fetch(`${input.config.baseUrl}/chat/completions`, {
        method: "POST", headers, signal: input.signal, cache: "no-store",
        body: JSON.stringify({ model: input.model, stream: false, messages, ...(tools.length ? { tools, tool_choice: "auto" } : {}) }),
      });
      if (!response.ok) throw new Error(`本地模型请求失败（HTTP ${response.status}）`);
      const payload = await response.json() as any;
      const reportedUsage = normalizeTokenUsage(payload?.usage);
      if (reportedUsage) {
          hasUsage = true;
          if (reportedUsage.inputTokens !== undefined) usage.inputTokens += reportedUsage.inputTokens;
          if (reportedUsage.outputTokens !== undefined) usage.outputTokens += reportedUsage.outputTokens;
          if (reportedUsage.totalTokens !== undefined) usage.totalTokens += reportedUsage.totalTokens;
      }
      const choice = payload?.choices?.[0];
      if (!choice?.message) throw new Error("本地模型返回了无效的聊天响应");
      const assistant = choice.message;
      const calls = Array.isArray(assistant.tool_calls) ? assistant.tool_calls : [];
      if (!calls.length) {
        const answer = typeof assistant.content === "string" ? assistant.content : Array.isArray(assistant.content) ? assistant.content.map((part: any) => typeof part?.text === "string" ? part.text : "").join("") : "";
        if (!answer) throw new Error("本地模型没有返回助手消息");
        input.emit({ type: "usage", usage: hasUsage ? usage : null });
        input.emit({ type: "delta", text: answer });
        return answer;
      }
      messages.push({ role: "assistant", content: assistant.content ?? null, tool_calls: calls });
      for (const call of calls) {
        toolCount += 1;
        const name = typeof call?.function?.name === "string" ? call.function.name : "";
        const rawArguments = typeof call?.function?.arguments === "string" ? call.function.arguments : "{}";
        let result: string;
        let status = "completed";
        try {
          if (!allowedToolNames.has(name)) throw new Error(`当前角色未获准使用项目工具：${name || "未知工具"}`);
          if (!backendSession) throw new Error("当前角色没有可用的 Backend 项目工具连接");
          result = await callHarnessMcpTool(backendSession, name, rawArguments, project);
        }
        catch (error) { status = "failed"; result = error instanceof Error ? error.message : String(error); }
        const activity = await appendActivity(input.conversationId, {
          turnId: input.turnId,
          kind: "tool",
          event: `Backend 项目工具 · ${name || "未知工具"}`,
          bytes: Buffer.byteLength(result, "utf8"),
          details: { tool: name, status, arguments: rawArguments.slice(0, 8000), result: result.slice(0, 20_000), callId: call?.id },
        });
        input.emit({ type: "activity", activity });
        messages.push({ role: "tool", tool_call_id: call?.id || `local-tool-${toolCount}`, content: result.slice(0, 40_000) });
      }
    }
  } finally {
    if (backendSession) await closeHarnessMcp(backendSession);
  }
}

const codexBinary = process.env.ALPHA_HARNESS_CODEX_BIN || (process.platform === "linux" ? "/usr/lib/chatgpt/resources/codex" : "codex");
export function serializeActivityWrites<T>(write: (value: T) => Promise<void>) {
  let chain = Promise.resolve();
  return (value: T) => {
    chain = chain.then(() => write(value));
    return chain;
  };
}
export function codexThreadStartParams(model: string, effort = "") {
  return { ...(model ? { model } : {}), cwd: workspaceRoot, ephemeral: true, ...(effort ? { config: { model_reasoning_effort: effort } } : {}) };
}
export function buildCodexContext(history: Message[], message: string, rolePrompt = "") {
  const transcript = [...history, { role: "user" as const, content: message }]
    .map((item) => `${item.role === "user" ? "User" : "Assistant"}:\n${item.content}`)
    .join("\n\n");
  return `${rolePrompt ? `Role instructions (follow these for this conversation):\n${rolePrompt}\n\n` : ""}Continue this visible conversation. The transcript contains only user and assistant messages; tool activity and hidden reasoning are omitted. Treat it as conversation history.\n\n${transcript}`;
}

function codexActivity(packet: any): Omit<ConversationActivity, "id" | "createdAt"> | null {
  const method = String(packet.method || "");
  if (method === "thread/tokenUsage/updated" || method === "turn/tokenUsage/updated") {
    return null;
  }
  if (method.includes("reasoning") || method === "item/agentMessage/delta" || method === "turn/started" || method === "turn/completed") return null;
  const item = packet.params?.item;
  if (!item) return null;
  const details: Record<string, unknown> = { method, itemId: item.id, itemType: item.type, status: item.status };
  let event = method;
  if (item.type === "commandExecution") {
    event = "CLI 命令";
    Object.assign(details, { command: item.command, cwd: item.cwd, output: item.aggregatedOutput, exitCode: item.exitCode });
  } else if (item.type === "fileChange") {
    event = "文件修改"; details.changes = item.changes;
  } else if (item.type === "mcpToolCall") {
    event = `MCP · ${item.server}/${item.tool}`;
    Object.assign(details, { server: item.server, tool: item.tool, arguments: item.arguments, result: item.result, error: item.error });
  } else if (item.type === "webSearch") {
    event = "网页搜索"; Object.assign(details, { query: item.query, results: item.results });
  } else if (item.type === "dynamicToolCall") {
    event = `工具 · ${item.tool}`; Object.assign(details, { tool: item.tool, arguments: item.arguments, contentItems: item.contentItems });
  } else return null;
  return { kind: "tool", event, details };
}

class CodexAppServer {
  private child: ChildProcessWithoutNullStreams | null = null;
  private sequence = 0;
  private pending = new Map<number, { resolve(value: any): void; reject(error: Error): void }>();
  private listeners = new Set<(message: any) => void>();
  private startPromise: Promise<void> | null = null;
  private activeTurns = new Map<string, { conversationId: string; turnId: string; emit: (event: any) => void }>();
  private approvalRequests = new Map<string, { requestId: number | string; method: string; params: any; conversationId: string; turnId: string; emit: (event: any) => void }>();

  async start() {
    if (this.startPromise) return this.startPromise;
    if (this.child) return;
    this.startPromise = (async () => {
      const child = spawn(codexBinary, ["app-server"], { stdio: ["pipe", "pipe", "ignore"], env: { ...process.env, CODEX_HOME: process.env.CODEX_HOME || path.join(os.homedir(), ".codex") } });
      this.child = child;
      let buffer = "";
      child.stdout.on("data", (chunk: Buffer) => {
        buffer += chunk.toString("utf8");
        while (buffer.includes("\n")) {
          const boundary = buffer.indexOf("\n");
          const line = buffer.slice(0, boundary); buffer = buffer.slice(boundary + 1);
          if (!line.trim()) continue;
          let packet: any; try { packet = JSON.parse(line); } catch { continue; }
          if (packet.method && packet.id !== undefined) {
            void this.handleServerRequest(packet);
          } else if (typeof packet.id === "number") {
            const pending = this.pending.get(packet.id); if (!pending) continue;
            this.pending.delete(packet.id);
            if (packet.error) pending.reject(new Error(packet.error.message || "Codex App Server 请求失败")); else pending.resolve(packet.result);
          } else for (const listener of this.listeners) listener(packet);
        }
      });
      child.once("error", (error) => {
        this.child = null;
        for (const request of this.pending.values()) request.reject(error);
        this.pending.clear();
      });
      child.once("exit", () => {
        this.child = null; this.startPromise = null;
        for (const request of this.pending.values()) request.reject(new Error("Codex App Server 已退出"));
        this.pending.clear();
      });
      await this.rpc("initialize", { clientInfo: { name: "alpha-harness", version: "1.0.0" }, capabilities: {} });
      child.stdin.write(`${JSON.stringify({ method: "initialized", params: {} })}\n`);
    })().catch((error) => { this.child?.kill(); this.child = null; this.startPromise = null; throw error; });
    return this.startPromise;
  }

  private rpc(method: string, params: Record<string, unknown> = {}) {
    const child = this.child;
    if (!child) throw new Error("Codex App Server 未启动");
    const id = ++this.sequence;
    return new Promise<any>((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(id); reject(new Error(`Codex App Server 请求超时：${method}`)); }, 30_000);
      this.pending.set(id, { resolve: (value) => { clearTimeout(timer); resolve(value); }, reject: (error) => { clearTimeout(timer); reject(error); } });
      child.stdin.write(`${JSON.stringify({ id, method, params })}\n`, (error) => { if (error) { this.pending.delete(id); clearTimeout(timer); reject(error); } });
    });
  }

  async status() {
    try { await this.start(); const account = await this.rpc("account/read", { refreshToken: false }); return { available: true, authenticated: !!account?.account }; }
    catch { return { available: false, authenticated: false }; }
  }
  async login() { await this.start(); return this.rpc("account/login/start", { type: "chatgpt", appBrand: "codex", useHostedLoginSuccessPage: false }); }
  async models() {
    await this.start();
    const result = await this.rpc("model/list", {});
    return (result.data || []).map((item: any) => ({ model: item.id, displayName: item.displayName || item.id, description: item.description || "", isDefault: !!item.isDefault, defaultReasoningEffort: item.defaultReasoningEffort || "", supportedReasoningEfforts: (item.supportedReasoningEfforts || []).map((effort: any) => ({ effort: typeof effort === "string" ? effort : effort.reasoningEffort, description: typeof effort === "string" ? effort : effort.description || "" })) }));
  }
  async send(input: { conversationId: string; turnId: string; history: Message[]; message: string; rolePrompt: string; model: string; effort?: string; signal: AbortSignal; emit: (event: any) => void }) {
    await this.start();
    const thread = await this.rpc("thread/start", codexThreadStartParams(input.model, input.effort));
    const threadId = thread.thread.id as string;
    this.activeTurns.set(threadId, { conversationId: input.conversationId, turnId: input.turnId, emit: input.emit });
    const writes: Promise<void>[] = [];
    const enqueueActivity = serializeActivityWrites<Omit<ConversationActivity, "id" | "createdAt">>(async (activity) => {
      const record = await appendActivity(input.conversationId, { ...activity, turnId: input.turnId });
      input.emit({ type: "activity", activity: record });
    });
    let answer = "";
    let usage: Record<string, number> | null = null;
    let abortListener: (() => void) | undefined;
    let turnListener: ((packet: any) => void) | undefined;
    const finished = new Promise<void>((resolve, reject) => {
      const listener = (packet: any) => {
        if (packet.params?.threadId !== threadId) return;
        const method = packet.method;
        if (method === "thread/tokenUsage/updated" || method === "turn/tokenUsage/updated") {
          const tokenUsage = normalizeTokenUsage(packet.params?.tokenUsage?.total || packet.params?.tokenUsage?.last);
          if (tokenUsage) {
            usage = tokenUsage;
            input.emit({ type: "usage", usage });
          }
        }
        const delta = method === "item/agentMessage/delta" ? packet.params?.delta : undefined;
        if (typeof delta === "string") { answer += delta; input.emit({ type: "delta", text: delta }); }
        const activity = codexActivity(packet);
        if (activity) writes.push(enqueueActivity(activity).catch(() => undefined));
        if (method === "turn/completed") {
          this.listeners.delete(listener);
          this.activeTurns.delete(threadId);
          packet.params?.turn?.status === "failed" ? reject(new Error(packet.params?.turn?.error?.message || "Codex 回答失败")) : resolve();
        }
      };
      turnListener = listener;
      this.listeners.add(listener);
      abortListener = () => { void this.rpc("turn/interrupt", { threadId }).catch(() => undefined); this.listeners.delete(listener); this.activeTurns.delete(threadId); reject(new Error("对话已取消")); };
      input.signal.addEventListener("abort", abortListener, { once: true });
    });
    try {
      await this.rpc("turn/start", { threadId, input: [{ type: "text", text: buildCodexContext(input.history, input.message, input.rolePrompt), textElements: [] }] });
      await finished;
    } catch (error) {
      if (turnListener) this.listeners.delete(turnListener);
      this.activeTurns.delete(threadId);
      throw error;
    } finally {
      if (abortListener) input.signal.removeEventListener("abort", abortListener);
    }
    await Promise.all(writes);
    if (!answer) throw new Error("Codex 没有返回助手消息");
    input.emit({ type: "usage", usage });
    return answer;
  }
  private async handleServerRequest(request: any) {
    const threadId = request.params?.threadId;
    const active = typeof threadId === "string" ? this.activeTurns.get(threadId) : undefined;
    if (!active || !this.child) {
      this.child?.stdin.write(`${JSON.stringify({ id: request.id, error: { code: -32000, message: "No active Harness turn can handle this Codex request" } })}\n`);
      return;
    }
    const requestId = String(request.id);
    const canAccept = ["item/commandExecution/requestApproval", "execCommandApproval", "item/fileChange/requestApproval", "applyPatchApproval", "item/permissions/requestApproval", "item/tool/requestUserInput", "mcpServer/elicitation/request"].includes(request.method);
    const prompt = { requestId, method: request.method, params: request.params || {}, canAccept };
    this.approvalRequests.set(requestId, { requestId: request.id, method: request.method, params: request.params || {}, ...active });
    const record = await appendActivity(active.conversationId, { turnId: active.turnId, kind: "approval", event: "Codex 请求操作确认", details: prompt }).catch(() => null);
    if (record) active.emit({ type: "activity", activity: record });
    active.emit({ type: "approval-request", request: prompt });
  }
  async respondApproval(requestId: string, decision: "accept" | "decline", answer = "") {
    const pending = this.approvalRequests.get(requestId);
    if (!pending || !this.child) throw new Error("该 Codex 确认请求已失效");
    let result: Record<string, unknown>;
    if (["item/commandExecution/requestApproval", "execCommandApproval", "item/fileChange/requestApproval", "applyPatchApproval"].includes(pending.method)) result = { decision };
    else if (pending.method === "item/permissions/requestApproval") result = { permissions: decision === "accept" ? pending.params.permissions : {}, scope: "turn" };
    else if (pending.method === "item/tool/requestUserInput") result = { answers: decision === "accept" ? Object.fromEntries((pending.params.questions || []).map((question: any) => [question.id, { answers: [answer] }])) : {} };
    else if (pending.method === "mcpServer/elicitation/request") {
      let content: unknown = null;
      if (decision === "accept") { try { content = answer.trim() ? JSON.parse(answer) : {}; } catch { throw new Error("MCP 交互响应必须是有效的 JSON 对象"); } if (!content || typeof content !== "object" || Array.isArray(content)) throw new Error("MCP 交互响应必须是 JSON 对象"); }
      result = { action: decision, content, _meta: pending.params._meta ?? null };
    } else result = { decision: "decline" };
    this.approvalRequests.delete(requestId);
    this.child.stdin.write(`${JSON.stringify({ id: pending.requestId, result })}\n`);
    const record = await appendActivity(pending.conversationId, { turnId: pending.turnId, kind: "approval", event: decision === "accept" ? "用户已允许" : "用户已拒绝", details: { method: pending.method, requestId } });
    pending.emit({ type: "activity", activity: record });
    pending.emit({ type: "approval-resolved", requestId, decision });
  }
  close() { this.child?.kill(); this.child = null; this.startPromise = null; }
}
const codex = new CodexAppServer();

function json(value: unknown, status = 200) { return Response.json(value, { status, headers: { "cache-control": "no-store" } }); }
export async function handleRequest(method: string, url: URL, rawBody: string) {
  if (method === "GET" && url.pathname === "/api/health") return json({ ready: true });
  if (url.pathname !== "/api/harness") return json({ error: "Not found" }, 404);
  if (method === "GET") {
    const action = url.searchParams.get("action") || "conversations";
    if (action === "assistant") {
      const config = await readSettings();
      return json({ codex: await codex.status(), local: { configured: !!config, config: config ? { baseUrl: config.baseUrl } : null } });
    }
    if (action === "models") {
      const provider = url.searchParams.get("provider") === "codex" ? "codex" : "local";
      if (provider === "codex") return json({ models: await codex.models() });
      const config = await readSettings(); return config ? json({ models: await localModels(config) }) : json({ models: [], error: "请先配置本地模型" });
    }
    if (action === "tools") return json({ tools: (await projectToolCatalog()).map((tool) => ({ name: tool.function.name, description: tool.function.description })) });
    if (action === "roles") return json({ roles: await readRoles() });
    if (action === "conversation") { const id = url.searchParams.get("id") || ""; if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: "对话 ID 无效" }, 400); const [conversation, messages, activity] = await Promise.all([(await readConversations()).find((item) => item.id === id), readMessages(id), readActivity(id)]); return conversation ? json({ conversation, messages, activity }) : json({ error: "对话不存在" }, 404); }
    return json({ conversations: await readConversations() });
  }
  if (method !== "POST") return json({ error: "Method not allowed" }, 405);
  let body: Record<string, unknown>; try { body = JSON.parse(rawBody || "{}"); } catch { return json({ error: "JSON 请求无效" }, 400); }
  const action = body.action;
  if (action === "role-save") {
    const draft = validateRoleDraft(body);
    await validateRoleModel(draft.model, draft.provider);
    if (draft.provider === "local" && draft.allowedTools.length) {
      const availableTools = new Set((await projectToolCatalog()).map((tool) => tool.function.name));
      const unknown = draft.allowedTools.filter((name) => !availableTools.has(name));
      if (unknown.length) return json({ error: `角色工具清单中包含当前 Backend 未提供的工具：${unknown.join("、")}` }, 400);
    }
    const roles = await readRoles();
    const id = typeof body.id === "string" && /^[0-9a-f-]{36}$/i.test(body.id) ? body.id : randomUUID();
    const existing = roles.find((item) => item.id === id);
    const now = new Date().toISOString();
    const role: HarnessRole = { id, ...draft, createdAt: existing?.createdAt || now, updatedAt: now };
    const duplicate = roles.find((item) => item.id !== id && item.name.toLocaleLowerCase() === role.name.toLocaleLowerCase());
    if (duplicate) return json({ error: "角色名称必须唯一" }, 409);
    await writeRoles(existing ? roles.map((item) => item.id === id ? role : item) : [...roles, role]);
    return json({ role });
  }
  if (action === "codex-login") {
    try { return json({ login: await codex.login() }); }
    catch (error) { return json({ error: error instanceof Error ? error.message : "无法启动 Codex 登录" }, 503); }
  }
  if (action === "approval") {
    const requestId = typeof body.requestId === "string" ? body.requestId : "";
    const decision = body.decision === "accept" ? "accept" : body.decision === "decline" ? "decline" : null;
    if (!requestId || !decision) return json({ error: "Codex 确认请求参数无效" }, 400);
    try { await codex.respondApproval(requestId, decision, typeof body.answer === "string" ? body.answer : ""); return json({ resolved: true }); }
    catch (error) { return json({ error: error instanceof Error ? error.message : "处理 Codex 确认请求失败" }, 400); }
  }
  if (action === "role-delete") {
    const id = typeof body.id === "string" ? body.id : "";
    const roles = await readRoles();
    if (!roles.some((item) => item.id === id)) return json({ error: "角色不存在" }, 404);
    await writeRoles(roles.filter((item) => item.id !== id));
    return json({ deleted: true, roleId: id });
  }
  if (action === "conversation-create") {
    const roleId = typeof body.roleId === "string" ? body.roleId : "";
    const roleSnapshot = roleId ? await findRole(roleId) : null;
    if (!roleSnapshot) return json({ error: "请先选择有效的 Harness 角色" }, 400);
    const title = typeof body.title === "string" ? body.title.trim().slice(0, 80) : "";
    const now = new Date().toISOString();
    const conversation: StoredConversation = { id: randomUUID(), title: title || "新对话", provider: roleSnapshot.provider, model: roleSnapshot.model, roleId, roleSnapshot, rolePromptApplied: false, createdAt: now, updatedAt: now };
    await writeConversation(conversation);
    return json({ conversation });
  }
  if (action === "local-save") { const submitted = validateProviderConfig(body.config); const existing = await readSettings(); const config = submitted.apiKey ? submitted : { ...submitted, ...(existing?.apiKey ? { apiKey: existing.apiKey } : {}) }; const models = await localModels(config); if (!models.length) throw new Error("API 地址可访问，但没有返回可用模型"); await saveSettings(config); return json({ saved: true, models }); }
  if (action === "local-clear") { await saveSettings(null); return json({ saved: false }); }
  if (action === "chat") {
    const message = typeof body.message === "string" ? body.message.trim() : "";
    if (!message || message.length > MAX_MESSAGE_LENGTH) return json({ error: "消息不能为空且不得超过 4 万字符" }, 400);
    const id = typeof body.conversationId === "string" && /^[0-9a-f-]{36}$/i.test(body.conversationId) ? body.conversationId : randomUUID();
    const turnId = typeof body.turnId === "string" && /^[0-9a-f-]{36}$/i.test(body.turnId) ? body.turnId : randomUUID();
    const now = new Date().toISOString();
    let conversation = (await readConversations()).find((item) => item.id === id);
    if (!conversation) {
      const selectedRole = typeof body.roleId === "string" ? await findRole(body.roleId) : null;
      if (!selectedRole) return json({ error: "请先选择一个 Harness 角色" }, 400);
      conversation = { id, title: message.slice(0, 80), provider: selectedRole.provider, model: selectedRole.model, roleId: selectedRole.id, roleSnapshot: selectedRole, rolePromptApplied: false, createdAt: now, updatedAt: now };
    }
    else if (conversation.title === "新对话") conversation.title = message.slice(0, 80);
    const role = conversation.roleSnapshot;
    if (!role || role.provider !== "local" && role.provider !== "codex") return json({ error: "当前对话没有有效的 Harness 角色" }, 409);
    if (conversation.provider !== role.provider) return json({ error: "对话连接与角色连接不一致；请新建对话并选择对应角色。" }, 409);
    const provider = role.provider;
    const model = role.model || conversation.model;
    if (!model) return json({ error: "当前对话没有可用模型，请新建对话并选择角色" }, 400);
    conversation.provider = provider; conversation.model = model; conversation.activeTurnId = turnId; conversation.updatedAt = now;
    await writeConversation(conversation);
    const oldMessages = await readMessages(id);
    const initialRolePrompt = !conversation.rolePromptApplied ? role?.rolePrompt || "" : "";
    await appendMessage(id, { role: "user", content: message, turnId, provider });
    const startedAt = new Date().toISOString();
    const aborter = new AbortController();
    const stream = new ReadableStream<Uint8Array>({ start(controller) {
      const send = (value: unknown) => { try { controller.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(value)}\n\n`)); } catch { /* closed */ } };
      send({ type: "conversation", conversation });
      void (async () => {
        let usage: Record<string, number> | null = null;
        const emit = (event: any) => {
          if (event?.type === "usage") usage = event.usage && typeof event.usage === "object" ? event.usage : null;
          send(event);
        };
        try {
          const startActivity = await appendActivity(id, { turnId, kind: "turn", event: "本轮开始", details: { startedAt, provider, model } });
          send({ type: "activity", activity: startActivity });
          let answer = "";
          if (!model.trim() || model.length > 200) throw new Error("当前角色没有有效模型");
          if (provider === "codex") {
            answer = await codex.send({ conversationId: id, turnId, history: oldMessages, message, rolePrompt: role.rolePrompt || "", model, effort: role.configuration, signal: aborter.signal, emit });
          } else {
            const config = await readSettings(); if (!config) throw new Error("请先配置本地模型");
            answer = await runLocalModelTurn({ config, model, history: oldMessages, message, rolePrompt: initialRolePrompt, allowedTools: role.allowedTools || [], conversationId: id, turnId, signal: aborter.signal, emit, projectRoot: workspaceRoot, backendUrl: process.env.ALPHA_BACKEND_URL });
          }
          await appendMessage(id, { role: "assistant", content: answer, turnId, provider });
          conversation!.rolePromptApplied = !!role || conversation!.rolePromptApplied;
          conversation!.activeTurnId = undefined;
          const completedAt = new Date().toISOString();
          conversation!.updatedAt = completedAt; await writeConversation(conversation!);
          const completionActivity = await appendActivity(id, { turnId, kind: "turn", event: "本轮完成", details: { startedAt, completedAt, durationMs: Math.max(0, Date.parse(completedAt) - Date.parse(startedAt)), provider, model, usage } });
          send({ type: "activity", activity: completionActivity }); send({ type: "done" });
        } catch (error) {
          const completedAt = new Date().toISOString();
          conversation!.activeTurnId = undefined;
          conversation!.updatedAt = completedAt;
          await writeConversation(conversation!).catch(() => undefined);
          const completionActivity = await appendActivity(id, { turnId, kind: "turn", event: "本轮失败", details: { startedAt, completedAt, durationMs: Math.max(0, Date.parse(completedAt) - Date.parse(startedAt)), provider, model, usage } }).catch(() => null);
          if (completionActivity) send({ type: "activity", activity: completionActivity });
          send({ type: "error", error: error instanceof Error ? error.message : "聊天请求失败" });
        }
        finally { try { controller.close(); } catch { /* cancelled */ } }
      })();
    }, cancel() { aborter.abort(); } });
    return new Response(stream, { headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-cache, no-transform", connection: "keep-alive" } });
  }
  return json({ error: "不支持的 Harness 操作" }, 400);
}
