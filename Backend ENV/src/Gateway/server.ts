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
import { createHarnessTicketAgentMcpHandler } from "@backend/Harness Tools/harnessTicketAgentMcp";
import { createHarnessAspectReviewMcpHandler } from "@backend/Gateway/harnessAspectReviewMcp";
import { loadLocalEnvironment } from "@backend/Gateway/loadLocalEnvironment";
import { safeProjectDir } from "@backend/Workspace/projectPath";

loadLocalEnvironment();

type Route = (request: Request) => Response | Promise<Response>;
type McpHandler = ReturnType<typeof createMcpHandler>;
type McpSession = { handler: McpHandler | ReturnType<typeof createHarnessControlMcpHandler> | ReturnType<typeof createHarnessTicketAgentMcpHandler> | ReturnType<typeof createHarnessAspectReviewMcpHandler>; lastActivityAt: number; profile: "external" | "harness" | "control" | "ticket-agent" | "ticket-agent-project" | "ticket-agent-release-project" | "aspect-review"; projectScope?: string; capabilityToken?: string };
type McpListener = "combined" | "external" | "harness-internal" | "none";
const MCP_PATHS = ["/mcp", "/harness-mcp", "/harness-control-mcp", "/harness-ticket-agent-mcp", "/harness-ticket-agent-project-mcp", "/harness-ticket-agent-release-project-mcp", "/harness-aspect-review-mcp"] as const;
const EXTERNAL_MCP_PATHS = new Set(["/mcp", "/harness-control-mcp"]);
const INTERNAL_MCP_PATHS = new Set(["/harness-mcp", "/harness-ticket-agent-mcp", "/harness-ticket-agent-project-mcp", "/harness-ticket-agent-release-project-mcp", "/harness-aspect-review-mcp"]);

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

async function resolveTicketAgentProject(runtimeUrl: string, capabilityToken: string) {
  const response = await fetch(new URL("/api/harness", runtimeUrl), {
    method: "POST",
    headers: { "content-type": "application/json", "x-harness-ticket-agent-token": capabilityToken },
    body: JSON.stringify({ action: "ticket-agent-project" }),
    signal: AbortSignal.timeout(15_000),
    cache: "no-store",
  });
  const result = await response.json() as { project?: unknown; ticketType?: unknown; error?: string };
  if (!response.ok || typeof result.project !== "string" || !safeProjectDir(result.project)) {
    throw new Error(result.error || "工单会话没有有效的项目绑定");
  }
  return { project: result.project, ticketType: result.ticketType === "version_release" ? "version_release" : "task" };
}

async function resolveAspectReviewProject(runtimeUrl: string, capabilityToken: string) {
  const response = await fetch(new URL("/api/harness", runtimeUrl), {
    method: "POST",
    headers: { "content-type": "application/json", "x-harness-aspect-review-token": capabilityToken },
    body: JSON.stringify({ action: "aspect-review-project" }),
    signal: AbortSignal.timeout(15_000),
    cache: "no-store",
  });
  const result = await response.json() as { project?: unknown; error?: string };
  if (!response.ok || typeof result.project !== "string" || !safeProjectDir(result.project)) {
    throw new Error(result.error || "Aspect 审查没有有效的项目绑定");
  }
  return result.project;
}

export function createBackendServer(options: { mcpSessionIdleTimeoutMs?: number; harnessRuntimeUrl?: string; mcpListener?: McpListener } = {}) {
  const mcpListener = options.mcpListener ?? "combined";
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
    if ((MCP_PATHS as readonly string[]).includes(requestUrl.pathname)) {
      const allowed = mcpListener === "combined" || mcpListener === "external" && EXTERNAL_MCP_PATHS.has(requestUrl.pathname) || mcpListener === "harness-internal" && INTERNAL_MCP_PATHS.has(requestUrl.pathname);
      if (!allowed) {
        await sendResponse(Response.json({ error: "该 MCP 入口不属于此监听端口" }, { status: 404 }), outgoing);
        return;
      }
      const profile = requestUrl.pathname === "/harness-mcp" ? "harness" : requestUrl.pathname === "/harness-control-mcp" ? "control" : requestUrl.pathname === "/harness-ticket-agent-mcp" ? "ticket-agent" : requestUrl.pathname === "/harness-ticket-agent-project-mcp" ? "ticket-agent-project" : requestUrl.pathname === "/harness-ticket-agent-release-project-mcp" ? "ticket-agent-release-project" : requestUrl.pathname === "/harness-aspect-review-mcp" ? "aspect-review" : "external";
      let projectScope = profile === "harness" ? requestUrl.searchParams.get("project") || "" : undefined;
      const authorization = incoming.headers.authorization || "";
      const isTicketAgentProject = profile === "ticket-agent-project" || profile === "ticket-agent-release-project";
      const capabilityToken = (profile === "ticket-agent" || isTicketAgentProject || profile === "aspect-review") && /^Bearer ([0-9a-f]{64})$/i.test(authorization) ? authorization.slice(7) : undefined;
      if ((profile === "ticket-agent" || isTicketAgentProject || profile === "aspect-review") && !capabilityToken) {
        await sendResponse(Response.json({ error: "专用 Harness MCP 需要有效的会话凭证" }, { status: 401 }), outgoing);
        return;
      }
      if (isTicketAgentProject) {
        try {
          const runtimeUrl = options.harnessRuntimeUrl || process.env.ALPHA_HARNESS_RUNTIME_URL || "http://127.0.0.1:9965";
          const binding = await resolveTicketAgentProject(runtimeUrl.replace(/\/$/, ""), capabilityToken!);
          projectScope = binding.project;
          if ((profile === "ticket-agent-release-project") !== (binding.ticketType === "version_release")) throw new Error("当前工单类型不允许使用该项目 MCP");
        } catch (error) {
          await sendResponse(Response.json({ error: error instanceof Error ? error.message : "工单项目绑定不可用" }, { status: 403 }), outgoing);
          return;
        }
      }
      if (profile === "aspect-review") {
        try {
          const runtimeUrl = (options.harnessRuntimeUrl || process.env.ALPHA_HARNESS_RUNTIME_URL || "http://127.0.0.1:9965").replace(/\/$/, "");
          projectScope = await resolveAspectReviewProject(runtimeUrl, capabilityToken!);
        } catch (error) {
          await sendResponse(Response.json({ error: error instanceof Error ? error.message : "Aspect 审查项目绑定不可用" }, { status: 403 }), outgoing);
          return;
        }
      }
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
        if (!session || session.profile !== profile || session.projectScope !== projectScope || session.capabilityToken !== capabilityToken) {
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
        : profile === "ticket-agent"
          ? createHarnessTicketAgentMcpHandler(capabilityToken!, options.harnessRuntimeUrl || process.env.ALPHA_HARNESS_RUNTIME_URL)
          : profile === "aspect-review"
            ? createHarnessAspectReviewMcpHandler(capabilityToken!, options.harnessRuntimeUrl || process.env.ALPHA_HARNESS_RUNTIME_URL)
        : profile === "ticket-agent-project" || profile === "ticket-agent-release-project"
            ? createMcpHandler(profile, projectScope)
          : createMcpHandler(profile, projectScope);
      try {
        await handler.ready;
        await handler.transport.handleRequest(incoming, outgoing);
        const createdSessionId = handler.transport.sessionId;
        if (!createdSessionId) {
          void handler.close();
          return;
        }
        mcpSessions.set(createdSessionId, { handler, lastActivityAt: now, profile, projectScope, capabilityToken });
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
  const listeners = [
    { server: createBackendServer({ mcpListener: "none" }), port: 9765, label: "HTTP API" },
    { server: createBackendServer({ mcpListener: "external" }), port: 18765, label: "External MCP" },
    { server: createBackendServer({ mcpListener: "harness-internal" }), port: 28765, label: "Harness internal MCP" },
  ];
  let stopping = false;
  const closeAll = () => Promise.all(listeners.map(({ server }) => new Promise<void>((resolveClose) => {
    if (!server.listening) { resolveClose(); return; }
    server.close(() => resolveClose());
  })));
  const stop = () => {
    if (stopping) return;
    stopping = true;
    void closeAll().then(() => process.exit(0));
  };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  Promise.all(listeners.map(({ server, port, label }) => new Promise<void>((resolveListen, rejectListen) => {
    const onError = (error: Error) => rejectListen(new Error(`${label} 无法监听 127.0.0.1:${port}：${error.message}`));
    server.once("error", onError);
    server.listen(port, "127.0.0.1", () => {
      server.off("error", onError);
      console.log(`${label} listening on http://127.0.0.1:${port}`);
      resolveListen();
    });
  }))).catch(async (error) => {
    console.error(error instanceof Error ? error.message : error);
    stopping = true;
    await closeAll();
    process.exitCode = 1;
  });
}
