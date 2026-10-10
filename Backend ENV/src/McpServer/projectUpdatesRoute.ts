import { subscribeProjectUpdates } from "@backend/McpServer/projectUpdates";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  const encoder = new TextEncoder();
  let unsubscribe = () => {};
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(encoder.encode(": connected\n\n"));
      unsubscribe = subscribeProjectUpdates((project) => {
        controller.enqueue(encoder.encode(`event: project-update\ndata: ${JSON.stringify({ project })}\n\n`));
      });
      request.signal.addEventListener("abort", () => {
        unsubscribe();
        try { controller.close(); } catch { /* stream already closed */ }
      }, { once: true });
    },
    cancel() { unsubscribe(); },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
