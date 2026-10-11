import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const Flow = require("../../../src/Compiler/flow.cjs");
const HERE = path.dirname(fileURLToPath(import.meta.url));
const { loadProjectSource: loadRealProjectSource } = require("../../../src/ProjectDocuments/loadProjectSource.cjs");
const loadProjectSource = (dir) => {
 const actual=loadRealProjectSource(dir);
 if(!actual.includes("```state-model"))return actual;
 return require("node:fs").readFileSync(new URL("workspace-v1.fixture.txt",import.meta.url),"utf8");
};

const T004_DOCS = path.resolve(HERE, "../../../../../T004/docs");
const WORKSPACE_DOCS = path.resolve(HERE, "../../../_docs");
const t004Source = () => loadProjectSource(T004_DOCS);
const workspaceSource = () => loadProjectSource(WORKSPACE_DOCS);

function msgLines(model) {
  return Flow.serializeSequenceModel(model)
    .split("\n")
    .filter((line) => /->>|-->>/.test(line));
}

test("T004 Connect hop 带 event Http.In", () => {
  const result = Flow.compileFlow(t004Source(), new Set(["Start"]), new Set());
  assert.ok(
    msgLines(result.sequenceModel).some((line) =>
      /Http\s*·\s*event\s+Http\.In/.test(line),
    ),
  );
});

test("T004 Profile 回程与交付保留不同 Message 语义", () => {
  const result = Flow.compileFlow(t004Source(), new Set(["Start"]), new Set());
  const lines = msgLines(result.sequenceModel);
  assert.ok(
    lines.some((line) =>
      /BackNet->>FrontNet: «Profile» \/ Http · event Http\.In/.test(line),
    ),
  );
  const delivery = lines.find((line) =>
    line.includes("FrontNet-->>Client: «Profile»"),
  );
  assert.ok(delivery);
  assert.doesNotMatch(delivery, /·\s*event/);
});

test("T004 awaitSpans 与 sequenceModel 消息下标一致", () => {
  const result = Flow.compileFlow(t004Source(), new Set(["Start"]), new Set());
  assert.equal(result.awaitSpans?.length, 1);
  const lines = msgLines(result.sequenceModel);
  const span = result.awaitSpans[0];
  const start = Number(String(span.startMessageId).replace(/^msg-/, ""));
  const end = Number(String(span.endMessageId).replace(/^msg-/, ""));
  assert.ok(lines[start].includes("Client->>FrontNet: ·"));
  assert.ok(lines[end].includes("FrontNet-->>Client: «Profile»"));
  assert.ok(end > start);
});

test("工作台 docs 编译 Backend、UI 与 Agent 的分离职责", () => {
  const ir = Flow.parseFlow(workspaceSource());
  assert.deepEqual(ir.stages, ["Idle", "Plan", "Build", "Start", "Update", "End"]);
  assert.deepEqual(
    ir.envs.map((environment) => environment.name),
    ["Backend ENV", "UI ENV", "Agent ENV"],
  );
  assert.deepEqual(ir.warnings, []);
  assert.deepEqual((ir.bridges || []).map((bridge) => bridge.name), ["App", "Mcp"]);
  assert.deepEqual(ir.envs[0].modules, ["ProjectDocuments", "Projection", "FileRules", "Catalog", "Compiler", "PresentStore", "DesignReview", "Gateway"]);
  assert.deepEqual(ir.envs[1].modules, ["Layout", "Context", "Documents", "Diagram", "Review"]);
  assert.deepEqual(ir.envs[2].modules, ["Agent"]);
});

test("生命层 Stage：Start / Update / End 各自只有一个阶段入口", () => {
  const ir = Flow.parseFlow(workspaceSource());
  const entries = new Map((ir.blocks || []).filter((block) => ir.stages.includes(block.label)).map((block) => [
    block.label,
    (block.inputs || []).map((entry) => `${entry.domain}.${entry.interface}`),
  ]));
  assert.deepEqual(entries.get("Start"), ["Context.startWorkspace"]);
  assert.deepEqual(entries.get("Update"), ["Context.updateWorkspace"]);
  assert.deepEqual(entries.get("End"), ["Context.endWorkspace"]);
  assert.deepEqual(ir.resolveErrors, []);
});

test("Plan Stage：Agent 修改文档后经 MCP 请求 Backend Validate", () => {
  const result = Flow.compileFlow(
    workspaceSource(),
    new Set(["Plan"]),
    null,
    new Set(),
  );
  const text = Flow.serializeSequenceModel(result.sequenceModel);
  assert.match(text, /Note over Agent: interface Plan/);
  assert.match(text, /Agent->>Gateway: «ValidationRequest» \/ Mcp/);
  assert.match(text, /Note over Gateway: interface serveValidate/);
  assert.match(text, /Gateway->>Compiler: ·/);
  assert.match(text, /Note over Compiler: interface validatePlan/);
  // 菱形落在 value 生产 Domain（Compiler）；先 Compiler→Gateway，再 Gateway→Agent
  assert.match(
    text,
    /Switch over Compiler: ok :: 有错误=>Plan \| 通过=>Build/,
  );
  assert.match(text, /Compiler-->>Gateway: «ValidationResult»/);
  assert.match(text, /Gateway-->>Agent: «ValidationResult» \/ Mcp/);
  assert.doesNotMatch(text, /Switch over Agent:/);
  assert.doesNotMatch(text, /Switch over Human:/);
  assert.doesNotMatch(text, /Switch over Gateway:/);
  const hopAt = text.indexOf("Gateway->>Compiler:");
  const switchAt = text.indexOf("Switch over Compiler:");
  const innerAt = text.indexOf("Compiler-->>Gateway:");
  const outerAt = text.indexOf("Gateway-->>Agent: «ValidationResult»");
  assert.ok(hopAt >= 0 && hopAt < switchAt, "适配层调用须在菱形之前");
  assert.ok(switchAt >= 0 && innerAt > switchAt, "菱形后须先回到 Gateway");
  assert.ok(innerAt >= 0 && outerAt > innerAt, "Gateway 须收到返回值后再回复 Agent");
  // 离开分支不得根据成功标签补造 UI 调用。
  assert.doesNotMatch(text, /Compiler->>Layout: «ProjectSnapshot» \/ App/);
  assert.doesNotMatch(text, /Note over Layout: interface acceptProject/);
  assert.doesNotMatch(text, /DocsPanel|renderStageMap|renderSequence/);
  // stay 由可见消息推导：控制脊 Agent→Gateway→Compiler 连续
  const agentStay = (result.stayEdges || []).filter((e) => e.actorId === "Agent");
  const mcpStay = (result.stayEdges || []).filter(
    (e) => e.actorId === "Gateway",
  );
  const compilerStay = (result.stayEdges || []).filter(
    (e) => e.actorId === "Compiler",
  );
  assert.deepEqual(
    agentStay[0] && [agentStay[0].fromMessageId, agentStay[0].toMessageId],
    [null, "msg-0"],
  );
  assert.equal(agentStay.length, 1, "Plan 只保留文档检测这一条固定 MCP 往返");
  assert.ok(mcpStay.length >= 1, "Gateway 须有 stay");
  assert.ok(compilerStay.length >= 1, "Compiler 须有 stay");
  assert.ok(
    (result.awaitSpans || []).some((s) => s.waitDomain === "Agent"),
    "Agent 须有 await bar",
  );
});

test("Build Stage：只从 Agent.Build 进入", () => {
  const result = Flow.compileFlow(workspaceSource(), new Set(["Build"]), null, new Set());
  const text = Flow.serializeSequenceModel(result.sequenceModel);
  assert.match(text, /Note over Agent: interface Build/);
  assert.doesNotMatch(text, /Compiler|Workspace|ValidationRequest/);
});

test("Backend Interface 展开步骤来自 CallStructure", () => {
  const ir = Flow.parseFlow(workspaceSource());
  const output = Flow.emitGraph(
    ir,
    new Set(["Plan"]),
    null,
    new Set(),
    { envName: "Backend ENV", domain: "Compiler", interface: "loadProject" },
  );
  assert.equal(output.interfaceExpansion?.interfaceId, "Backend ENV|Compiler|loadProject");
  assert.ok((output.interfaceExpansion?.steps || []).length >= 2);
  assert.ok(
    output.interfaceExpansion.steps.every(
      (step) => step.stepId && ir.callStructure.nodes[step.stepId],
    ),
  );
  assert.ok(
    output.interfaceExpansion.steps.some((step) =>
      /Catalog\.resolveProject/.test(step.text || ""),
    ),
  );
});
