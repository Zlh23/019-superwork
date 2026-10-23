import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const agentRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = path.resolve(agentRoot, "..");
const project = process.env.ALPHA_ONBOARDING_PROJECT || "010-my-alpha-workspace";
const target = "main";
const enabled = process.env.ALPHA_ONBOARDING_ACCEPTANCE === "1";

function mcpPayload(result) {
  const text = result.content?.find((item) => item.type === "text")?.text;
  assert.ok(text, "MCP 返回了可读取的结果");
  return JSON.parse(text);
}

function requireNoWarnings(result, label) {
  const state = result.structuredContent?.state;
  assert.ok(state, `${label}: MCP 响应透传了 state`);
  assert.equal(state.project, project, `${label}: 项目范围正确`);
  assert.equal(state.target, target, `${label}: 明确使用 Main 范围`);
  assert.deepEqual(state.warnings, [], `${label}: 没有结构警告`);
}

test("新 Agent 仅依赖 Skills 与 MCP 完成项目上手和 Feature 优先路由", async (t) => {
  if (!enabled) {
    t.skip("设置 ALPHA_ONBOARDING_ACCEPTANCE=1 后运行本地 MCP 上手验收");
    return;
  }
  const baseUrl = process.env.ALPHA_ONBOARDING_MCP_URL || "http://127.0.0.1:9765/mcp";
  let sessionId;
  let requestId = 0;

  async function rpc(method, params = {}) {
    const response = await fetch(baseUrl, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        ...(sessionId ? { "mcp-session-id": sessionId } : {}),
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: ++requestId, method, params }),
      signal: AbortSignal.timeout(30_000),
    });
    sessionId ||= response.headers.get("mcp-session-id");
    const body = await response.text();
    const data = body.match(/^data: (.+)$/m)?.[1];
    assert.ok(response.ok && data, `MCP ${method} 请求成功 (${response.status})`);
    const envelope = JSON.parse(data);
    assert.equal(envelope.error, undefined, `MCP ${method} 没有 JSON-RPC 错误`);
    return envelope.result;
  }

  await rpc("initialize", {
    protocolVersion: "2025-03-26",
    capabilities: {},
    clientInfo: { name: "alpha-onboarding-acceptance", version: "1.0.0" },
  });
  const initialized = await fetch(baseUrl, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-session-id": sessionId },
    body: JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }),
  });
  assert.ok(initialized.ok, "MCP 会话初始化完成");

  async function callTool(name, args) {
    const result = await rpc("tools/call", { name, arguments: { project, target, ...args } });
    assert.equal(result.isError, undefined, `${name} 工具调用成功`);
    requireNoWarnings(result, name);
    return mcpPayload(result);
  }

  const status = await callTool("status", {});
  assert.deepEqual(status.warnings, [], "当前 Main 项目没有警告");

  // These are the only local files the rehearsal may inspect: callable Skills.
  // It deliberately never opens README, source files, or .Alpha_Workspace data.
  const skill = async (group, name) => readFile(
    path.join(agentRoot, "src", group, name, "SKILL.md"),
    "utf8",
  );
  const [explain, flow, change, refactor] = await Promise.all([
    skill("Main Agent", "alpha-workspace-explain"),
    skill("Main Agent", "alpha-workspace-flow"),
    skill("Shared", "alpha-workspace-change"),
    skill("Sub Agent", "alpha-workspace-implementation"),
  ]);
  assert.match(explain, /Environment overview fields.*description.*dependencies.*communication.*startup/s);
  assert.match(explain, /retrievalMode/);
  assert.match(flow, /Debug, fix a bug, or adjust UI presentation.*alpha-workspace-change/s);
  assert.match(change, /Feature-first contract gate/);
  assert.match(change, /If runtime still violates a Feature that accurately describes/);
  assert.match(refactor, /require a confirmed `alpha-workspace-change` handoff/);

  const startupSearch = await callTool("search", {
    query: "项目 UI 启动命令 访问地址",
    types: ["environment"],
    limit: 8,
  });
  const startupHit = startupSearch.results.find((item) => item.path === "UI ENV");
  assert.ok(startupHit, "自然语言检索能定位 UI ENV 启动记录");
  assert.ok(["hybrid", "keyword"].includes(startupSearch.retrievalMode), "检索模式被明确返回");

  const environment = await callTool("environment", { action: "read", path: "UI ENV" });
  const uiEnvironment = environment.environments?.find((item) => item.name === "UI ENV")
    || environment.environment
    || environment;
  const environmentText = JSON.stringify(uiEnvironment);
  assert.match(environmentText, /npm run dev/);
  assert.match(environmentText, /9664/);
  assert.match(environmentText, /Backend ENV/);

  const featureSearch = await callTool("search", {
    query: "定位源码行数分布饼图属于哪个 Feature",
    types: ["feature"],
    limit: 8,
  });
  const featureHit = featureSearch.results.find((item) => item.path === "UI ENV.Layout.Workbench");
  assert.ok(featureHit, "自然语言检索能定位分布饼图 Feature");
  assert.match(featureHit.feature?.summary || featureHit.excerpt, /分布饼图/);

  t.diagnostic(JSON.stringify({
    project,
    target,
    startupPath: startupHit.path,
    startupRetrievalMode: startupSearch.retrievalMode,
    featurePath: featureHit.path,
    featureRetrievalMode: featureSearch.retrievalMode,
    warnings: status.warnings,
    inspectedInputs: "Main Skills + MCP only; no README, source, or backing project data",
  }));
});
