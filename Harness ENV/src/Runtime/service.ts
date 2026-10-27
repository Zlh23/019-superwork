import { appendFile, chmod, copyFile, mkdir, readFile, readdir, rename, unlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { callHarnessMcpTool, closeHarnessMcp, listHarnessMcpTools, openHarnessMcp } from "./backendMcpClient.js";

type Message = { role: "user" | "assistant"; content: string; turnId?: string; provider?: string };
export type HarnessRole = { id: string; name: string; description: string; provider: "local"; model: string; allowedTools: string[]; rolePrompt: string; createdAt: string; updatedAt: string };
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
    return Array.isArray(parsed) ? parsed.filter((item) => item && typeof item.id === "string" && item.provider === "local").map((item) => ({ ...item, allowedTools: Array.isArray(item.allowedTools) ? item.allowedTools.filter((name: unknown): name is string => typeof name === "string") : [] })) as HarnessRole[] : [];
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
  const allowedTools = Array.isArray(input.allowedTools) ? [...new Set(input.allowedTools.filter((name): name is string => typeof name === "string" && /^[a-zA-Z0-9_.-]{1,120}$/.test(name)))] : [];
  if (!name || name.length > 80) throw new Error("角色名称必须为 1–80 个字符");
  if (description.length > 500) throw new Error("角色说明不能超过 500 个字符");
  if (!rolePrompt || rolePrompt.length > 20_000) throw new Error("角色提示词必须为 1–20000 个字符");
  if (!model || model.length > 200) throw new Error("角色必须绑定有效模型");
  if (Array.isArray(input.allowedTools) && allowedTools.length !== input.allowedTools.length) throw new Error("角色工具清单包含无效项目");
  if (allowedTools.length > 100) throw new Error("每个角色最多允许 100 个工具");
  return { name, description, provider: "local" as const, model, allowedTools, rolePrompt };
}
async function validateRoleModel(model: string) {
  const models = await localModels((await readSettings()) || (() => { throw new Error("请先配置本地模型"); })());
  const selected = models.find((item: any) => item.model === model);
  if (!selected) throw new Error("所选模型不在本地 API 当前模型列表中");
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
  try {
    while (true) {
      const response = await fetch(`${input.config.baseUrl}/chat/completions`, {
        method: "POST", headers, signal: input.signal, cache: "no-store",
        body: JSON.stringify({ model: input.model, stream: false, messages, ...(tools.length ? { tools, tool_choice: "auto" } : {}) }),
      });
      if (!response.ok) throw new Error(`本地模型请求失败（HTTP ${response.status}）`);
      const payload = await response.json() as any;
      const choice = payload?.choices?.[0];
      if (!choice?.message) throw new Error("本地模型返回了无效的聊天响应");
      const assistant = choice.message;
      const calls = Array.isArray(assistant.tool_calls) ? assistant.tool_calls : [];
      if (!calls.length) {
        const answer = typeof assistant.content === "string" ? assistant.content : Array.isArray(assistant.content) ? assistant.content.map((part: any) => typeof part?.text === "string" ? part.text : "").join("") : "";
        if (!answer) throw new Error("本地模型没有返回助手消息");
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

function json(value: unknown, status = 200) { return Response.json(value, { status, headers: { "cache-control": "no-store" } }); }
export async function handleRequest(method: string, url: URL, rawBody: string) {
  if (method === "GET" && url.pathname === "/api/health") return json({ ready: true });
  if (url.pathname !== "/api/harness") return json({ error: "Not found" }, 404);
  if (method === "GET") {
    const action = url.searchParams.get("action") || "conversations";
    if (action === "assistant") {
      const config = await readSettings();
      return json({ local: { configured: !!config, config: config ? { baseUrl: config.baseUrl } : null } });
    }
    if (action === "models") {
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
    await validateRoleModel(draft.model);
    if (draft.allowedTools.length) {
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
    if (conversation && conversation.provider !== "local") return json({ error: "这条历史对话来自当前不支持的模型连接；可查看记录，请新建本地模型对话继续。" }, 409);
    if (!conversation) {
      const selectedRole = typeof body.roleId === "string" ? await findRole(body.roleId) : null;
      if (!selectedRole) return json({ error: "请先选择一个 Harness 角色" }, 400);
      conversation = { id, title: message.slice(0, 80), provider: "local", model: selectedRole.model, roleId: selectedRole.id, roleSnapshot: selectedRole, rolePromptApplied: false, createdAt: now, updatedAt: now };
    }
    else if (conversation.title === "新对话") conversation.title = message.slice(0, 80);
    const role = conversation.roleSnapshot;
    if (!role || role.provider !== "local") return json({ error: "当前对话没有有效的本地模型角色；请新建对话并选择本地模型角色。" }, 409);
    const provider = "local" as const;
    const model = role.model || conversation.model;
    if (!model) return json({ error: "当前对话没有可用模型，请新建对话并选择角色" }, 400);
    conversation.provider = provider; conversation.model = model; conversation.activeTurnId = turnId; conversation.updatedAt = now;
    await writeConversation(conversation);
    const oldMessages = await readMessages(id);
    const initialRolePrompt = !conversation.rolePromptApplied ? role?.rolePrompt || "" : "";
    await appendMessage(id, { role: "user", content: message, turnId, provider });
    const aborter = new AbortController();
    const stream = new ReadableStream<Uint8Array>({ start(controller) {
      const send = (value: unknown) => { try { controller.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(value)}\n\n`)); } catch { /* closed */ } };
      send({ type: "conversation", conversation });
      void (async () => {
        try {
          let answer = "";
          const config = await readSettings(); if (!config) throw new Error("请先配置本地模型");
          if (!model.trim() || model.length > 200) throw new Error("当前角色没有有效的本地模型");
          answer = await runLocalModelTurn({ config, model, history: oldMessages, message, rolePrompt: initialRolePrompt, allowedTools: role.allowedTools || [], conversationId: id, turnId, signal: aborter.signal, emit: send, projectRoot: workspaceRoot, backendUrl: process.env.ALPHA_BACKEND_URL });
          await appendMessage(id, { role: "assistant", content: answer, turnId, provider });
          conversation!.rolePromptApplied = !!role || conversation!.rolePromptApplied;
          conversation!.activeTurnId = undefined;
          conversation!.updatedAt = new Date().toISOString(); await writeConversation(conversation!); send({ type: "done" });
        } catch (error) {
          conversation!.activeTurnId = undefined;
          conversation!.updatedAt = new Date().toISOString();
          await writeConversation(conversation!).catch(() => undefined);
          send({ type: "error", error: error instanceof Error ? error.message : "聊天请求失败" });
        }
        finally { try { controller.close(); } catch { /* cancelled */ } }
      })();
    }, cancel() { aborter.abort(); } });
    return new Response(stream, { headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-cache, no-transform", connection: "keep-alive" } });
  }
  return json({ error: "不支持的 Harness 操作" }, 400);
}
