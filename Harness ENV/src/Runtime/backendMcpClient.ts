const REQUEST_TIMEOUT_MS = 30_000;

type JsonObject = Record<string, unknown>;
type HarnessMcpSession = { endpoint: string; headers: Record<string, string>; sessionId: string };

/**
 * Some OpenAI-compatible local servers cannot compile JSON grammars containing
 * JSON Schema maxLength. The Backend still validates every actual MCP call, so
 * omit this generation-only hint while preserving the rest of the contract.
 */
export function normalizeLocalModelToolSchema(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(normalizeLocalModelToolSchema);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).filter(([key]) => key !== "maxLength").map(([key, child]) => [key, normalizeLocalModelToolSchema(child)]));
}

function rpcResult(text: string) {
  const data = text.split(/\r?\n/).filter(line => line.startsWith("data:")).map(line => line.slice(5).trim()).find(Boolean);
  if (!data) throw new Error("Backend Harness MCP 没有返回 JSON-RPC 响应");
  const payload = JSON.parse(data);
  if (payload.error) throw new Error(payload.error.message || "Backend Harness MCP 请求失败");
  return payload.result;
}

async function rpc(session: HarnessMcpSession, id: number, method: string, params?: unknown) {
  const response = await fetch(session.endpoint, {
    method: "POST",
    headers: { ...session.headers, "mcp-session-id": session.sessionId },
    body: JSON.stringify({ jsonrpc: "2.0", id, method, ...(params === undefined ? {} : { params }) }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  const body = await response.text();
  if (!response.ok) throw new Error(`Backend Harness MCP 请求失败（HTTP ${response.status}）`);
  return rpcResult(body);
}

export async function openHarnessMcp(backendUrl: string | undefined, project: string, signal?: AbortSignal) {
  const endpoint = `${(backendUrl || "http://127.0.0.1:28765").replace(/\/$/, "")}/harness-mcp?project=${encodeURIComponent(project)}`;
  const headers = { "content-type": "application/json", accept: "application/json, text/event-stream" };
  const response = await fetch(endpoint, {
    method: "POST", headers,
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "harness-local-model", version: "1" } } }),
    signal: signal || AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  const sessionId = response.headers.get("mcp-session-id");
  const body = await response.text();
  if (!response.ok || !sessionId) throw new Error(`Backend Harness MCP 初始化失败（HTTP ${response.status}）`);
  rpcResult(body);
  const session = { endpoint, headers, sessionId };
  const notification = await fetch(endpoint, {
    method: "POST", headers: { ...headers, "mcp-session-id": sessionId },
    body: JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }),
    signal: signal || AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!notification.ok) throw new Error("Backend Harness MCP 初始化通知失败");
  return session;
}

export async function openHarnessAspectReviewMcp(backendUrl: string | undefined, token: string, signal?: AbortSignal) {
  const endpoint = `${(backendUrl || "http://127.0.0.1:28765").replace(/\/$/, "")}/harness-aspect-review-mcp`;
  const headers = { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: `Bearer ${token}` };
  const response = await fetch(endpoint, {
    method: "POST", headers,
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "harness-aspect-review", version: "1" } } }),
    signal: signal || AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  const sessionId = response.headers.get("mcp-session-id");
  const body = await response.text();
  if (!response.ok || !sessionId) throw new Error(`Aspect Review MCP 初始化失败（HTTP ${response.status}）`);
  rpcResult(body);
  const session = { endpoint, headers, sessionId };
  const notification = await fetch(endpoint, {
    method: "POST", headers: { ...headers, "mcp-session-id": sessionId },
    body: JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }),
    signal: signal || AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!notification.ok) throw new Error("Aspect Review MCP 初始化通知失败");
  return session;
}

export async function listHarnessMcpTools(session: HarnessMcpSession) {
  const result = await rpc(session, 2, "tools/list") as { tools?: Array<{ name: string; description?: string; inputSchema?: JsonObject }> };
  if (!Array.isArray(result?.tools)) throw new Error("Backend Harness MCP 没有返回工具清单");
  return result.tools.map(tool => ({
    type: "function",
    function: { name: tool.name, description: tool.description || "Backend project tool", parameters: normalizeLocalModelToolSchema(tool.inputSchema || { type: "object", properties: {} }) },
  }));
}

export async function callHarnessMcpTool(session: HarnessMcpSession, name: string, rawArguments: string, project: string) {
  let args: JsonObject;
  try { args = JSON.parse(rawArguments || "{}") as JsonObject; }
  catch { throw new Error("工具参数不是有效 JSON"); }
  const result = await rpc(session, 3, "tools/call", { name, arguments: { ...args, project } }) as { isError?: boolean; content?: Array<{ text?: string }> };
  const content = result?.content?.map(item => item.text).filter((item): item is string => typeof item === "string") || [];
  if (result?.isError) throw new Error(content.join("\n") || `Backend 工具 ${name} 执行失败`);
  return content.join("\n") || JSON.stringify(result);
}

export async function callHarnessAspectReviewMcpTool(session: HarnessMcpSession, aspectPath: string, result: string) {
  const response = await rpc(session, 3, "tools/call", { name: "aspect_review_append", arguments: { aspectPath, result } }) as { isError?: boolean; content?: Array<{ text?: string }> };
  const content = response?.content?.map(item => item.text).filter((item): item is string => typeof item === "string") || [];
  if (response?.isError) throw new Error(content.join("\n") || "Aspect Review MCP 写入报告失败");
  return content.join("\n") || JSON.stringify(response);
}

export async function closeHarnessMcp(session: HarnessMcpSession) {
  await fetch(session.endpoint, { method: "DELETE", headers: { ...session.headers, "mcp-session-id": session.sessionId }, signal: AbortSignal.timeout(5000) }).catch(() => undefined);
}
