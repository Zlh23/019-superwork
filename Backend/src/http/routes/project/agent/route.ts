import { assertLocalhostMcpRequest } from "../../../../ProjectData/localhostGuard";
import { projectAgentService } from "../../../../ProjectData/projectAgentService";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function eventStream(request: Request, projectKey: string, taskId: string): Response {
  const encoder = new TextEncoder();
  let cleanup = () => {};
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;
      let previousSnapshot = "";
      const abortController = new AbortController();
      const write = (event: unknown) => {
        if (!closed) controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
      };
      const close = () => {
        if (closed) return;
        closed = true;
        abortController.abort();
        clearInterval(heartbeat);
        request.signal.removeEventListener("abort", close);
        try { controller.close(); } catch { /* The consumer already closed the stream. */ }
      };
      const heartbeat = setInterval(() => {
        if (!closed) controller.enqueue(encoder.encode(": keep-alive\n\n"));
      }, 15_000);
      cleanup = close;
      request.signal.addEventListener("abort", close, { once: true });
      void (async () => {
        try {
          for await (const event of projectAgentService.watchConversation(projectKey, taskId, abortController.signal)) {
            if (closed) return;
            const snapshot = event.type === "snapshot" ? JSON.stringify(event.conversation) : "";
            if (event.type === "snapshot" && snapshot === previousSnapshot) continue;
            if (event.type === "snapshot") previousSnapshot = snapshot;
            write(event);
          }
          close();
        } catch (error) {
          if (closed) return;
          write({ type: "error", message: error instanceof Error ? error.message : String(error) });
          close();
        }
      })();
    },
    cancel() { cleanup(); },
  });
  return new Response(body, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}

export async function GET(request: Request): Promise<Response> {
  const blocked = assertLocalhostMcpRequest(request);
  if (blocked) return blocked;
  const params = new URL(request.url).searchParams;
  const projectKey = params.get("projectKey") || "";
  const taskId = params.get("taskId") || "";
  if (params.get("events") === "1") return eventStream(request, projectKey, taskId);
  try {
    if (params.get("settings") === "1") return Response.json(await projectAgentService.getAgentSettings());
    return Response.json(await projectAgentService.readConversation(projectKey, taskId));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return Response.json({ error: message }, { status: message.includes("Codex CLI") ? 503 : 400 });
  }
}

export async function PUT(request: Request): Promise<Response> {
  const blocked = assertLocalhostMcpRequest(request);
  if (blocked) return blocked;
  try {
    const body: unknown = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) return Response.json({ error: "配置请求必须是 JSON 对象" }, { status: 400 });
    const model = "model" in body && typeof body.model === "string" ? body.model : "";
    const reasoningEffort = "reasoningEffort" in body && typeof body.reasoningEffort === "string" ? body.reasoningEffort : "";
    if (!model || !reasoningEffort) return Response.json({ error: "必须提供模型和推理强度" }, { status: 400 });
    return Response.json(await projectAgentService.saveAgentSettings({ model, reasoningEffort }));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return Response.json({ error: message }, { status: message.includes("Codex CLI") ? 503 : 400 });
  }
}
