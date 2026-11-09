import assert from "node:assert/strict";
import test from "node:test";
import { createMcpHandler } from "mcp-handler";
import { registerSuperworkMcpTools } from "../../../Backend/src/ProjectData/superworkMcp.ts";
import { registerProjectValidationTestTools } from "../../../Backend/src/ProjectValidation/testMcp.ts";
import { assertLocalhostMcpRequest } from "../../../Backend/src/ProjectData/localhostGuard.ts";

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
  const handler = createMcpHandler(server => { registerSuperworkMcpTools(server); registerProjectValidationTestTools(server); }, {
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
    "initialize_project_documents",
    "list_project_test_runs",
    "list_projects",
    "read_current_project_test_status",
    "read_entity",
    "read_project_map",
    "read_project_test_run",
    "resolve_test_review",
    "run_project_tests",
    "search_project",
    "send_project_agent_message",
  ]);

  const invalidAgentResponse = await mcpPost(handler, {
    jsonrpc: "2.0", id: 11, method: "tools/call",
    params: { name: "send_project_agent_message", arguments: { projectKey: "missing-project", taskId: "plan-task", message: "test" } },
  });
  const invalidAgentPayload = await readJsonRpc(invalidAgentResponse);
  assert.equal(invalidAgentPayload.result?.isError, true, "项目 Agent 委派工具应拒绝不存在的项目");
  assert.match(invalidAgentPayload.result?.content?.[0]?.text || "", /不存在|有效的 Superwork 文档/u);

  const previousEmbeddingUrl = process.env.SUPERWORK_EMBEDDING_BASE_URL;
  delete process.env.SUPERWORK_EMBEDDING_BASE_URL;
  try {
    const searchResponse = await mcpPost(handler, {
      jsonrpc: "2.0", id: 10, method: "tools/call",
      params: { name: "search_project", arguments: { projectKey: "019-superwork", query: "search_project", types: ["operation"], limit: 3 } },
    });
    const searchPayload = await readJsonRpc(searchResponse);
    assert.notEqual(searchPayload.result?.isError, true);
    const search = JSON.parse(searchPayload.result?.content?.[0]?.text || "{}");
    assert.equal(search.retrievalMode, "keyword");
    assert.ok(search.results.some(result => result.id === "search_project"));
  } finally {
    if (previousEmbeddingUrl === undefined) delete process.env.SUPERWORK_EMBEDDING_BASE_URL;
    else process.env.SUPERWORK_EMBEDDING_BASE_URL = previousEmbeddingUrl;
  }

  const compactMapResponse = await mcpPost(handler, {
    jsonrpc: "2.0", id: 5, method: "tools/call",
    params: { name: "read_project_map", arguments: { projectKey: "019-superwork" } },
  });
  const compactMap = JSON.parse((await readJsonRpc(compactMapResponse)).result.content[0].text);
  assert.equal("graph" in compactMap, false);
  assert.equal("interfaces" in compactMap.environments[0].domains[0], false);

  const scopedMapResponse = await mcpPost(handler, {
    jsonrpc: "2.0", id: 6, method: "tools/call",
    params: { name: "read_project_map", arguments: { projectKey: "019-superwork", scope: { kind: "domain", id: "project-data" } } },
  });
  const scopedMap = JSON.parse((await readJsonRpc(scopedMapResponse)).result.content[0].text);
  assert.deepEqual(scopedMap.environments.map(environment => environment.domains.map(domain => domain.id)), [["project-data"]]);
  assert.equal("graph" in scopedMap, false);

  const graphMapResponse = await mcpPost(handler, {
    jsonrpc: "2.0", id: 7, method: "tools/call",
    params: { name: "read_project_map", arguments: { projectKey: "019-superwork", includeGraph: true } },
  });
  const graphMap = JSON.parse((await readJsonRpc(graphMapResponse)).result.content[0].text);
  assert.ok(Array.isArray(graphMap.graph.interfaces));

  const reportResponse = await mcpPost(handler, {
    jsonrpc: "2.0",
    id: 8,
    method: "tools/call",
    params: { name: "list_project_test_runs", arguments: { projectKey: "019-superwork", limit: 1 } },
  });
  assert.equal(reportResponse.status, 200);
  const reportPayload = await readJsonRpc(reportResponse);
  assert.notEqual(reportPayload.result?.isError, true);
  const reportResult = JSON.parse(reportPayload.result?.content?.[0]?.text || "{}");
  assert.ok(Array.isArray(reportResult.runs));
  assert.ok(!("cases" in (reportResult.runs[0] || {})), "run listing returns summaries, not raw case events");

  const invalidTargetResponse = await mcpPost(handler, {
    jsonrpc: "2.0",
    id: 9,
    method: "tools/call",
    params: { name: "run_project_tests", arguments: { projectKey: "019-superwork", target: { kind: "interface", id: "missing-interface" } } },
  });
  const invalidTargetPayload = await readJsonRpc(invalidTargetResponse);
  assert.equal(invalidTargetPayload.result?.isError, true);
  assert.match(invalidTargetPayload.result?.content?.[0]?.text || "", /找不到 Interface/u);
});

test("MCP 路由护栏在跨源时先于 handler 拒绝", async () => {
  const blocked = assertLocalhostMcpRequest(new Request("http://127.0.0.1:9664/api/mcp", {
    method: "POST",
    headers: { host: "127.0.0.1:9664", origin: "https://attacker.test" },
  }));
  assert.equal(blocked?.status, 403);
});
