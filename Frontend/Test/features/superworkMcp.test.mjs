import assert from "node:assert/strict";
import { cp, mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { createMcpHandler } from "mcp-handler";
import { registerSuperworkMcpTools } from "../../../Backend/src/ProjectData/superworkMcp.ts";
import { registerProjectValidationTestTools } from "../../../Backend/src/ProjectValidation/testMcp.ts";
import { assertLocalhostMcpRequest } from "../../../Backend/src/ProjectData/localhostGuard.ts";
import { createTestSnakeProject } from "../support/test-snake-project.mjs";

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
    "discover_test_suites",
    "find_project_work",
    "initialize_project_documents",
    "list_project_test_runs",
    "list_projects",
    "query_decision_sources",
    "read_current_project_test_status",
    "read_document_relations",
    "read_entity",
    "read_project_map",
    "read_project_test_run",
    "read_project_tests",
    "read_task_context",
    "resolve_test_review",
    "run_project_tests",
    "search_project",
  ]);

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
  assert.ok(Array.isArray(compactMap.environments[0].domains[0].interfaces));
  assert.equal("testCatalog" in compactMap, false);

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

test("MCP 拒绝越界和绝对测试路径并保持原文档不变", async t => {
  const projectsRoot = await mkdtemp(path.join(os.tmpdir(), "superwork-test-catalog-paths-"));
  const projectKey = "019-superwork";
  const destination = path.join(projectsRoot, projectKey);
  const sourceRoot = path.resolve(process.cwd(), "..");
  const previousRoot = process.env.SUPERWORK_PROJECTS_ROOT;
  t.after(async () => {
    if (previousRoot === undefined) delete process.env.SUPERWORK_PROJECTS_ROOT;
    else process.env.SUPERWORK_PROJECTS_ROOT = previousRoot;
    await rm(projectsRoot, { recursive: true, force: true });
  });
  await cp(path.join(sourceRoot, ".Superwork"), path.join(destination, ".Superwork"), { recursive: true });
  for (const environment of ["Frontend", "Backend", "Agent"]) {
    await cp(path.join(sourceRoot, environment), path.join(destination, environment), {
      recursive: true,
      filter: source => !["node_modules", "vendor", ".next", "test-results", ".git"].some(segment => source.split(path.sep).includes(segment)),
    });
  }
  process.env.SUPERWORK_PROJECTS_ROOT = projectsRoot;

  const projectDocumentPath = path.join(destination, ".Superwork/test.json");
  const originalText = await readFile(projectDocumentPath, "utf8");
  const originalCatalog = JSON.parse(originalText).testCatalog;
  const fullCatalogRead = (await readJsonRpc(await mcpPost(createMcpHandler(server => { registerSuperworkMcpTools(server); }, {
    serverInfo: { name: "019-superwork-test-entity-read", version: "0.0.0" },
  }), {
    jsonrpc: "2.0", id: 39, method: "tools/call",
    params: { name: "read_project_map", arguments: { projectKey, includeTestCatalog: true } },
  }))).result;
  assert.equal(fullCatalogRead.isError, false);
  assert.deepEqual(JSON.parse(fullCatalogRead.content[0].text).testCatalog, originalCatalog);
  const handler = createMcpHandler(server => { registerSuperworkMcpTools(server); registerProjectValidationTestTools(server); }, {
    serverInfo: { name: "019-superwork-catalog-path-test", version: "0.0.0" },
  });
  const callPatch = async (id, catalog) => {
    const response = await mcpPost(handler, {
      jsonrpc: "2.0", id, method: "tools/call",
      params: { name: "apply_project_patch", arguments: { projectKey, changes: [{ op: "replace_test_catalog", testCatalog: catalog }] } },
    });
    return (await readJsonRpc(response)).result;
  };
  const firstEntry = [...originalCatalog.interfaces, ...originalCatalog.domains, ...originalCatalog.environments, ...originalCatalog.project]
    .find(entry => entry.judge === "exit-code");
  assert.ok(firstEntry?.files.length);
  for (const [index, invalidPath] of [
    "../outside.mjs", "/tmp/external.mjs",
  ].entries()) {
    const invalidCatalog = structuredClone(originalCatalog);
    const entry = [...invalidCatalog.interfaces, ...invalidCatalog.domains, ...invalidCatalog.environments, ...invalidCatalog.project]
      .find(candidate => candidate.id === firstEntry.id);
    entry.files[0] = invalidPath;
    const result = await callPatch(40 + index, invalidCatalog);
    assert.equal(result?.isError, true);
    assert.match(result.content[0].text, /相对路径/u);
    assert.equal(await readFile(projectDocumentPath, "utf8"), originalText);
  }
  const domainCatalogResult = (await readJsonRpc(await mcpPost(handler, {
    jsonrpc: "2.0", id: 50, method: "tools/call",
    params: { name: "apply_project_patch", arguments: { projectKey, changes: [{
      op: "set_field", target: { kind: "domain", id: "project-validation" }, field: "testCatalog", value: originalCatalog,
    }] } },
  }))).result;
  assert.equal(domainCatalogResult?.isError, true);
  assert.match(domainCatalogResult.content[0].text, /不允许修改 domain 的字段 testCatalog/u);
  assert.equal(await readFile(projectDocumentPath, "utf8"), originalText);
});

test("无 ProjectValidation Domain 的项目可通过 MCP 登记、读取和查询 Test JSON", async t => {
  const projectsRoot = await mkdtemp(path.join(os.tmpdir(), "superwork-mcp-project-test-json-"));
  const projectKey = "test-snake-" + randomUUID();
  const projectRoot = path.join(projectsRoot, projectKey);
  const previousRoot = process.env.SUPERWORK_PROJECTS_ROOT;
  t.after(async () => {
    if (previousRoot === undefined) delete process.env.SUPERWORK_PROJECTS_ROOT;
    else process.env.SUPERWORK_PROJECTS_ROOT = previousRoot;
    await rm(projectsRoot, { recursive: true, force: true });
  });
  await createTestSnakeProject(projectRoot);
  process.env.SUPERWORK_PROJECTS_ROOT = projectsRoot;
  const handler = createMcpHandler(server => { registerSuperworkMcpTools(server); registerProjectValidationTestTools(server); }, {
    serverInfo: { name: "superwork-project-test-json", version: "0.0.0" },
  });
  const call = async (id, name, args) => (await readJsonRpc(await mcpPost(handler, {
    jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args },
  }))).result;
  const catalog = { interfaces: [], domains: [], environments: [], project: [{
    id: "project-check", title: "Project check", targets: [{ kind: "project", id: "test-snake-fixture" }],
    verification: "Run the project check.", expectedOutput: "The project behavior matches its acceptance criteria.", files: [], judge: "exit-code", workingDirectory: ".", command: ["node", "-e", "process.exit(0)"],
  }] };
  const patchResult = await call(1, "apply_project_patch", { projectKey, changes: [
    { op: "replace_test_catalog", testCatalog: catalog },
  ] });
  assert.equal(patchResult.isError, false);
  const statusResult = await call(2, "read_current_project_test_status", { projectKey });
  const status = JSON.parse(statusResult.content[0].text);
  assert.equal(status.state, "untested");
  assert.deepEqual(status.summary, { total: 1, passed: 0, failed: 0, review: 0, untested: 1 });
  assert.equal(status.cases[0].testId, "project-check");
  const runResult = await call(3, "run_project_tests", { projectKey, selection: "unfinished" });
  assert.equal(runResult.isError, false);
  const result = JSON.parse(runResult.content[0].text);
  assert.equal(result.summary.passed, 1);
  assert.deepEqual(result.exceptions, []);
  const completed = JSON.parse((await call(4, "read_current_project_test_status", { projectKey })).content[0].text);
  assert.equal(completed.summary.passed, 1);
  assert.equal(completed.cases[0].state, "passed");
});

test("MCP 路由护栏在跨源时先于 handler 拒绝", async () => {
  const blocked = assertLocalhostMcpRequest(new Request("http://127.0.0.1:9664/api/mcp", {
    method: "POST",
    headers: { host: "127.0.0.1:9664", origin: "https://attacker.test" },
  }));
  assert.equal(blocked?.status, 403);
});
