import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { AddressInfo } from "node:net";
import { handleRequest } from "./service.js";

const allowedOrigins = new Set(["http://localhost:9664", "http://127.0.0.1:9664"]);

const server = createServer(async (request: IncomingMessage, response: ServerResponse) => {
  const origin = request.headers.origin;
  if (origin && !allowedOrigins.has(origin)) {
    response.writeHead(403, { "content-type": "application/json" }).end(JSON.stringify({ error: "Harness 仅允许 Alpha Workspace 工作台访问" }));
    return;
  }
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(Buffer.from(chunk));
  const body = Buffer.concat(chunks).toString("utf8");
  const headers = new Headers();
  for (const [name, value] of Object.entries(request.headers)) {
    if (Array.isArray(value)) value.forEach((entry) => headers.append(name, entry));
    else if (value != null) headers.set(name, value);
  }
  try {
    const result = await handleRequest(request.method || "GET", new URL(request.url || "/", "http://127.0.0.1"), body, headers);
    response.writeHead(result.status, Object.fromEntries(result.headers.entries()));
    if (!result.body) { response.end(); return; }
    for await (const chunk of result.body) response.write(chunk);
    response.end();
  } catch (error) {
    response.writeHead(500, { "content-type": "application/json" }).end(JSON.stringify({ error: error instanceof Error ? error.message : "Harness Runtime 错误" }));
  }
});

const port = Number(process.env.ALPHA_HARNESS_PORT || 9965);
server.listen(port, "127.0.0.1", () => {
  const address = server.address() as AddressInfo;
  console.log(`Harness Runtime listening on http://127.0.0.1:${address.port}`);
});
process.once("SIGINT", () => server.close(() => process.exit(0)));
process.once("SIGTERM", () => server.close(() => process.exit(0)));
