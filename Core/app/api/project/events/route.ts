import { createLocalProjectWatcher, resolveProjectDirectory } from "@/ProjectData/localWorkspaceData";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  const project = new URL(request.url).searchParams.get("name");
  if (!project) return Response.json({ error: "必须指定项目目录名" }, { status: 400 });
  let root: string;
  try { root = await resolveProjectDirectory(project); }
  catch (error) { return Response.json({ error: error instanceof Error ? error.message : String(error) }, { status: 404 }); }

  let cleanup = () => {};
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const encoder = new TextEncoder();
      let revision = 1;
      let closed = false;
      const send = (payload: string) => { if (!closed) { try { controller.enqueue(encoder.encode(payload)); } catch { closed = true; } } };
      send(`event: snapshot\ndata: ${JSON.stringify({ type: "snapshot", project, revision, paths: ["*"] })}\n\n`);
      const stopWatching = createLocalProjectWatcher(() => {
        revision += 1;
        send(`event: snapshot\ndata: ${JSON.stringify({ type: "snapshot", project, revision, paths: ["*"] })}\n\n`);
      }, root);
      const timer = setInterval(() => send(": keep-alive\n\n"), 20_000);
      cleanup = () => {
        if (closed) return;
        closed = true;
        clearInterval(timer);
        stopWatching();
        try { controller.close(); } catch { /* Stream already closed by the client. */ }
      };
      request.signal.addEventListener("abort", cleanup, { once: true });
    },
    cancel() { cleanup(); },
  });
  return new Response(stream, { headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-cache, no-transform", connection: "keep-alive" } });
}
