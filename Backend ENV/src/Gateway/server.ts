import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { resolve } from "node:path";
import { Readable } from "node:stream";
import { fileURLToPath } from "node:url";
import { GET as getProject, POST as postProject } from "@backend/Gateway/projectRoute";
import { GET as getProjects } from "@backend/Gateway/projectsRoute";
import { GET as getPresent, POST as postPresent } from "@backend/Gateway/presentRoute";
import { GET as getProjectUpdates } from "@backend/Gateway/projectUpdatesRoute";
import { GET as getAnnotations, POST as postAnnotations, DELETE as deleteAnnotations } from "@backend/DesignReview/annotationRoute";
import { GET as getMcp, POST as postMcp } from "@backend/Gateway/mcpRoute";

type Route = (request: Request) => Response | Promise<Response>;

const routes: Record<string, Partial<Record<string, Route>>> = {
  "/api/project": { GET: getProject, POST: postProject },
  "/api/projects": { GET: getProjects },
  "/api/present": { GET: getPresent, POST: postPresent },
  "/api/project/updates": { GET: getProjectUpdates },
  "/api/annotations": { GET: getAnnotations, POST: postAnnotations, DELETE: deleteAnnotations },
  "/api/mcp": { GET: getMcp, POST: postMcp },
};

function makeRequest(incoming: IncomingMessage, controller: AbortController): Request {
  const host = incoming.headers.host || `127.0.0.1:${process.env.PORT || "9765"}`;
  const url = new URL(incoming.url || "/", `http://${host}`);
  const method = (incoming.method || "GET").toUpperCase();
  const headers = new Headers();
  for (const [name, value] of Object.entries(incoming.headers)) {
    if (Array.isArray(value)) value.forEach((entry) => headers.append(name, entry));
    else if (value != null) headers.set(name, value);
  }

  const init: RequestInit & { duplex?: "half" } = { method, headers, signal: controller.signal };
  if (method !== "GET" && method !== "HEAD") {
    init.body = Readable.toWeb(incoming) as ReadableStream<Uint8Array>;
    init.duplex = "half";
  }
  return new Request(url, init);
}

async function sendResponse(response: Response, outgoing: ServerResponse) {
  outgoing.writeHead(response.status, Object.fromEntries(response.headers.entries()));
  if (!response.body) {
    outgoing.end();
    return;
  }
  Readable.fromWeb(response.body as import("node:stream/web").ReadableStream).pipe(outgoing);
}

export function createBackendServer() {
  return createServer(async (incoming, outgoing) => {
    const controller = new AbortController();
    incoming.once("aborted", () => controller.abort());
    outgoing.once("close", () => {
      if (!outgoing.writableEnded) controller.abort();
    });

    try {
      const request = makeRequest(incoming, controller);
      const url = new URL(request.url);
      const handler = routes[url.pathname]?.[request.method];
      if (!handler) {
        await sendResponse(Response.json({ error: "Not found" }, { status: 404 }), outgoing);
        return;
      }
      await sendResponse(await handler(request), outgoing);
    } catch (error) {
      if (outgoing.destroyed) return;
      await sendResponse(
        Response.json({ error: String((error as Error)?.message || error) }, { status: 500 }),
        outgoing,
      );
    }
  });
}

if (process.argv[1] && resolve(fileURLToPath(import.meta.url)) === resolve(process.argv[1])) {
  const port = Number(process.env.PORT || 9765);
  const host = process.env.HOST || "127.0.0.1";
  const server = createBackendServer();
  server.listen(port, host, () => console.log(`Backend ENV listening on http://${host}:${port}`));
  const stop = () => server.close(() => process.exit(0));
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
}
