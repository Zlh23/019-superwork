import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const Flow = require("../../../src/Compiler/flow.cjs");
const { loadProjectSource: loadRealProjectSource } = require("../../../src/ProjectDocuments/loadProjectSource.cjs");
const WORKSPACE_DOCS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../_docs");
const workspaceSource = () => loadRealProjectSource(WORKSPACE_DOCS);

test("工作台 docs 编译 Backend、UI 与 Agent 的分离职责", () => {
  const ir = Flow.parseFlow(workspaceSource());
  assert.deepEqual(ir.stages, ["Plan", "Build", "Start", "Update", "End"]);
  assert.deepEqual(
    ir.envs.map((environment) => environment.name),
    ["Backend ENV", "UI ENV", "Agent ENV"],
  );
  assert.deepEqual(ir.warnings, []);
  assert.deepEqual((ir.bridges || []).map((bridge) => bridge.name), ["App", "Mcp"]);
  assert.deepEqual(ir.envs[0].modules, ["Workspace", "ProjectDocuments", "FileRules", "Compiler", "DesignReview", "Gateway"]);
  assert.deepEqual(ir.envs[1].modules, ["Layout", "Context", "Documents", "Diagram", "Annotations", "ProjectInspector"]);
  assert.deepEqual(ir.envs[2].modules, ["Agent"]);
});

test("projection reads parsed groups and returns isolated tab metadata", () => {
  const ir = Flow.parseFlow(workspaceSource());
  const parsedBlocks = structuredClone(ir.blocks);
  const parsedTabGroups = structuredClone(ir.tabGroups);
  const parsedHandlerGroups = structuredClone(ir.handlerGroups);
  const emitted = Flow.emitGraph(ir, null, null, new Set());
  assert.deepEqual(emitted.tabGroups, ir.tabGroups);
  assert.deepEqual(ir.blocks, parsedBlocks, "projection leaves normalized blocks unchanged");
  assert.deepEqual(ir.tabGroups, parsedTabGroups, "projection leaves parsed tab groups unchanged");
  assert.deepEqual(ir.handlerGroups, parsedHandlerGroups, "projection leaves parsed handler groups unchanged");
  emitted.tabGroups[0].tabs[0].label = "projection-only mutation";
  assert.deepEqual(ir.tabGroups, parsedTabGroups, "projected tab metadata is isolated from FlowIR");
});

test("retired Export-to-Export cross reports migration and emits no wire", () => {
  const source = `\`\`\`controlled-flow
declare environment ClientEnv
  export ClientOut
  domain Client
    send()
      ClientOut.cross({{Payload}})
        ~> ServerIn.receive({{Payload}})
declare environment ServerEnv
  export ServerIn
    receive()
bind ClientEnv.ClientOut to ServerEnv.ServerIn
stage Main
  in Client.send()
\`\`\``;
  const ir = Flow.parseFlow(source);
  assert.deepEqual(ir.resolveErrors, []);
  const emitted = Flow.emitGraph(ir, new Set(["Main"]), null, new Set());
  assert.ok(emitted.warnings.includes("cross ClientOut 的旧 Export 直连语义已退役；请改用 Bridge port"));
  assert.equal(
    emitted.sequenceModel.rows.some((row) => row.kind === "message" && JSON.stringify(row.message).includes("Payload")),
    false,
    "retired Export transport does not produce a message",
  );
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
  assert.match(text, /Gateway->>Workspace: ·/);
  assert.match(text, /Note over Workspace: interface validateProject/);
  assert.match(text, /Workspace->>Compiler: ·/);
  assert.match(text, /Note over Compiler: interface compileFlow/);
  // Gateway 只适配协议；Workspace 编排完整校验并返回给 Agent。
  assert.match(text, /Switch over Compiler: ValidationResult、iterationId 与 revisionBefore\/revisionAfter/);
  assert.match(text, /ok=false/);
  assert.match(text, /ok=true/);
  assert.match(text, /Workspace-->>Gateway: «ValidationOutcome»/);
  assert.match(text, /Gateway-->>Agent: «ValidationResult» \/ Mcp/);
  assert.doesNotMatch(text, /Switch over Agent:/);
  assert.doesNotMatch(text, /Switch over Human:/);
  assert.doesNotMatch(text, /Switch over Gateway:/);
  const hopAt = text.indexOf("Gateway->>Workspace:");
  const switchAt = text.indexOf("Switch over Compiler:");
  const innerAt = text.indexOf("Workspace-->>Gateway:");
  const outerAt = text.indexOf("Gateway-->>Agent: «ValidationResult»");
  assert.ok(hopAt >= 0 && hopAt < switchAt, "适配层调用须在菱形之前");
  assert.ok(switchAt >= 0 && innerAt > switchAt, "菱形后须先回到 Gateway");
  assert.ok(innerAt >= 0 && outerAt > innerAt, "Gateway 须收到返回值后再回复 Agent");
  // 离开分支不得根据成功标签补造 UI 调用。
  assert.doesNotMatch(text, /Compiler->>Layout: «ProjectSnapshot» \/ App/);
  assert.doesNotMatch(text, /Note over Layout: interface acceptProject/);
  assert.doesNotMatch(text, /DocsPanel|renderStageMap|renderSequence/);
  // stay 由可见消息推导：Agent→Gateway→Workspace→Compiler 的入口连续。
  const agentStay = (result.stayEdges || []).filter((e) => e.actorId === "Agent");
  const mcpStay = (result.stayEdges || []).filter(
    (e) => e.actorId === "Gateway",
  );
  const compilerStay = (result.stayEdges || []).filter(
    (e) => e.actorId === "Compiler",
  );
  assert.deepEqual(
    agentStay[0] && [agentStay[0].fromAnchor, agentStay[0].toAnchor],
    [
      { kind: "interface", id: "note-0" },
      { kind: "message", id: "msg-0" },
    ],
  );
  assert.equal(agentStay.length, 1, "Plan 只保留文档检测这一条固定 MCP 往返");
  assert.ok(mcpStay.length >= 1, "Gateway 须有 stay");
  assert.ok(compilerStay.length >= 1, "Compiler 须有 stay");
  assert.ok(
    (result.awaitSpans || []).some((s) => s.waitDomain === "Agent"),
    "Agent 须有 await bar",
  );
});

test("离开 switch 的投影不依赖产品 Stage 名、Type 名或分支文案", () => {
  const source = workspaceSource()
    .replace("stage Plan parent Update", "stage ReviewDocs parent Update")
    .replace("stage Build parent Update", "stage Publish parent Update")
    .replace(
      "case JSON-RPC error、无结果、iterationId 不匹配、ok=false、设计未闭合、revision 不一致或证明不可用 => Plan",
      "case retry => ReviewDocs",
    )
    .replace(
      "case ValidationResult.iterationId 匹配、ok=true、设计闭合且完整 revision 一致 => Plan",
      "case advance => Publish",
    )
    .replace("switch ValidationResult、iterationId 与 revisionBefore/revisionAfter", "switch ValidationEnvelope.state");
  const ir = Flow.parseFlow(source);
  const result = Flow.emitGraph(ir, new Set(["ReviewDocs"]), null, new Set());
  const decision = result.sequenceModel.rows.find((row) => row.kind === "switch");
  assert.equal(decision.decision.expression, "state");
  assert.deepEqual(
    decision.decision.cases.map(({label, target, immediate}) => ({label, target, immediate})),
    [
      {label: "retry", target: "ReviewDocs", immediate: true},
      {label: "advance", target: "Publish", immediate: false},
    ],
  );
  const awaitSpan = result.awaitSpans.find((span) => span.waitDomain === "Agent");
  const decisionIndex = result.sequenceModel.rows.indexOf(decision);
  const returnIndex = result.sequenceModel.rows.findIndex(
    (row) => row.kind === "message" && row.message.id === awaitSpan?.endMessageId,
  );
  assert.ok(awaitSpan, "the cross request keeps its await span");
  assert.ok(returnIndex > decisionIndex, "the following leaving switch remains inside the await continuation");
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
    { envName: "Backend ENV", domain: "Workspace", interface: "loadProject" },
  );
  assert.equal(output.interfaceExpansion?.interfaceId, "Backend ENV|Workspace|loadProject");
  assert.ok((output.interfaceExpansion?.steps || []).length >= 2);
  assert.ok(
    output.interfaceExpansion.steps.every(
      (step) => step.stepId && ir.callStructure.nodes[step.stepId],
    ),
  );
  assert.ok(
    output.interfaceExpansion.steps.some((step) =>
      /ProjectDocuments\.readProject/.test(step.text || ""),
    ),
  );
});
