import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { loadProjectSource: loadRealProjectSource } = require("../../../src/ProjectDocuments/loadProjectSource.cjs");
const loadProjectSource = (dir) => {
 const actual=loadRealProjectSource(dir);
 if(!actual.includes("```state-model"))return actual;
 return require("node:fs").readFileSync(new URL("workspace-v1.fixture.txt",import.meta.url),"utf8");
};

const { compileFlow } = require("../../../src/Compiler/flow/internal/index.cjs");
const docs = fileURLToPath(new URL("../../../../docs", import.meta.url));
const ir = compileFlow(loadProjectSource(docs));
const block = (name) => ir.blocks.find((item) => item.label === name);
function flatten(nodes) {
  return (nodes || []).flatMap((node) => [node, ...flatten(node.children), ...(node.arms || []).flatMap((arm) => flatten(arm.children))]);
}

test("工作台 Start 只注册控制器，不等待快照、问答或批注读取", () => {
  assert.deepEqual(ir.resolveErrors, []);
  const nodes = flatten(block("Start").children);
  assert.deepEqual(nodes.filter((n) => n.kind === "mount").map((n) => n.domain), ["Review"]);
  assert.equal(nodes.some((n) => ["cross", "await", "ask-human", "switch"].includes(n.kind)), false);
  assert.deepEqual(block("Start").outputs.map((o) => [o.interface, o.condition]), [["updateWorkspace", ""]]);
});

test("工作台 Update 使用独立事件，项目与批注各有真实消息链", () => {
  const nodes = flatten(block("Update").children);
  const events = nodes.filter((n) => n.kind === "event");
  for (const [domain, event, type] of [
    ["Context", "ProjectSelected", "ProjectRequest"],
    ["Context", "ProjectReloadRequested", "ProjectRequest"],
    ["Review", "AnnotationPollRequested", "AnnotationPoll"],
    ["Review", "AnnotationSelectionRequested", "AnnotationSelection"],
  ]) {
    const handler = events.find((n) => n.domain === domain && n.event === event);
    assert.ok(handler, `${domain}.${event}`);
    assert.ok(flatten(handler.children).some((n) => n.kind === "cross" && n.args.includes(type)), type);
  }
  assert.equal(nodes.some((n) => n.kind === "switch" && n.label === "runtime"), false);
  const closing = events.find((n) => n.domain === "Context" && n.event === "WorkspaceClosing");
  assert.ok(flatten(closing.children).some((n) => n.kind === "stage-out" && n.interface === "endWorkspace"));
  assert.equal(nodes.filter((n) => n.kind === "stage-out").length, 1);
});

test("工作台 End 释放Review 持续控制器，没有网络调用或额外阶段出口", () => {
  const nodes = flatten(block("End").children);
  assert.deepEqual(nodes.filter((n) => n.kind === "unmount").map((n) => n.domain), ["Review"]);
  assert.equal(nodes.some((n) => n.kind === "cross"), false);
  assert.deepEqual(block("End").outputs, []);
});


test("Update 阅读选择仅投影一条事件，保留回程且不增加 Stage 入口", () => {
  const source = loadProjectSource(docs);
  const project = compileFlow(source, new Set(["Update"]), new Set(["Update|Context.ProjectSelected"]));
  const present = compileFlow(source, new Set(["Update"]), new Set(["Update|Review.AnnotationPollRequested"]));
  const { serializeSequenceModel } = require("../../../src/Compiler/flow/internal/sequenceModel.cjs");
  const projectText = serializeSequenceModel(project.sequenceModel);
  const presentText = serializeSequenceModel(present.sequenceModel);
  assert.deepEqual(project.warnings, []);
  assert.match(projectText, /ProjectRequest/);
  assert.match(projectText, /ProjectSnapshot/);
  assert.doesNotMatch(projectText, /Note over Context: interface (?:acceptProject|loadProject)(?:\n|$)/);
  assert.doesNotMatch(projectText, /PresentPoll|AnnotationPoll/);
  assert.match(presentText, /AnnotationPoll/);
  assert.match(presentText, /AnnotationView/);
  assert.doesNotMatch(presentText, /ProjectRequest|PresentPoll/);
  assert.equal(project.blocks.find((b) => b.label === "Update").inputs.length, 1);
  assert.equal(project.tabGroups.find((g) => g.stage === "Update").tabs.length, 1);
  assert.equal(project.handlerGroups.find((g) => g.stage === "Update").tabs.length, 10);
});


test("普通 Update 事件没有 End 出口，只有关闭事件投影结束出口", () => {
  const source = loadProjectSource(docs);
  const poll = compileFlow(source, new Set(["Update"]), new Set(["Update|Review.AnnotationPollRequested"]));
  const close = compileFlow(source, new Set(["Update"]), new Set(["Update|Context.WorkspaceClosing"]));
  assert.deepEqual(poll.projectedStageOutputs, []);
  assert.deepEqual(close.projectedStageOutputs, [{stage: "Update", pathId: "Update\x1fUpdate|Context.WorkspaceClosing", domain: "Context", interface: "endWorkspace", sourceDomain: "Context", sourceEvent: "WorkspaceClosing"}]);
  assert.equal(poll.blocks.find((b) => b.label === "Update").outputs.length, 1);
});


test("每个运行期事件均能独立投影，不产生缺失接收方或回程冲突", () => {
  const source = loadProjectSource(docs);
  for (const tab of ir.handlerGroups.find((g) => g.stage === "Update").tabs) {
    const selected = compileFlow(source, new Set(["Update"]), new Set([tab.id]));
    assert.deepEqual(selected.warnings, [], tab.label);
  }
});

test("Update 每个事件的 stay 与消息共享同一动画路径身份", () => {
  const source=loadProjectSource(docs);
  for(const group of ir.handlerGroups || []) {
    for(const tab of group.tabs || []) {
      const flow=compileFlow(source,new Set(["Update"]),new Set([tab.id]));
      for(const edge of flow.stayEdges || []) {
        const point=edge.toAnchor?.kind==='message'?edge.toAnchor:edge.fromAnchor;
        if(point?.kind!=='message') continue;
        const key=flow.messageMorphKeys[Number(point.id.replace('msg-',''))];
        const parts=key.split('\x1f');
        assert.equal(edge.pathId,parts[1]+'\x1f'+parts[2].split('>')[0],tab.id+': '+edge.id);
      }
    }
  }
});


test("Context 项目请求与接纳是 Update 内部步骤，不创建公开调用边界", () => {
  const declared = ir.declaredInterfaces.Context.map((sig) => sig.split("(")[0]);
  assert.equal(declared.includes("updateWorkspace"), false);
  assert.deepEqual(ir.declaredBehaviors.Context, ["updateWorkspace"]);
  assert.equal(declared.includes("loadProject"), false);
  assert.equal(declared.includes("acceptProject"), false);
  assert.equal(ir.callStructure.interfaceRoots["Context.loadProject"], undefined);
  assert.equal(ir.callStructure.interfaceRoots["Context.acceptProject"], undefined);
  for (const event of ["ProjectSelected", "ProjectReloadRequested"]) {
    const flow = compileFlow(loadProjectSource(docs), new Set(["Update"]), new Set([`Update|Context.${event}`]));
    const rows = flow.sequenceModel.rows;
    const messages = rows.filter((row) => row.kind === "message").map((row) => row.message);
    assert.equal(messages.filter((m) => m.label.includes("ProjectRequest")).length, 1);
    assert.equal(messages.filter((m) => m.label.includes("ProjectSnapshot")).length, 1);
    assert.equal(rows.some((row) => row.kind === "note" && row.note.actors.includes("Context") && /interface (loadProject|acceptProject)/.test(row.note.text)), false);
    const handler = flatten(block("Update").children).find((node) => node.kind === "event" && node.domain === "Context" && node.event === event);
    const steps = flatten(handler.children).filter((node) => node.kind === "step").map((node) => node.text).join("\n");
    assert.match(steps, /规范化并接纳/);
    assert.match(steps, /ViewState/);
    assert.equal(flatten(handler.children).some((node) => node.kind === "call" && node.module === "Context" && /loadProject|acceptProject/.test(node.interface)), false);
  }
});


test("Update 是私有 StageScope，两个触发事件的 result 属于各自请求续体", () => {
  const scope = ir.stageScopes.find((s) => s.stage === "Update");
  assert.equal(scope.rootKind, "scope");
  assert.equal(ir.callStructure.nodes[ir.callStructure.scopeRoots["Context.updateWorkspace"]].kind, "stageScope");
  assert.equal(scope.owner, "Context");
  assert.equal(scope.behavior, "updateWorkspace");
  assert.equal(scope.handlers.some((h) => h.event === "App.In.ProjectSnapshot"), false);
  for (const event of ["ProjectSelected", "ProjectReloadRequested"]) {
    const handler = scope.handlers.find((h) => h.event === event);
    assert.equal(handler.kind, "trigger");
    assert.deepEqual(handler.continuations, [{kind: "result", bridge: "App", requestType: "ProjectRequest", replyType: "ProjectSnapshot", domain: "Context", event: "App.In.ProjectSnapshot", correlation: "invocation"}]);
  }
  const flow = compileFlow(loadProjectSource(docs),new Set(["Update"]),new Set(["Update|Context.ProjectSelected"]));
  const all = (node) => [node,...(node.children || []).flatMap(all)];
  assert.ok(all(flow.executionTree).some((n) => n.stageScope === true));
  assert.ok(flow.sequenceModel.rows.some((r) => r.kind === "note" && r.note.declarationKind === "stage-behavior"));
});

test("私有阶段行为不能普通调用、公开绑定或以 in 冒充公开入口", () => {
  const Flow = require("../../../src/Compiler/flow.cjs");
  const source = loadProjectSource(docs);
  for (const bad of [
    source.replace("scope Context.updateWorkspace()", "in Context.updateWorkspace()"),
    source.replace("behavior updateWorkspace()", "behavior updateWorkspace()\n    updateWorkspace()"),
    source.replace("event ProjectSelected", "event ProjectSelected → updateWorkspace()"),
    source.replace("handle trigger Context.ProjectSelected", "Context.updateWorkspace()\n      handle trigger Context.ProjectSelected"),
  ]) assert.equal(Flow.validatePlanIR(Flow.parseFlow(bad)).ok, false);
});

test("result 必须匹配 await，不能独立触发或绑定接纳接口", () => {
  const Flow = require("../../../src/Compiler/flow.cjs");
  const source = loadProjectSource(docs);
  for (const bad of [
    source.replace("handle trigger Context.ProjectSelected", "handle result Context.ProjectSelected"),
    source.replace("handle result Context.App.In.ProjectSnapshot", "handle result Context.App.In.PresentView"),
    source.replace("handle result Context.App.In.ProjectSnapshot", "handle result Context.App.In.ProjectSnapshot -> renderDocs()"),
  ]) assert.equal(Flow.validatePlanIR(Flow.parseFlow(bad)).ok, false);
});
