import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildStageMapLayout as layoutCompiled,
  buildStageMapEdges as edgesCompiled,
  findMergeArrows,
  PORT_R,
  EXIT_R,
} from "../../../src/Diagram/geometry/stageMapLayout.ts";

const require = createRequire(import.meta.url);
const Flow = require("../../../../Backend ENV/src/Compiler/flow.cjs");
const { loadProjectSource } = require("../../../../Backend ENV/src/ProjectDocuments/loadProjectSource.cjs");
const {buildStageTopology}=require("../../../../Backend ENV/src/Compiler/flow/internal/stageTopology.cjs");
const buildStageMapLayout=(stages,tabs,blocks,order)=>layoutCompiled(stages,tabs,blocks,order,buildStageTopology(stages,tabs,blocks));
const buildStageMapEdges=(stages,tabs,blocks)=>edgesCompiled(stages,tabs,blocks,buildStageTopology(stages,tabs,blocks));
const HERE = path.dirname(fileURLToPath(import.meta.url));

test("StageMap：Plan 暴露入口与推导出口，不依赖 stage 尾代码 out", async () => {
  const ir = Flow.parseFlow(loadProjectSource(path.resolve(HERE, "../../../_docs")));
  const layout = await buildStageMapLayout(ir.stages, ir.tabGroups, ir.blocks);
  const plan = layout.boxes.find(b => b.stage === "Plan");
  assert.ok(plan);
  assert.ok(layout.ports.some(p => p.stage === "Plan" && p.eventLabel === "Plan"));
  assert.ok(layout.exits.some(p => p.stage === "Plan" && p.emitsEvent === "Build"));
  assert.ok(layout.edges.some(e => e.targetStage === "Build"));
});

test("StageMap 线性：ELK Start → 入口端口", async () => {
  const layout = await buildStageMapLayout(
    ["A", "B"],
    [
      { stage: "A", tabs: [{ id: "a1", label: "GoA" }] },
      { stage: "B", tabs: [{ id: "b1", label: "GoB" }] },
    ],
  );
  assert.ok(layout.start);
  assert.ok(layout.ports.some((p) => p.eventLabel === "GoA" || p.eventLabel === ""));
  assert.ok(layout.edges.some((e) => e.fromId === "__stage_map_entry__"));
});

test("StageMap：真实 Start Stage 不得与虚拟 entry 身份碰撞", async () => {
  const ir = Flow.parseFlow(loadProjectSource(path.resolve(HERE, "../../../_docs")));
  const layout = await buildStageMapLayout(["Start", "Update", "End"], ir.tabGroups, ir.blocks);
  const edge = layout.edges.find(item => item.targetStage === "Update" && item.eventLabel === "updateWorkspace" && !item.condition);
  const exit = layout.exits.find(item => item.stage === "Start" && item.emitsEvent === "updateWorkspace");
  assert.ok(edge);assert.ok(exit);
  assert.equal(edge.fromId, exit.id);
  assert.deepEqual(edge.points[0], {x:exit.cx,y:exit.cy});
  assert.notDeepEqual(edge.points[0], layout.start);
});

test("StageMap scope 根保留阶段行为身份，不增加事件输入口", async () => {
  const ir = Flow.parseFlow(loadProjectSource(path.resolve(HERE, "../../../_docs")));
  const layout = await buildStageMapLayout(ir.stages, ir.tabGroups, ir.blocks);
  const ports = layout.ports.filter(port => port.stage === "Update");
  assert.equal(ports.length, 1);
  assert.equal(ports[0].rootKind, "scope");
  assert.equal(ports[0].eventLabel, "updateWorkspace");
  assert.ok(layout.edges.some(edge => edge.targetStage === "Update"));
});

test("Stage containment pages keep original sibling transitions and separate the parent graph", async () => {
  const ir = Flow.parseFlow(loadProjectSource("./_docs"));
  const roots = ir.stages.filter(stage => !ir.stageParents[stage]);
  const children = ir.stages.filter(stage => ir.stageParents[stage] === "Update");
  const rootMap = await buildStageMapLayout(roots, ir.tabGroups, ir.blocks);
  const childMap = await buildStageMapLayout(children, ir.tabGroups, ir.blocks);
  assert.deepEqual(new Set(rootMap.boxes.map(box => box.stage)), new Set(["Start", "Update", "End"]));
  assert.deepEqual(new Set(childMap.boxes.map(box => box.stage)), new Set(["Idle", "Plan", "Build"]));
  assert.ok(rootMap.edges.some(edge => edge.targetStage === "Update"));
  assert.ok(childMap.edges.some(edge => edge.targetStage === "Build"));
  assert.equal(ir.blocks.find(block => block.label === "Idle").pending, true);
  assert.equal(ir.blocks.find(block => block.label === "Idle").inputs.length, 0);
  assert.equal(children[0], "Idle");
});

test("StageMap目标按后端完整契约，跨Domain同名入口不取首个", () => {
 const stages=["Source","Wrong","Right"];
 const blocks=[{label:"Source",inputs:[{domain:"Root",interface:"begin"}],outputs:[{domain:"B",interface:"run"}]},{label:"Wrong",inputs:[{domain:"A",interface:"run"}]},{label:"Right",inputs:[{domain:"B",interface:"run"}]}];
 const topology=buildStageTopology(stages,[],blocks);
 assert.equal(topology.links.find(x=>x.fromStage==='Source').toStage,'Right');
});
test("浏览器缺少服务端StageMap拓扑时拒绝自行重建", async () => {
 await assert.rejects(layoutCompiled(["Root"],[],[]),/服务端缺少StageMap页面拓扑/);
});

test("Control顺序建议不能补造或删除StageMap端口", async () => {
 const stages=["Source","End"];
 const blocks=[{label:"Source",inputs:[{domain:"A",interface:"first"},{domain:"A",interface:"second"}],outputs:[{domain:"B",interface:"finish",condition:"ready",switchExpression:"result"}]},{label:"End",inputs:[{domain:"B",interface:"finish"}]}];
 const order={stage:"Source",inputs:["invented","second"],outputs:[{eventLabel:"invented",condition:"made up"}]};
 const layout=await buildStageMapLayout(stages,[],blocks,order);
 assert.deepEqual(layout.ports.filter(x=>x.stage==='Source').map(x=>x.eventLabel),['second','first']);
 const outputs=layout.exits.filter(x=>x.stage==='Source');
 assert.deepEqual(outputs.map(x=>[x.emitsEvent,x.condition,x.switchExpression]),[['finish','ready','result']]);
});

test("StageMap身份不混淆符号名称，也不因无关Stage插入重编号", async () => {
 const stages=["A-B","A_B"];
 const blocks=[{label:"A-B",inputs:[{domain:"A",interface:"begin"}],outputs:[{domain:"B",interface:"end"}]},{label:"A_B",inputs:[{domain:"B",interface:"end"}]}];
 const first=buildStageTopology(stages,[],blocks);
 const later=buildStageTopology(["Unrelated",...stages],[],[{label:"Unrelated",inputs:[{domain:"U",interface:"idle"}]},...blocks]);
 assert.notEqual(first.ids.nodes['A-B'],first.ids.nodes.A_B);
 assert.equal(first.links.find(x=>x.fromStage==='A-B').edgeId,later.links.find(x=>x.fromStage==='A-B').edgeId);
 const layout=await buildStageMapLayout(stages,[],blocks);
 assert.equal(layout.boxes.length,2);
});

test("同Stage同名接口保留完整契约，新增同名口不改变已有身份", async () => {
 const stages=["Source","Target"];
 const base=[{label:"Source",inputs:[{domain:"Root",interface:"start"}],outputs:[{domain:"A",interface:"run"}]},{label:"Target",inputs:[{domain:"A",interface:"run"}]}];
 const before=buildStageTopology(stages,[],base);
 const changed=structuredClone(base);changed[1].inputs.push({domain:"B",interface:"run"});
 const after=buildStageTopology(stages,[],changed);
 assert.deepEqual(after.stageIns.Target,['A.run','B.run']);
 assert.equal(before.ids.inputs[JSON.stringify(['Target','run'])],after.ids.inputs[JSON.stringify(['Target','A.run'])]);
 assert.notEqual(after.ids.inputs[JSON.stringify(['Target','A.run'])],after.ids.inputs[JSON.stringify(['Target','B.run'])]);
 assert.equal(before.links.find(x=>x.fromStage==='Source').edgeId,after.links.find(x=>x.fromStage==='Source').edgeId);
 const layout=await buildStageMapLayout(stages,[],changed);
 assert.equal(layout.ports.filter(x=>x.stage==='Target').length,2);
 assert.equal(layout.edges.find(x=>x.fromId!==null&&x.targetStage==='Target').eventLabel,'A.run');
});

test("StageMap字典保留特殊对象属性名Stage", () => {
 const topology=buildStageTopology(['__proto__','constructor'],[],[{label:'__proto__',inputs:[{domain:'A',interface:'start'}]},{label:'constructor',inputs:[{domain:'B',interface:'end'}]}]);
 assert.equal(typeof topology.ids.nodes.__proto__,'string');
 assert.equal(typeof topology.ids.nodes.constructor,'string');
 assert.notEqual(topology.ids.nodes.__proto__,topology.ids.nodes.constructor);
});

test("同名多入口导航使用完整Domain契约，不选择首个Tab", async () => {
 const stages=['Target'];const blocks=[{label:'Target',inputs:[{domain:'A',interface:'run'},{domain:'B',interface:'run'}],outputs:[{domain:'A',interface:'run'}]}];
 const tabs=[{stage:'Target',tabs:[{id:'a',label:'run',anchorDomain:'A'},{id:'b',label:'run',anchorDomain:'B'}]}];
 const layout=await buildStageMapLayout(stages,tabs,blocks);
 assert.equal(layout.ports.find(x=>x.eventLabel==='B.run').tabId,'b');
 assert.deepEqual(layout.ports.find(x=>x.eventLabel==='B.run').navigation,{domain:'B',interface:'run',tabId:'b'});
 const ambiguous=buildStageTopology(stages,[{stage:'Target',tabs:[...tabs[0].tabs,{id:'b2',label:'run',anchorDomain:'B'}]}],blocks);
 const id=ambiguous.ids.inputs[JSON.stringify(['Target','B.run'])];
 assert.equal(ambiguous.navigation[id].tabId,undefined);
 assert.equal(ambiguous.navigation[id].domain,'B');
});

test("旧平面项目真实入口不与空占位并存", async () => {
 const ir=Flow.parseFlow(loadProjectSource(path.resolve(HERE,"../../../../../T004/docs")));
 const topology=buildStageTopology(ir.stages,ir.tabGroups,ir.blocks);
 const layout=await layoutCompiled(ir.stages,ir.tabGroups,ir.blocks,undefined,topology);
 for(const port of layout.ports) assert.ok(port.id, `入口缺少身份 ${port.stage}:${port.eventLabel}`);
});
