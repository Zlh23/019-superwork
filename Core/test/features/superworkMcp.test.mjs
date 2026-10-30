import assert from "node:assert/strict";
import test from "node:test";
import { createMcpHandler } from "mcp-handler";
import { registerSuperworkMcpTools } from "../../src/ProjectData/superworkMcp.ts";
import { assertLocalhostMcpRequest } from "../../src/ProjectData/localhostGuard.ts";

function mcpPost(handler, body) {
  return handler(new Request("http://127.0.0.1:9664/api/mcp", {
    method: "POST",
    headers: {
      host: "127.0.0.1:9664",
      accept: "application/json, text/event-stream",
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
  }));
}

async function readJsonRpc(response) {
  const contentType = response.headers.get("content-type") || "";
  const text = await response.text();
  if (contentType.includes("text/event-stream")) {
    const dataLine = text.split("\n").find(line => line.startsWith("data: "));
    assert.ok(dataLine, `缺少 SSE data: ${text}`);
    return JSON.parse(dataLine.slice(6));
  }
  return JSON.parse(text);
}

test("MCP Streamable HTTP initialize 与 tools/list 可用", async () => {
  const handler = createMcpHandler(server => registerSuperworkMcpTools(server), {
    serverInfo: { name: "019-superwork-core-test", version: "0.0.0" },
  });

  const initResponse = await mcpPost(handler, {
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: {
      protocolVersion: "2025-03-26",
      capabilities: {},
      clientInfo: { name: "test", version: "0.0.0" },
    },
  });
  assert.equal(initResponse.status, 200);
  const initPayload = await readJsonRpc(initResponse);
  assert.equal(initPayload.id, 1);
  assert.ok(initPayload.result?.serverInfo?.name || initPayload.result?.capabilities);

  const listResponse = await mcpPost(handler, {
    jsonrpc: "2.0",
    id: 2,
    method: "tools/list",
    params: {},
  });
  assert.equal(listResponse.status, 200);
  const listPayload = await readJsonRpc(listResponse);
  const names = (listPayload.result?.tools || []).map(tool => tool.name).sort();
  assert.deepEqual(names, [
    "apply_project_patch",
    "list_projects",
    "read_entity",
    "read_project_map",
  ]);
});

test("MCP 路由护栏在跨源时先于 handler 拒绝", async () => {
  const blocked = assertLocalhostMcpRequest(new Request("http://127.0.0.1:9664/api/mcp", {
    method: "POST",
    headers: { host: "127.0.0.1:9664", origin: "https://attacker.test" },
  }));
  assert.equal(blocked?.status, 403);
});
