const runtimeOrigin = (process.env.ALPHA_HARNESS_ORIGIN || "http://127.0.0.1:9965").replace(/\/$/, "");
const allowedOrigins = new Set(["http://localhost:9664", "http://127.0.0.1:9664"]);

export async function proxyHarnessRequest(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && !allowedOrigins.has(origin)) return Response.json({ error: "Harness 仅允许工作台访问" }, { status: 403 });
  const incoming = new URL(request.url);
  try {
    return await fetch(`${runtimeOrigin}/api/harness${incoming.search}`, {
      method: request.method,
      headers: request.method === "POST" ? { "content-type": "application/json" } : undefined,
      body: request.method === "POST" ? request.body : undefined,
      cache: "no-store",
      signal: request.signal,
      ...(request.method === "POST" ? { duplex: "half" } as RequestInit : {}),
    });
  } catch {
    return Response.json({ error: "Harness Runtime 暂不可用" }, { status: 503 });
  }
}
