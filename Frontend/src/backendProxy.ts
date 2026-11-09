const backendOrigin = () => process.env.SUPERWORK_BACKEND_URL || "http://127.0.0.1:9666";

export async function proxyBackend(request: Request): Promise<Response> {
  const incoming = new URL(request.url);
  const target = new URL(`${incoming.pathname}${incoming.search}`, backendOrigin());
  const headers = new Headers(request.headers);
  headers.delete("host");
  headers.delete("content-length");
  try {
    const upstream = await fetch(target, {
      method: request.method,
      headers,
      ...(request.method === "GET" || request.method === "HEAD" ? {} : { body: await request.arrayBuffer() }),
      cache: "no-store",
      redirect: "manual",
      signal: request.signal,
    });
    return new Response(upstream.body, {
      status: upstream.status,
      statusText: upstream.statusText,
      headers: upstream.headers,
    });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Backend 暂不可用" }, {
      status: 503,
      headers: { "cache-control": "no-store", "retry-after": "1" },
    });
  }
}
