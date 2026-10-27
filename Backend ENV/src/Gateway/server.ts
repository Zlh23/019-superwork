import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { resolve } from "node:path";
import { Readable } from "node:stream";
import { fileURLToPath } from "node:url";
import { GET as getProject, serveProjectTags, serveProjectCompare, serveProjectSource, serveProjectSourceDiff } from "@backend/Gateway/projectRoute";
import { serveProjectEvents } from "@backend/Gateway/projectEvents";
import { GET as getProjects } from "@backend/Gateway/projectsRoute";
import { DELETE as deleteEnvironmentExecution, GET as getEnvironmentExecution, POST as postEnvironmentExecution, stopAllEnvironmentJobs } from "@backend/Gateway/environmentExecutionRoute";
import { createMcpHandler } from "@backend/Gateway/mcpServer";
import { createHarnessControlMcpHandler } from "@backend/Gateway/harnessControlMcp";
import { loadLocalEnvironment } from "@backend/Gateway/loadLocalEnvironment";
import { safeProjectDir } from "@backend/Workspace/projectPath";

loadLocalEnvironment();

type Route = (request: Request) => Response | Promise<Response>;
type McpHandler = ReturnType<typeof createMcpHandler>;
type McpSession = { handler: McpHandler; lastActivityAt: number; profile: "external" | "harness" | "control"; projectScope?: string };

const routes: Record<string, Partial<Record<string, Route>>> = {
  "/api/project": { GET: getProject },
  "/api/project/events": { GET: serveProjectEvents },
  "/api/project/tags": { GET: serveProjectTags },
  "/api/project/compare": { GET: serveProjectCompare },
  "/api/project/source-diff": { GET: serveProjectSourceDiff },
  "/api/project/source": { GET: serveProjectSource },
  "/api/projects": { GET: getProjects },
  "/api/environment-execution": { GET: getEnvironmentExecution, POST: postEnvironmentExecution, DELETE: deleteEnvironmentExecution },
};

function makeRequest(incoming: IncomingMessage, controller: AbortController): Request {
  const host = incoming.headers.host || "127.0.0.1:9765";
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

function isLoopbackAddress(address: string | undefined): boolean {
  if (!address) return false;
  const normalized = address.toLowerCase().replace(/^::ffff:/, "");
  return normalized === "::1" || normalized === "localhost" || /^127(?:\.\d{1,3}){3}$/.test(normalized);
}

function isLoopbackHost(value: string | undefined): boolean {
  if (!value) return false;
  try {
    const hostname = new URL(`http://${value}`).hostname.toLowerCase();
    return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]";
  } catch {
    return false;
  }
}

const workbenchOrigins = new Set(["http://localhost:9664", "http://127.0.0.1:9664", "http://[::1]:9664"]);
function isWorkbenchOrigin(value: string | undefined): boolean {
  if (!value) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" && !parsed.username && !parsed.password && workbenchOrigins.has(parsed.origin);
  } catch { return false; }
}
function allowsEnvironmentExecutionRequest(incoming: IncomingMessage): boolean {
  if (!isLoopbackAddress(incoming.socket.remoteAddress) || !isLoopbackHost(incoming.headers.host)) return false;
  const fetchSite = incoming.headers["sec-fetch-site"];
  if (fetchSite && fetchSite !== "same-origin") return false;
  const origin = incoming.headers.origin;
  if (origin !== undefined) return isWorkbenchOrigin(origin);
  if (fetchSite !== "same-origin" || !incoming.headers.referer) return false;
  try { return isWorkbenchOrigin(new URL(incoming.headers.referer).origin); }
  catch { return false; }
}

function allowsMcpRequest(incoming: IncomingMessage): boolean {
  if (!isLoopbackAddress(incoming.socket.remoteAddress) || !isLoopbackHost(incoming.headers.host)) return false;
  const origin = incoming.headers.origin;
  if (origin === undefined) return true;
  try {
    const parsed = new URL(origin);
    return parsed.protocol === "http:" && !parsed.username && !parsed.password && isLoopbackHost(parsed.host);
  } catch {
    return false;
  }
}

export function createBackendServer(options: { mcpSessionIdleTimeoutMs?: number; harnessRuntimeUrl?: string } = {}) {
  const idleTimeoutMs = options.mcpSessionIdleTimeoutMs ?? 30 * 60 * 1000;
  if (!Number.isFinite(idleTimeoutMs) || idleTimeoutMs <= 0) throw new RangeError("MCP session idle timeout must be a positive finite number");
  const sweepIntervalMs = Math.min(idleTimeoutMs, 60_000);
  const mcpSessions = new Map<string, McpSession>();

  const sweepExpiredMcpSessions = () => {
    const now = Date.now();
    for (const [id, session] of mcpSessions) {
      if (now - session.lastActivityAt >= idleTimeoutMs) {
        mcpSessions.delete(id);
        void session.handler.close();
      }
    }
  };
  const mcpSessionSweep = setInterval(sweepExpiredMcpSessions, sweepIntervalMs);
  mcpSessionSweep.unref();

  const backend = createServer(async (incoming, outgoing) => {
    // MCP Streamable HTTP endpoint
    const requestUrl = new URL(incoming.url || "/", "http://127.0.0.1");
    if (["/mcp", "/harness-mcp", "/harness-control-mcp"].includes(requestUrl.pathname)) {
      const profile = requestUrl.pathname === "/harness-mcp" ? "harness" : requestUrl.pathname === "/harness-control-mcp" ? "control" : "external";
      const projectScope = profile === "harness" ? requestUrl.searchParams.get("project") || "" : undefined;
      if (profile === "harness" && !safeProjectDir(projectScope || "")) {
        await sendResponse(Response.json({ error: "Harness MCP 必须绑定有效的项目目录名" }, { status: 400 }), outgoing);
        return;
      }
      if (!allowsMcpRequest(incoming)) {
        await sendResponse(Response.json({ error: "MCP 仅允许来自本机的请求" }, { status: 403 }), outgoing);
        return;
      }

      const now = Date.now();
      sweepExpiredMcpSessions();

      const sessionId = incoming.headers["mcp-session-id"];
      if (typeof sessionId === "string") {
        const session = mcpSessions.get(sessionId);
        if (!session || session.profile !== profile || session.projectScope !== projectScope) {
          await sendResponse(Response.json({ error: "MCP session 不存在或已过期" }, { status: 404 }), outgoing);
          return;
        }
        session.lastActivityAt = now;
        await session.handler.transport.handleRequest(incoming, outgoing);
        return;
      }

      // Each initialize request needs its own transport. Sharing one transport
      // makes the second Agent receive “Server already initialized”.
      const handler = profile === "control"
        ? createHarnessControlMcpHandler(options.harnessRuntimeUrl || process.env.ALPHA_HARNESS_RUNTIME_URL)
        : createMcpHandler(profile, projectScope);
      try {
        await handler.ready;
        await handler.transport.handleRequest(incoming, outgoing);
        const createdSessionId = handler.transport.sessionId;
        if (!createdSessionId) {
          void handler.close();
          return;
        }
        mcpSessions.set(createdSessionId, { handler, lastActivityAt: now, profile, projectScope });
        handler.transport.onclose = () => { mcpSessions.delete(createdSessionId); };
      } catch (error) {
        void handler.close();
        if (!outgoing.destroyed) {
          await sendResponse(Response.json({ error: String((error as Error)?.message || error) }, { status: 500 }), outgoing);
        }
      }
      return;
    }

    const controller = new AbortController();
    incoming.once("aborted", () => controller.abort());
    outgoing.once("close", () => {
      if (!outgoing.writableEnded) controller.abort();
    });

    try {
      const request = makeRequest(incoming, controller);
      const url = new URL(request.url);
      const route = routes[url.pathname];
      const handler = route?.[request.method];
      if (!handler) {
        await sendResponse(Response.json({ error: route ? "Method not allowed" : "Not found" }, { status: route ? 405 : 404, headers: route ? { Allow: Object.keys(route).join(", ") } : {} }), outgoing);
        return;
      }
      if (url.pathname === "/api/environment-execution") {
        if (!allowsEnvironmentExecutionRequest(incoming)) {
          await sendResponse(Response.json({ error: "环境命令只允许由本机工作台发起" }, { status: 403 }), outgoing);
          return;
        }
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
  backend.once("close", () => {
    clearInterval(mcpSessionSweep);
    stopAllEnvironmentJobs();
    const sessions = [...mcpSessions.values()];
    mcpSessions.clear();
    for (const session of sessions) void session.handler.close();
  });
  return backend;
}

if (process.argv[1] && resolve(fileURLToPath(import.meta.url)) === resolve(process.argv[1])) {
  const server = createBackendServer();
  server.listen(9765, "127.0.0.1", () => console.log("Backend ENV listening on http://127.0.0.1:9765"));
  const stop = () => server.close(() => process.exit(0));
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
}
