import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { randomUUID } from "node:crypto";
import { z } from "zod";

function runtimeOrigin(value = process.env.ALPHA_HARNESS_RUNTIME_URL || "http://127.0.0.1:9965") {
  const url = new URL(value);
  if (url.protocol !== "http:" || url.username || url.password || !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname.toLowerCase())) {
    throw new Error("Harness Runtime URL 必须是本机 HTTP 地址");
  }
  return url.origin;
}

function runtimeBody(value: unknown, token: string): RequestInit {
  return {
    method: "POST",
    headers: { "content-type": "application/json", "x-harness-ticket-agent-token": token },
    body: JSON.stringify(value),
    signal: AbortSignal.timeout(15_000),
    cache: "no-store",
  };
}

async function callRuntime(origin: string, token: string, action: "ticket-agent-read" | "ticket-agent-update" | "ticket-agent-submit-review", fields?: Record<string, unknown>) {
  const response = await fetch(new URL("/api/harness", origin), runtimeBody({ action, ...fields }, token));
  const payload = await response.json() as Record<string, unknown>;
  if (!response.ok) throw new Error(typeof payload.error === "string" ? payload.error : `Harness Runtime 返回 HTTP ${response.status}`);
  return payload;
}

export function createHarnessTicketAgentMcpHandler(token: string, runtimeUrl?: string) {
  if (!/^[0-9a-f]{64}$/i.test(token)) throw new Error("工单 Agent MCP 会话凭证格式无效");
  const origin = runtimeOrigin(runtimeUrl);
  const server = new McpServer({ name: "alpha-harness-ticket-agent", version: "1.0.0" });
  server.registerTool("ticket_context", {
    description: "读取当前 CodeX 会话绑定的活动工单需求、验收标准和执行计划；不可指定或切换工单。",
    inputSchema: {},
  }, async () => {
    try {
      const result = await callRuntime(origin, token, "ticket-agent-read");
      return { content: [{ type: "text", text: JSON.stringify(result) }] };
    } catch (error) {
      return { isError: true, content: [{ type: "text", text: error instanceof Error ? error.message : String(error) }] };
    }
  });
  server.registerTool("ticket_update", {
    description: "更新当前工单的验收标准或完整执行计划。不能修改需求、标题、工单状态、工单 ID 或其他工单。",
    inputSchema: {
      acceptanceCriteria: z.array(z.string().trim().min(1).max(1000)).max(30).optional(),
      executionPlan: z.array(z.object({
        id: z.string().trim().min(1).max(80),
        title: z.string().trim().min(1).max(160),
        status: z.enum(["pending", "in_progress", "completed", "blocked"]),
        detail: z.string().trim().max(2000).optional(),
      })).max(30).optional(),
    },
  }, async (args) => {
    try {
      const result = await callRuntime(origin, token, "ticket-agent-update", args);
      return { content: [{ type: "text", text: JSON.stringify(result) }] };
    } catch (error) {
      return { isError: true, content: [{ type: "text", text: error instanceof Error ? error.message : String(error) }] };
    }
  });
  server.registerTool("ticket_submit_review", {
    description: "工单执行者认为当前任务已完成时，将当前绑定的执行中工单提交为待审核。此操作不会批准工单；批准只能由外部 MCP 调用方执行。提交后本轮结束，当前工单项目工具将不再可用。",
    inputSchema: {},
  }, async () => {
    try {
      const result = await callRuntime(origin, token, "ticket-agent-submit-review");
      return { content: [{ type: "text", text: JSON.stringify(result) }] };
    } catch (error) {
      return { isError: true, content: [{ type: "text", text: error instanceof Error ? error.message : String(error) }] };
    }
  });
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: () => randomUUID() });
  const ready = server.connect(transport);
  return { transport, ready, close: () => server.close() };
}
