import assert from "node:assert/strict";
import { superworkTest } from "../testKit.mjs";

const projectKey = "019-superwork";
const coreUrl = process.env.SUPERWORK_CORE_URL || "http://127.0.0.1:9664";
const backendUrl = process.env.SUPERWORK_BACKEND_URL || "http://127.0.0.1:9666";
const endpoint = new URL("/api/mcp", coreUrl);

async function callMcp(id, method, params = {}) {
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
    },
    body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
    signal: AbortSignal.timeout(5_000),
  });
  assert.equal(response.status, 200, `${method} 应返回 HTTP 200`);
  const eventStream = await response.text();
  const message = eventStream.split(/\r?\n/u).find(line => line.startsWith("data: "));
  assert.ok(message, `${method} 应返回 MCP 消息`);
  const result = JSON.parse(message.slice("data: ".length));
  assert.equal(result.error, undefined, `${method} 不应返回 JSON-RPC 错误`);
  return result.result;
}

superworkTest(
  {
    testId: "test-project-runtime-usability",
    targetIds: [projectKey],
    requiresReview: false,
    expectedOutput: "工作台首页可访问；MCP 可初始化并读取 019-superwork 项目索引；项目结构诊断无错误。",
  },
  import.meta.url,
  "Frontend workbench and Backend MCP are usable over HTTP",
  async () => {
    const backendHealth = await fetch(new URL("/health", backendUrl), { signal: AbortSignal.timeout(5_000) });
    assert.equal(backendHealth.status, 200, "Backend 应作为独立 HTTP 服务运行");
    assert.deepEqual(await backendHealth.json(), { service: "019-superwork-backend", status: "ready" });

    const backendProjects = await fetch(new URL("/api/projects", backendUrl), { signal: AbortSignal.timeout(5_000) });
    assert.equal(backendProjects.status, 200, "Backend 应直接提供项目目录 API");
    const backendProjectList = await backendProjects.json();
    assert.ok((backendProjectList.projects || backendProjectList).some(project => project.id === projectKey), "Backend 项目 API 应包含当前项目");

    const frontendProjects = await fetch(new URL("/api/projects", coreUrl), { signal: AbortSignal.timeout(5_000) });
    assert.equal(frontendProjects.status, 200, "Frontend 应通过 HTTP 代理 Backend API");
    assert.deepEqual(await frontendProjects.json(), backendProjectList, "Frontend 代理应保留 Backend 的项目响应");

    const page = await fetch(new URL("/", coreUrl), { signal: AbortSignal.timeout(5_000) });
    assert.equal(page.status, 200, "工作台首页应返回 HTTP 200");
    assert.match(page.headers.get("content-type") || "", /text\/html/u, "工作台首页应返回 HTML");
    assert.match(await page.text(), /019 Superwork/u, "首页应呈现工作台内容而非空响应");

    const initialized = await callMcp(1, "initialize", {
      protocolVersion: "2025-03-26",
      capabilities: {},
      clientInfo: { name: "019-project-usability-test", version: "1.0" },
    });
    assert.equal(initialized.serverInfo?.name, "019-superwork-backend", "MCP 应标识为 Backend 服务");

    const toolList = await callMcp(2, "tools/list");
    assert.ok(toolList.tools?.some(tool => tool.name === "read_project_map"), "MCP 应公开项目索引读取工具");

    const readResult = await callMcp(3, "tools/call", {
      name: "read_project_map",
      arguments: { projectKey, includeDiagnostics: true },
    });
    assert.equal(readResult.isError, false, "项目索引读取不应报错");
    const map = JSON.parse(readResult.content?.find(item => item.type === "text")?.text || "null");
    assert.equal(map.project?.id, projectKey, "MCP 应返回当前项目索引");
    assert.ok(map.environments?.length, "项目索引应包含 Environment");
    assert.deepEqual(map.diagnostics?.errors, [], "当前项目索引不应有结构错误");
  },
);
