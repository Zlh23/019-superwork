import { createServer, type IncomingMessage } from "node:http";
import { Readable } from "node:stream";
import { GET as getMcp, POST as postMcp, DELETE as deleteMcp } from "./http/routes/mcp/route";
import { GET as getProjects } from "./http/routes/projects/route";
import { GET as getProject } from "./http/routes/project/route";
import { GET as getProjectSource } from "./http/routes/project/source/route";
import { GET as getProjectEvents } from "./http/routes/project/events/route";
import { GET as getProjectComparison } from "./http/routes/project/document-comparison/route";
import { GET as getProjectLayoutCache } from "./http/routes/project/layout-cache/route";
import { startFreePortLayoutService, stopFreePortLayoutService } from "./ProjectData/freePortLayoutService";
import { GET as getRoadmap } from "./http/routes/roadmap/route";
import { GET as getTestRuns, POST as postTestRun } from "./http/routes/test-runs/route";
import { GET as getCurrentTestStatus } from "./http/routes/test-runs/current/route";
import { GET as getTestRun } from "./http/routes/test-runs/[runId]/route";

type Handler = (request: Request) => Response | Promise<Response>;
const handlers: Record<string, Partial<Record<string, Handler>>> = {
  "/api/mcp": { GET: getMcp, POST: postMcp, DELETE: deleteMcp },
  "/api/projects": { GET: getProjects },
  "/api/project": { GET: getProject },
  "/api/project/source": { GET: getProjectSource },
  "/api/project/events": { GET: getProjectEvents },
  "/api/project/document-comparison": { GET: getProjectComparison },
  "/api/project/layout-cache": { GET: getProjectLayoutCache },
  "/api/roadmap": { GET: getRoadmap },
  "/api/test-runs": { GET: getTestRuns, POST: postTestRun },
  "/api/test-runs/current": { GET: getCurrentTestStatus },
};

const host = process.env.BACKEND_HOST || "127.0.0.1";
const port = Number(process.env.BACKEND_PORT || "9666");
const maxBodyBytes = 12 * 1024 * 1024;
let shutdownRequested = false;
async function readBody(request: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of request) {
    const part = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += part.byteLength;
    if (total > maxBodyBytes) throw new Error("请求体超过 12 MB 限制");
    chunks.push(part);
  }
  return Buffer.concat(chunks);
}

async function dispatch(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const method = request.method.toUpperCase();
  const route = handlers[url.pathname]?.[method];
  if (route) return route(request);
  const runMatch = url.pathname.match(/^\/api\/test-runs\/([^/]+)$/u);
  if (runMatch && method === "GET") {
    return getTestRun(request, { params: Promise.resolve({ runId: decodeURIComponent(runMatch[1]) }) });
  }
  return Response.json({ error: "Backend 路由不存在" }, { status: 404 });
}

const server = createServer(async (incoming, outgoing) => {
  try {
    const pathname = new URL(incoming.url || "/", `http://${incoming.headers.host || `${host}:${port}`}`).pathname;
    if (pathname === "/health") {
      outgoing.writeHead(200, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
      outgoing.end(JSON.stringify({ service: "019-superwork-backend", status: "ready" }));
      return;
    }
    const method = incoming.method || "GET";
    const body = method === "GET" || method === "HEAD" ? undefined : await readBody(incoming);
    const headers = new Headers();
    for (const [name, value] of Object.entries(incoming.headers)) {
      if (value !== undefined) headers.set(name, Array.isArray(value) ? value.join(", ") : value);
    }
    const request = new Request(`http://${incoming.headers.host || `${host}:${port}`}${incoming.url || "/"}`, {
      method,
      headers,
      ...(body?.byteLength ? { body: body.toString("utf8") } : {}),
    });
    const response = await dispatch(request);
    outgoing.writeHead(response.status, Object.fromEntries(response.headers.entries()));
    if (!response.body || method === "HEAD") {
      outgoing.end();
      return;
    }
    Readable.fromWeb(response.body as import("node:stream/web").ReadableStream).pipe(outgoing);
  } catch (error) {
    if (outgoing.headersSent) {
      outgoing.destroy(error instanceof Error ? error : undefined);
      return;
    }
    const message = error instanceof Error ? error.message : String(error);
    const status = message.includes("12 MB") ? 413 : 500;
    outgoing.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
    outgoing.end(JSON.stringify({ error: message }));
  }
});

server.listen(port, host, () => {
  process.stdout.write(`[backend] listening on http://${host}:${port}\n`);
  startFreePortLayoutService();
});
server.on("error", error => {
  process.stderr.write(`[backend] ${error.message}\n`);
  // Keep systemd's Restart=always policy effective if the listener fails
  // after startup while workers or file watchers keep the process alive.
  process.exit(1);
});
server.on("close", () => {
  if (shutdownRequested) return;
  process.stderr.write("[backend] HTTP listener closed unexpectedly; exiting for service recovery.\n");
  process.exit(1);
});
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    shutdownRequested = true;
    stopFreePortLayoutService();
    server.close(error => process.exit(error ? 1 : 0));
    server.closeAllConnections();
  });
}
