import { PRESENT_TOOL, servePresent } from "@backend/McpServer/mcpPresentTool";
import { VALIDATE_PROJECT_TOOL, serveValidate } from "@backend/McpServer/mcpValidateTool";
import { ANNOTATE_WORKSPACE_TOOL, serveAnnotations } from "@backend/McpServer/mcpAnnotationTool";
import { CLEAR_WORKSPACE_ANNOTATIONS_TOOL, serveClearAnnotations } from "@backend/McpServer/mcpClearAnnotationsTool";
import { READ_ANNOTATION_SELECTIONS_TOOL, serveAnnotationSelections } from "@backend/McpServer/mcpAnnotationSelectionsTool";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 1800;

type JsonRpcId = string | number | null;

type JsonRpcReq = {
  jsonrpc?: string;
  id?: JsonRpcId;
  method?: string;
  params?: Record<string, unknown>;
};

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

async function handleCall(
  id: JsonRpcId,
  params: Record<string, unknown> | undefined,
) {
  const name = String(params?.name || "");
  const args = (params?.arguments || {}) as {
    title?: string;
    questions?: Parameters<typeof servePresent>[1]["questions"];
    timeoutMs?: number;
    project?: string;
    iterationId?: string;
    annotations?: Parameters<typeof serveAnnotations>[1]["annotations"];
  };

  if (name === "validate_project") {
    return serveValidate(id, args, (message) => rpcError(id, -32602, message));
  }

  if (name === "annotate_workspace") {
    return serveAnnotations(id, args);
  }

  if (name === "clear_workspace_annotations") {
    return serveClearAnnotations(id, args);
  }
  if (name === "read_workspace_annotation_selections") return serveAnnotationSelections(id, args);

  if (name !== "present") {
    return rpcError(id, -32601, `未知工具: ${name}`);
  }

  return servePresent(id, args);
}

async function handleOne(req: Request, msg: JsonRpcReq) {
  const id = (msg.id ?? null) as JsonRpcId;
  const method = String(msg.method || "");

  if (method === "initialize") {
    return rpcResult(id, {
      protocolVersion: "2024-11-05",
      capabilities: { tools: {} },
      serverInfo: { name: "my-ai-workspace", version: "2.0.0" },
    });
  }
  if (method === "notifications/initialized" || method === "ping") {
    return null;
  }
  if (method === "tools/list") {
    return rpcResult(id, { tools: [PRESENT_TOOL, VALIDATE_PROJECT_TOOL, ANNOTATE_WORKSPACE_TOOL, CLEAR_WORKSPACE_ANNOTATIONS_TOOL, READ_ANNOTATION_SELECTIONS_TOOL] });
  }
  if (method === "tools/call") {
    return handleCall(id, msg.params);
  }
  return rpcError(id, -32601, `Method not found: ${method}`);
}

/**
 * 本机 MCP：Present 阻塞等人。
 * Cursor / Agent：http://127.0.0.1:9664/api/mcp
 */
export async function POST(req: Request) {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return respond(req, rpcError(null, -32700, "Parse error"), 400);
  }

  const messages = Array.isArray(raw) ? raw : [raw];
  const out: unknown[] = [];
  for (const msg of messages as JsonRpcReq[]) {
    const r = await handleOne(req, msg || {});
    if (r != null) out.push(r);
  }

  if (!out.length) {
    return new Response(null, { status: 202 });
  }
  return respond(req, Array.isArray(raw) ? out : out[0]);
}

export async function GET() {
  return new Response(
    JSON.stringify({
      ok: true,
      endpoint: "/api/mcp",
      tools: ["present", "validate_project", "annotate_workspace", "clear_workspace_annotations", "read_workspace_annotation_selections"],
      note: "POST JSON-RPC；annotate_workspace 原子替换批注，clear_workspace_annotations 幂等清除批注",
    }),
    { headers: { "Content-Type": "application/json" } },
  );
}
