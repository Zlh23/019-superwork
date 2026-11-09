import { createProjectsCatalogWatcher, resolveProjectDirectory } from "../../../../ProjectData/localWorkspaceData";
import { subscribeProjectRealtimeEvents } from "../../../../ProjectData/projectEventHub";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type StreamMessage = { type: string; project: string; revision: number; areas: string[]; paths?: string[] };

function eventStream(request: Request, project: string, initialAreas: string[], start: (send: (event: string, message: StreamMessage) => void) => () => void): Response {
  let cleanup = () => {};
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const encoder = new TextEncoder();
      let revision = 0;
      let closed = false;
      const send = (event: string, message: StreamMessage) => {
        if (closed) return;
        try { controller.enqueue(encoder.encode(`id: ${message.revision}\nevent: ${event}\ndata: ${JSON.stringify(message)}\n\n`)); }
        catch { closed = true; }
      };
      const stopWatching = start(send);
      const keepAlive = setInterval(() => {
        if (!closed) { try { controller.enqueue(encoder.encode(": keep-alive\n\n")); } catch { closed = true; } }
      }, 20_000);
      const close = () => {
        if (closed) return;
        closed = true;
        clearInterval(keepAlive);
        stopWatching();
        try { controller.close(); } catch { /* Stream already closed by the client. */ }
      };
      cleanup = close;
      request.signal.addEventListener("abort", close, { once: true });
      send("ready", { type: "ready", project, revision, areas: [] });
      send("snapshot", { type: "snapshot", project, revision: ++revision, areas: initialAreas });
    },
    cancel() { cleanup(); },
  });
  return new Response(stream, { headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-cache, no-transform", connection: "keep-alive", "x-accel-buffering": "no" } });
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  if (url.searchParams.get("catalog") === "1") {
    return eventStream(request, "", ["catalog"], send => createProjectsCatalogWatcher(() => {
      send("change", { type: "change", project: "", revision: Date.now(), areas: ["catalog"] });
    }));
  }

  const project = url.searchParams.get("name");
  if (!project) return Response.json({ error: "必须指定项目目录名" }, { status: 400 });
  let root: string;
  try { root = await resolveProjectDirectory(project); }
  catch (error) { return Response.json({ error: error instanceof Error ? error.message : String(error) }, { status: 404 }); }

  return eventStream(request, project, ["workspace", "roadmap", "tests"], send => {
    let revision = 0;
    const unsubscribe = subscribeProjectRealtimeEvents(project, root, message => {
      revision = Math.max(revision + 1, message.revision);
      send("change", { ...message, revision });
    });
    return unsubscribe;
  });
}
