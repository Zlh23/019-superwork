import { VALIDATE_PROJECT_TOOL, serveValidate } from "@backend/Gateway/mcpValidateTool";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type JsonRpcId = string | number | null;

type JsonRpcReq = {
  jsonrpc?: string;
  id?: JsonRpcId;
  method?: string;
  params?: Record<string, unknown>;
};

const SERVER_VERSION = "2024-11-05";

function rpcResult(id: JsonRpcId, result: unknown) {
  return { jsonrpc: "2.0", id: id ?? null, result };
}

function rpcError(id: JsonRpcId, code: number, message: string) {
  return { jsonrpc: "2.0", id: id ?? null, error: { code, message } };
}

function wantsSse(req: Request) {
  const accept = req.headers.get("accept") || "";
  return accept.includes("text/event-stream");
}

function respond(req: Request, payload: unknown, status = 200) {
  const body = JSON.stringify(payload);
  if (wantsSse(req)) {
    return new Response(`event: message\ndata: ${body}\n\n`, {
      status,
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
      },
    });
  }
  return new Response(body, {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}

function validateRequestStructure(msg: JsonRpcReq): { valid: boolean; id: JsonRpcId; message?: string } {
  // First, determine if there's a valid id
  let id: JsonRpcId = null;
  let idValid = true;

  if ("id" in msg && msg.id !== undefined) {
    if (msg.id === null) {
      idValid = false;
      id = null;
    } else if (typeof msg.id === "string") {
      id = msg.id;
    } else if (typeof msg.id === "number" && Number.isInteger(msg.id)) {
      id = msg.id;
    } else {
      idValid = false;
      id = null;
    }
  }

  // Must be an object with jsonrpc "2.0"
  if (msg.jsonrpc !== "2.0") {
    return { valid: false, id, message: "jsonrpc field must be '2.0'" };
  }

  // method must be a nonempty string
  if (typeof msg.method !== "string" || msg.method === "") {
    return { valid: false, id, message: "method must be a nonempty string" };
  }

  // If params present, must be an object (not null/array)
  if (msg.params !== undefined && (typeof msg.params !== "object" || Array.isArray(msg.params) || msg.params === null)) {
    return { valid: false, id, message: "params must be an object if present" };
  }

  // MCP 2024-11-05: request IDs are string or integer and MUST NOT be null.
  // Only an absent id indicates a notification. A present null id is invalid.
  if (!idValid) {
    return { valid: false, id: null, message: "id must be a string or integer" };
  }

  return { valid: true, id };
}

async function handleCall(
  id: JsonRpcId,
  params: Record<string, unknown> | undefined,
) {
  const name = String(params?.name || "");
  const args = (params?.arguments || {}) as {
    project?: string;
    iterationId?: string;
  };

  if (name === "validate_project") {
    return serveValidate(id, args, (message) => rpcError(id, -32602, message));
  }

  return rpcError(id, -32601, `未知工具: ${name}`);
}

async function handleOne(msg: JsonRpcReq): Promise<unknown | null> {
  // Validate request structure
  const validation = validateRequestStructure(msg);
  if (!validation.valid) {
    return rpcError(validation.id, -32600, validation.message || "Invalid Request");
  }

  const id = validation.id;
  const method = msg.method;

  // A valid id with a notifications/ method violates MCP notification shape
  if (id !== null && method === "notifications/initialized") {
    return rpcError(id, -32600, "notifications/initialized must not include an id");
  }

  // No id → notification: never emit a response
  if (id === null) {
    return null;
  }

  // Requests with id must get a response
  if (method === "initialize") {
    const params = msg.params || {};
    if (typeof params.protocolVersion !== "string") {
      return rpcError(id, -32602, "initialize requires string protocolVersion");
    }
    const clientVersion = params.protocolVersion;
    const version = clientVersion === SERVER_VERSION ? clientVersion : SERVER_VERSION;
    return rpcResult(id, {
      protocolVersion: version,
      capabilities: { tools: {} },
      serverInfo: { name: "my-ai-workspace", version: "2.0.0" },
    });
  }
  if (method === "ping") {
    return rpcResult(id, {});
  }
  if (method === "tools/list") {
    return rpcResult(id, { tools: [VALIDATE_PROJECT_TOOL] });
  }
  if (method === "tools/call") {
    return handleCall(id, msg.params);
  }
  return rpcError(id, -32601, `Method not found: ${method}`);
}

/**
 * 本机 MCP 协议入口。
 * Cursor / Agent：http://127.0.0.1:9664/api/mcp
 */
export async function POST(req: Request) {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return respond(req, rpcError(null, -32700, "Parse error"), 400);
  }

  // Empty batch
  if (Array.isArray(raw) && raw.length === 0) {
    return respond(req, rpcError(null, -32600, "Invalid Request"));
  }

  const messages = Array.isArray(raw) ? raw : [raw];
  const out: unknown[] = [];

  for (const msg of messages as JsonRpcReq[]) {
    if (!msg || typeof msg !== "object") {
      out.push(rpcError(null, -32600, "Invalid Request"));
      continue;
    }
    const r = await handleOne(msg);
    if (r != null) {
      out.push(r);
    }
  }

  // All-notification batch: HTTP 202, no body
  if (out.length === 0) {
    return new Response(null, { status: 202 });
  }

  return respond(req, Array.isArray(raw) ? out : out[0]);
}

export async function GET() {
  return new Response(
    JSON.stringify({
      ok: true,
      endpoint: "/api/mcp",
      tools: ["validate_project"],
      note: "POST JSON-RPC；仅保留 validate_project，annotation 工具已退役",
    }),
    { headers: { "Content-Type": "application/json" } },
  );
}
