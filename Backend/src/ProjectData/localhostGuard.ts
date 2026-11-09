/**
 * DNS-rebinding / cross-origin browser protection for the local MCP endpoint.
 * Non-browser MCP clients typically omit Origin; those requests are allowed when Host is localhost-class.
 */

const LOCALHOST_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]", "::1"]);

function hostnameOf(value: string): string {
  const trimmed = value.trim().toLowerCase();
  if (!trimmed) return "";
  try {
    if (trimmed.includes("://")) return new URL(trimmed).hostname.toLowerCase();
  } catch {
    return "";
  }
  // Host header may include port.
  if (trimmed.startsWith("[")) {
    const end = trimmed.indexOf("]");
    return end >= 0 ? trimmed.slice(0, end + 1) : trimmed;
  }
  return trimmed.split(":")[0] ?? trimmed;
}

function isLocalhostHost(hostHeader: string | null): boolean {
  if (!hostHeader) return false;
  const host = hostnameOf(hostHeader);
  return LOCALHOST_HOSTS.has(host);
}

function isLocalhostOrigin(originHeader: string | null): boolean {
  if (!originHeader) return true; // non-browser clients
  const host = hostnameOf(originHeader);
  return LOCALHOST_HOSTS.has(host);
}

export function assertLocalhostMcpRequest(request: Request): Response | null {
  const host = request.headers.get("host");
  if (!isLocalhostHost(host)) {
    return Response.json(
      { error: "拒绝非本机 Host；MCP 仅绑定 localhost" },
      { status: 403 },
    );
  }
  const origin = request.headers.get("origin");
  if (!isLocalhostOrigin(origin)) {
    return Response.json(
      { error: "拒绝非本机 Origin；禁止浏览器跨源访问本机 MCP 写入端点" },
      { status: 403 },
    );
  }
  return null;
}
