import { randomUUID } from "node:crypto";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";

type Selection = { conversationId?: string; roleId?: string };

function runtimeOrigin(value = process.env.ALPHA_HARNESS_RUNTIME_URL || "http://127.0.0.1:9965") {
  const url = new URL(value);
  if (url.protocol !== "http:" || url.username || url.password || !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname.toLowerCase())) {
    throw new Error("Harness Runtime URL 必须是本机 HTTP 地址");
  }
  return url.origin;
}

async function runtimeRequest(origin: string, pathname: string, init?: RequestInit) {
  const response = await fetch(new URL(pathname, origin), {
    ...init,
    signal: init?.signal || AbortSignal.timeout(15_000),
    cache: "no-store",
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => ({})) as { error?: string };
    throw new Error(payload.error || `Harness Runtime 返回 HTTP ${response.status}`);
  }
  return response;
}

async function runtimeTicketTurn(origin: string, action: "ticket-start" | "ticket-send", ticketId: string, message?: string) {
  const response = await runtimeRequest(origin, "/api/harness", {
    ...jsonBody({ action, ticketId, ...(message ? { message } : {}) }),
    signal: AbortSignal.timeout(10 * 60_000),
  });
  const result = await readEvents(response);
  const ticketResponse = await runtimeRequest(origin, `/api/harness?action=ticket&id=${encodeURIComponent(ticketId)}`);
  const ticketResult = await ticketResponse.json() as { ticket?: unknown; transcript?: { conversation?: unknown; messages?: unknown[]; activity?: unknown[] } | null };
  const transcript = ticketResult.transcript;
  const messages = transcript?.messages || [];
  const finalAssistantMessage = [...messages].reverse().find((item) => item && typeof item === "object" && (item as { role?: unknown }).role === "assistant") as { content?: unknown } | undefined;
  return {
    ticket: ticketResult.ticket,
    conversationId: (transcript?.conversation as { id?: string } | undefined)?.id || (result.conversation as { id?: string } | undefined)?.id,
    conversation: transcript || { conversation: result.conversation, messages: [], activity: result.activity },
    answer: typeof finalAssistantMessage?.content === "string" ? finalAssistantMessage.content : result.answer,
  };
}

function jsonBody(value: unknown) {
  return { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(value) };
}

function toolError(error: unknown) {
  return { isError: true, content: [{ type: "text" as const, text: error instanceof Error ? error.message : String(error) }] };
}

function toolResult(value: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(value) }] };
}

async function readEvents(response: Response) {
  if (!response.body) throw new Error("Harness Runtime 没有返回消息流");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let pending = "";
  let answer = "";
  let conversation: unknown;
  let error = "";
  const activity: unknown[] = [];
  let done = false;
  while (!done) {
    const chunk = await reader.read();
    pending += decoder.decode(chunk.value, { stream: !chunk.done });
    const frames = pending.split(/\r?\n\r?\n/);
    pending = frames.pop() || "";
    for (const frame of frames) {
      const data = frame.split(/\r?\n/).filter(line => line.startsWith("data:")).map(line => line.slice(5).trim()).join("\n");
      if (!data) continue;
      let event: Record<string, unknown>;
      try { event = JSON.parse(data) as Record<string, unknown>; }
      catch { continue; }
      if (event.type === "conversation") conversation = event.conversation;
      else if (event.type === "delta" && typeof event.text === "string") answer += event.text;
      else if (event.type === "activity" && event.activity) activity.push(event.activity);
      else if (event.type === "error") error = typeof event.error === "string" ? event.error : "Harness 对话失败";
      else if (event.type === "done") done = true;
    }
    if (chunk.done) done = true;
  }
  if (error) throw new Error(error);
  return { conversation, answer, activity };
}

export function createHarnessControlMcpHandler(runtimeUrl?: string) {
  const origin = runtimeOrigin(runtimeUrl);
  const selection: Selection = {};
  const server = new McpServer({ name: "alpha-harness-control", version: "1.0.0" });

  server.registerTool("ticket", {
    description: "显式创建、列出、读取或批准 Harness 工单。可创建普通 task，或专用 version_release（标题固定为「更新版本」，Agent 负责更新版本记录、验证、提交、推送 GitHub main 和创建 tag）。创建不会启动工单；工单 Agent 通过专用内部 MCP 提交审核，只有外部调用方可以批准待审核工单。开始和继续对话分别使用 ticket_start、ticket_continue 工具。",
    inputSchema: {
      action: z.enum(["create", "list", "read", "approve"]),
      type: z.enum(["task", "version_release"]).optional(),
      ticketId: z.string().uuid().optional(),
      title: z.string().trim().min(1).max(120).optional(),
      requirement: z.string().trim().min(1).max(40_000).optional(),
    },
  }, async (args) => {
    try {
      if (args.action === "create") {
        const type = args.type || "task";
        if (type === "task" && (!args.title || !args.requirement)) throw new Error("普通工单 create 必须提供 title 和 requirement");
        if (type === "version_release" && args.title && args.title !== "更新版本") throw new Error("版本更新工单标题固定为「更新版本」");
        const response = await runtimeRequest(origin, "/api/harness", jsonBody({ action: "ticket-create", type, ...(args.title ? { title: args.title } : {}), ...(args.requirement ? { requirement: args.requirement } : {}) }));
        return toolResult(await response.json());
      }
      if (args.action === "list") {
        const response = await runtimeRequest(origin, "/api/harness?action=tickets");
        return toolResult(await response.json());
      }
      if (!args.ticketId) throw new Error(`${args.action} 必须提供 ticketId`);
      if (args.action === "read") {
        const response = await runtimeRequest(origin, `/api/harness?action=ticket&id=${encodeURIComponent(args.ticketId)}`);
        return toolResult(await response.json());
      }
      if (args.action === "approve") {
        const response = await runtimeRequest(origin, "/api/harness", jsonBody({ action: "ticket-approve", ticketId: args.ticketId }));
        return toolResult(await response.json());
      }
      throw new Error("不支持的工单操作");
    } catch (error) { return toolError(error); }
  });

  server.registerTool("ticket_start", {
    description: "显式开始一个排队工单，并同步等待 CodeX 工单执行者完整结束本轮对话。工具返回完整工单对话记录、最终回复、活动记录和最新工单字段；Agent 回复完成前此调用不会返回。",
    inputSchema: { ticketId: z.string().uuid() },
  }, async ({ ticketId }) => {
    try { return toolResult(await runtimeTicketTurn(origin, "ticket-start", ticketId)); }
    catch (error) { return toolError(error); }
  });

  server.registerTool("ticket_continue", {
    description: "向执行中的工单执行者继续发送一条消息，并同步等待其完整结束本轮对话。待审核或已通过工单不可继续。工具返回更新后的完整工单对话记录、最终回复、活动记录和最新工单字段；Agent 回复完成前此调用不会返回。",
    inputSchema: { ticketId: z.string().uuid(), message: z.string().trim().min(1).max(40_000) },
  }, async ({ ticketId, message }) => {
    try { return toolResult(await runtimeTicketTurn(origin, "ticket-send", ticketId, message)); }
    catch (error) { return toolError(error); }
  });

  server.registerTool("harness", {
    description: "控制当前 Harness Runtime：读取 Codex/本地 API 连接和模型，管理角色及其提示词；仅本地 API 角色配置 Backend 项目工具权限。按 MCP 客户端会话选择角色、新建/切换/读取对话并发送消息。",
    inputSchema: {
      action: z.enum(["status", "codex.login", "models.list", "tools.list", "roles.list", "roles.create", "roles.update", "roles.delete", "roles.select", "conversations.list", "conversations.create", "conversations.select", "conversations.read", "messages.send"]),
      provider: z.enum(["local", "codex"]).optional(),
      model: z.string().trim().min(1).max(200).optional(),
      configuration: z.string().max(80).optional(),
      roleId: z.string().uuid().optional(),
      roleName: z.string().trim().min(1).max(80).optional(),
      roleDescription: z.string().max(500).optional(),
      rolePrompt: z.string().max(20_000).optional(),
      allowedTools: z.array(z.string().trim().min(1).max(120)).max(100).optional(),
      conversationId: z.string().uuid().optional(),
      message: z.string().trim().min(1).max(40_000).optional(),
      title: z.string().trim().min(1).max(80).optional(),
    },
  }, async (args) => {
    try {
      if (args.action === "status") {
        const response = await runtimeRequest(origin, "/api/harness?action=assistant");
        const state = await response.json() as any;
        return toolResult({ ready: true, codex: state.codex || { available: false, authenticated: false }, local: { configured: !!state.local?.configured }, selection: { ...selection } });
      }
      if (args.action === "codex.login") {
        const response = await runtimeRequest(origin, "/api/harness", jsonBody({ action: "codex-login" }));
        const result = await response.json() as { login?: unknown; error?: string };
        if (result.error) throw new Error(result.error);
        return toolResult({ login: result.login });
      }
      if (args.action === "models.list") {
        const response = await runtimeRequest(origin, `/api/harness?action=models&provider=${args.provider || "local"}`);
        const result = await response.json() as { models?: unknown[]; error?: string };
        if (result.error) throw new Error(result.error);
        return toolResult({ models: result.models || [] });
      }
      if (args.action === "tools.list") {
        const response = await runtimeRequest(origin, "/api/harness?action=tools");
        const result = await response.json() as { tools?: unknown[]; error?: string };
        if (result.error) throw new Error(result.error);
        return toolResult({ tools: result.tools || [] });
      }
      if (args.action === "roles.list") {
        const response = await runtimeRequest(origin, "/api/harness?action=roles");
        const result = await response.json() as { roles?: unknown[] };
        return toolResult({ roles: result.roles || [], selectedRoleId: selection.roleId || null });
      }
      if (args.action === "roles.create" || args.action === "roles.update") {
        if (!args.model || !args.roleName || args.rolePrompt === undefined) throw new Error(`${args.action} 必须提供 model、roleName 和 rolePrompt`);
        if (args.action === "roles.update" && !args.roleId) throw new Error("roles.update 必须提供 roleId");
        const provider = args.provider || "local";
        if (provider === "codex" && args.allowedTools?.length) throw new Error("Codex 角色不配置 Harness 工具权限，请省略 allowedTools");
        const payload = { action: "role-save", id: args.roleId, name: args.roleName, description: args.roleDescription || "", provider, model: args.model, configuration: args.configuration || "", ...(provider === "local" ? { allowedTools: args.allowedTools || [] } : {}), rolePrompt: args.rolePrompt };
        const response = await runtimeRequest(origin, "/api/harness", jsonBody(payload));
        const result = await response.json() as { role?: unknown; error?: string };
        if (result.error) throw new Error(result.error);
        return toolResult({ role: result.role });
      }
      if (args.action === "roles.delete") {
        if (!args.roleId) throw new Error("roles.delete 必须提供 roleId");
        const response = await runtimeRequest(origin, "/api/harness", jsonBody({ action: "role-delete", id: args.roleId }));
        const result = await response.json() as { deleted?: boolean; error?: string };
        if (result.error) throw new Error(result.error);
        if (selection.roleId === args.roleId) delete selection.roleId;
        return toolResult({ deleted: !!result.deleted, roleId: args.roleId });
      }
      if (args.action === "roles.select") {
        if (!args.roleId) throw new Error("roles.select 必须提供 roleId");
        const response = await runtimeRequest(origin, "/api/harness?action=roles");
        const result = await response.json() as { roles?: Array<{ id?: string; name?: string; provider?: "local" | "codex"; model?: string; allowedTools?: string[] }> };
        const role = (result.roles || []).find(item => item.id === args.roleId);
        if (!role) throw new Error("所选角色不存在");
        selection.roleId = args.roleId;
        return toolResult({ selected: role });
      }
      if (args.action === "conversations.list") {
        const response = await runtimeRequest(origin, "/api/harness?action=conversations");
        const result = await response.json() as { conversations?: unknown[] };
        return toolResult({ conversations: result.conversations || [], selectedConversationId: selection.conversationId || null });
      }
      if (args.action === "conversations.create") {
        const roleId = args.roleId || selection.roleId;
        if (!roleId) throw new Error("请先选择一个 Harness 角色");
        const response = await runtimeRequest(origin, "/api/harness", jsonBody({ action: "conversation-create", title: args.title, roleId }));
        const result = await response.json() as { conversation?: { id?: string } };
        if (!result.conversation?.id) throw new Error("Harness Runtime 没有创建对话");
        selection.conversationId = result.conversation.id;
        selection.roleId = roleId;
        return toolResult({ conversation: result.conversation, selectedConversationId: selection.conversationId });
      }
      if (args.action === "conversations.select" || args.action === "conversations.read") {
        const id = args.conversationId || selection.conversationId;
        if (!id) throw new Error("请先选择或新建一条对话");
        const response = await runtimeRequest(origin, `/api/harness?action=conversation&id=${encodeURIComponent(id)}`);
        const result = await response.json() as { conversation?: unknown; messages?: unknown[]; activity?: unknown[] };
        if (!result.conversation) throw new Error("Harness 对话不存在");
        if (args.action === "conversations.select") {
          selection.conversationId = id;
          const selected = result.conversation as { roleId?: string };
          if (selected.roleId) selection.roleId = selected.roleId;
          return toolResult({ selectedConversationId: id, conversation: result.conversation });
        }
        return toolResult({ conversation: result.conversation, messages: result.messages || [], activity: result.activity || [] });
      }
      if (args.action === "messages.send") {
        if (!selection.conversationId) throw new Error("请先新建或选择一条对话");
        if (!selection.roleId) throw new Error("请先选择一个 Harness 角色");
        if (!args.message) throw new Error("messages.send 必须提供 message");
        const response = await runtimeRequest(origin, "/api/harness", {
          ...jsonBody({ action: "chat", conversationId: selection.conversationId, roleId: selection.roleId, message: args.message }),
          signal: AbortSignal.timeout(10 * 60_000),
        });
        const result = await readEvents(response);
        return toolResult({ conversationId: selection.conversationId, roleId: selection.roleId, answer: result.answer, activity: result.activity, conversation: result.conversation });
      }
      throw new Error("不支持的 Harness 操作");
    } catch (error) {
      return toolError(error);
    }
  });

  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: () => randomUUID() });
  const ready = server.connect(transport);
  return { transport, ready, close: () => server.close() };
}
