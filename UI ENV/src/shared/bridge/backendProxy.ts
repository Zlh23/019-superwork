const backendOrigin = () => (process.env.BACKEND_ORIGIN || "http://127.0.0.1:9765").replace(/\/$/, "");

/** Same-origin UI route adapter; the backend is reached only through HTTP. */
export async function proxyBackendRequest(request: Request): Promise<Response> {
  const incomingUrl = new URL(request.url);
  const target = `${backendOrigin()}${incomingUrl.pathname}${incomingUrl.search}`;
  const headers = new Headers(request.headers);
  for (const name of ["host", "content-length", "connection", "accept-encoding"]) headers.delete(name);

  const init: RequestInit & { duplex?: "half" } = {
    method: request.method,
    headers,
    cache: "no-store",
    signal: request.signal,
  };
  if (request.method !== "GET" && request.method !== "HEAD") {
    init.body = request.body;
    init.duplex = "half";
  }

  try {
    return await fetch(target, init);
  } catch {
    return Response.json({ error: "Backend 服务暂不可用" }, { status: 503 });
  }
}
