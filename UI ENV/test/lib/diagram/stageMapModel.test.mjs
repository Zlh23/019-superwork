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
const buildStageMapLayout=(stages,tabs,blocks,order,identityOrder)=>layoutCompiled(stages,tabs,blocks,order,buildStageTopology(stages,tabs,blocks),identityOrder);
const buildStageMapEdges=(stages,tabs,blocks)=>edgesCompiled(stages,tabs,blocks,buildStageTopology(stages,tabs,blocks));
const HERE = path.dirname(fileURLToPath(import.meta.url));

test("StageMap：Plan 暴露入口与推导出口，不依赖 stage 尾代码 out", async () => {
  const ir = Flow.parseFlow(loadProjectSource(path.resolve(HERE, "../../../../_docs")));
  const layout = await buildStageMapLayout(ir.stages, ir.tabGroups, ir.blocks);
  const plan = layout.boxes.find(b => b.stage === "Plan");
  assert.ok(plan);
  assert.ok(layout.ports.some(p => p.stage === "Plan" && p.eventLabel === "Plan"));
  assert.equal(layout.exits.some(p => p.stage === "Plan" && p.emitsEvent === "Build"), false);
  assert.equal(layout.edges.some(e => e.targetStage === "Build"), false);
});

test("StageMap 不从 Stage 顺序推造入口与线性转移", async () => {
  const layout = await buildStageMapLayout(
    ["A", "B"],
    [
      { stage: "A", tabs: [{ id: "a1", label: "GoA" }] },
      { stage: "B", tabs: [{ id: "b1", label: "GoB" }] },
    ],
  );
  assert.equal(layout.start, null);
  assert.deepEqual(layout.ports, []);
  assert.deepEqual(layout.edges, []);
});

test("StageMap：真实 Start Stage 不得与虚拟 entry 身份碰撞", async () => {
  const ir = Flow.parseFlow(loadProjectSource(path.resolve(HERE, "../../../../_docs")));
  const layout = await buildStageMapLayout(["Start", "Update", "End"], ir.tabGroups, ir.blocks);
  const edge = layout.edges.find(item => item.targetStage === "Update" && item.eventLabel === "updateWorkspace" && !item.condition);
  const exit = layout.exits.find(item => item.stage === "Start" && item.emitsEvent === "updateWorkspace");
  assert.ok(edge);assert.ok(exit);
  assert.equal(edge.fromId, exit.id);
  assert.deepEqual(edge.points[0], {x:exit.cx,y:exit.cy});
  assert.notDeepEqual(edge.points[0], layout.start);
});

test("StageMap scope 根保留阶段行为身份，不增加事件输入口", async () => {
  const ir = Flow.parseFlow(loadProjectSource(path.resolve(HERE, "../../../../_docs")));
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
  assert.deepEqual(new Set(childMap.boxes.map(box => box.stage)), new Set(["Plan", "Build"]));
  assert.ok(rootMap.edges.some(edge => edge.targetStage === "Update"));
  assert.equal(childMap.edges.some(edge => edge.targetStage === "Build"), false);
  assert.equal(children[0], "Plan");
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

test("ControlPortOrder重排输入端口后边端点与正交路径一致", async () => {
  const stages=["Source","End"];
  const blocks=[{label:"Source",inputs:[{domain:"A",interface:"first"},{domain:"A",interface:"second"}],outputs:[{domain:"B",interface:"finish"}]},{label:"End",inputs:[{domain:"B",interface:"finish"}]}];
  const order={stage:"Source",inputs:["second","first"],outputs:[]};
  const layout=await buildStageMapLayout(stages,[],blocks,order);
  const sourcePorts=layout.ports.filter(p=>p.stage==="Source");
  assert.equal(sourcePorts.length,2);
  assert.equal(sourcePorts[0].eventLabel,"second");
  assert.equal(sourcePorts[1].eventLabel,"first");
  assert.ok(sourcePorts[0].cy < sourcePorts[1].cy);
  const edges=layout.edges.filter(e=>sourcePorts.some(p=>p.id===e.toPortId));
  assert.equal(edges.length,2);
  for(const edge of edges){
   const toPort=layout.ports.find(p=>p.id===edge.toPortId);
   assert.ok(toPort);
   const src=layout.exits.find(x=>x.id===edge.fromId);
   if(src){
     assert.equal(edge.points[0].x,src.cx);
     assert.equal(edge.points[0].y,src.cy);
   } else {
     assert.ok(layout.start);
     assert.equal(edge.points[0].x,layout.start.cx+22);
     assert.equal(edge.points[0].y,layout.start.cy);
   }
   assert.equal(edge.points[edge.points.length-1].x,toPort.cx);
   assert.equal(edge.points[edge.points.length-1].y,toPort.cy);
   for(let i=0;i<edge.points.length-1;i++){
     const dx=Math.abs(edge.points[i].x-edge.points[i+1].x);
     const dy=Math.abs(edge.points[i].y-edge.points[i+1].y);
     assert.ok(dx===0||dy===0);
   }
  }
});

test("ControlPortOrder重排输出端口后边端点与正交路径一致", async () => {
  const stages=["Source","End"];
  const blocks=[{label:"Source",inputs:[{domain:"A",interface:"start"}],outputs:[{domain:"B",interface:"first"},{domain:"B",interface:"second"}]},{label:"End",inputs:[{domain:"B",interface:"first"},{domain:"B",interface:"second"}]}];
  const order={stage:"Source",inputs:[],outputs:[{eventLabel:"second",condition:""},{eventLabel:"first",condition:""}]};
  const layout=await buildStageMapLayout(stages,[],blocks,order);
  const sourceExits=layout.exits.filter(x=>x.stage==="Source");
  assert.equal(sourceExits.length,2);
  assert.equal(sourceExits[0].emitsEvent,"second");
  assert.equal(sourceExits[1].emitsEvent,"first");
  assert.ok(sourceExits[0].cy < sourceExits[1].cy);
  const edges=layout.edges.filter(e=>layout.exits.some(x=>x.id===e.fromId));
  assert.equal(edges.length,2);
  edges.forEach(edge=>{
   const fromExit=layout.exits.find(x=>x.id===edge.fromId);
   assert.ok(fromExit);
   assert.equal(edge.points[0].x,fromExit.cx);
   assert.equal(edge.points[0].y,fromExit.cy);
   const toPort=layout.ports.find(p=>p.id===edge.toPortId);
   assert.ok(toPort);
   assert.equal(edge.points[edge.points.length-1].x,toPort.cx);
   assert.equal(edge.points[edge.points.length-1].y,toPort.cy);
   for(let i=0;i<edge.points.length-1;i++){
     const dx=Math.abs(edge.points[i].x-edge.points[i+1].x);
     const dy=Math.abs(edge.points[i].y-edge.points[i+1].y);
     assert.ok(dx===0||dy===0);
   }
  });
});

test("同短名端口跨Domain使用精确canonical事件身份", async () => {
  const stages=["Source","Target"];
  const blocks=[{label:"Source",inputs:[{domain:"A",interface:"start"}],outputs:[{domain:"B",interface:"run"}]},{label:"Target",inputs:[{domain:"A",interface:"run"},{domain:"B",interface:"run"}]}];
  const order={stage:"Target",inputs:["B.run","A.run"],outputs:[]};
  const layout=await buildStageMapLayout(stages,[],blocks,order);
  const targetPorts=layout.ports.filter(p=>p.stage==="Target");
  assert.equal(targetPorts.length,2);
  assert.equal(targetPorts[0].eventLabel,"B.run");
  assert.equal(targetPorts[1].eventLabel,"A.run");
  const edge=layout.edges.find(e=>e.toPortId===targetPorts[0].id);
  assert.ok(edge);
  assert.equal(edge.eventLabel,"B.run");
  const fromExit=layout.exits.find(x=>x.id===edge.fromId);
  assert.ok(fromExit);
  assert.equal(edge.points[0].x,fromExit.cx);
  assert.equal(edge.points[0].y,fromExit.cy);
  assert.equal(edge.points[edge.points.length-1].x,targetPorts[0].cx);
  assert.equal(edge.points[edge.points.length-1].y,targetPorts[0].cy);
  for(let i=0;i<edge.points.length-1;i++){
   const dx=Math.abs(edge.points[i].x-edge.points[i+1].x);
   const dy=Math.abs(edge.points[i].y-edge.points[i+1].y);
   assert.ok(dx===0||dy===0);
  }
});

test("编译边身份确定性不受布局重排影响", async () => {
  const stages=["Source","End"];
  const blocks=[{label:"Source",inputs:[{domain:"A",interface:"start"}],outputs:[{domain:"B",interface:"finish"}]},{label:"End",inputs:[{domain:"B",interface:"finish"}]}];
  const baseTopology=buildStageTopology(stages,[],blocks);
  const first=await buildStageMapLayout(stages,[],blocks);
  const order={stage:"Source",inputs:["start"],outputs:[{eventLabel:"finish",condition:""}]};
  const second=await buildStageMapLayout(stages,[],blocks,order);
  assert.equal(first.edges[0].fromId,second.edges[0].fromId);
  assert.equal(first.edges[0].toPortId,second.edges[0].toPortId);
  assert.equal(first.edges[0].eventLabel,second.edges[0].eventLabel);
  assert.equal(first.edges[0].targetStage,second.edges[0].targetStage);
});

test("页面作用域拓扑不包含跨页边", async () => {
  const stages=["Parent","Child"];
  const blocks=[{label:"Parent",inputs:[{domain:"A",interface:"start"}],outputs:[{domain:"B",interface:"go"}]},{label:"Child",inputs:[{domain:"B",interface:"go"}],outputs:[{domain:"C",interface:"finish"}]}];
  const fullTopology=buildStageTopology(stages,[],blocks);
  const childOnlyTopology=buildStageTopology(["Child"],[],[{label:"Child",inputs:[{domain:"B",interface:"go"}]}]);
  assert.ok(fullTopology.links.some(x=>x.fromStage==="Parent"));
  assert.ok(fullTopology.links.some(x=>x.toStage==="Child"));
  assert.equal(childOnlyTopology.links.filter(x=>x.fromStage==="Parent").length,0);
  assert.equal(childOnlyTopology.links.filter(x=>x.toStage==="Parent").length,0);
});

// U-11 semantic identity port order tests
// Build fully consistent mock topology with canonical labels throughout
let mockIdCounter = 0;
function makeMockId(prefix) { return `${prefix}-${++mockIdCounter}`; }

function buildConsistentMockTopology(stages, canonicalInputsByStage, canonicalOutputsByStage, links) {
  const topology = {
    navigation: {},
    ids: { nodes: {}, inputs: {}, outputs: {} },
    stages: stages.slice(),
    stageIns: {},
    exitsByStage: {},
    stageOuts: {},
    links: links.slice(),
    inputKinds: {},
    stageInContracts: {},
  };
  for (const stage of stages) {
    topology.ids.nodes[stage] = makeMockId("node");
  }
  for (const stage of Object.keys(canonicalInputsByStage)) {
    topology.stageIns[stage] = canonicalInputsByStage[stage].slice();
    topology.stageInContracts[stage] = canonicalInputsByStage[stage].map(label => ({
      eventLabel: label,
      domain: label.split('.')[0],
      interface: label.split('.')[1]
    }));
    for (const label of canonicalInputsByStage[stage]) {
      topology.ids.inputs[JSON.stringify([stage, label])] = makeMockId("input");
    }
  }
  for (const stage of Object.keys(canonicalOutputsByStage)) {
    topology.stageOuts[stage] = canonicalOutputsByStage[stage].slice();
    topology.exitsByStage[stage] = canonicalOutputsByStage[stage].map(o => o.eventLabel);
    for (const out of canonicalOutputsByStage[stage]) {
      topology.ids.outputs[JSON.stringify([stage, out.eventLabel, out.condition])] = makeMockId("output");
    }
  }
  return topology;
}

test("identity input order reorders ports by domain/interface", async () => {
  const canonicalInputs = { Source: ["A.first", "B.second"] };
  const canonicalOutputs = { Source: [] };
  const topology = buildConsistentMockTopology(["Source"], canonicalInputs, canonicalOutputs, []);
  const order = { stage: "Source", inputs: [{ domain: "B", interface: "second" }, { domain: "A", interface: "first" }], outputs: [] };
  const layout = await layoutCompiled(["Source"], [], [], null, topology, order);
  const ports = layout.ports.filter(p => p.stage === "Source");
  assert.equal(ports.length, 2);
  assert.equal(ports[0].eventLabel, "B.second");
  assert.equal(ports[1].eventLabel, "A.first");
});

test("identity input order preserves declaration order for unmatched", async () => {
  const canonicalInputs = { Source: ["A.first", "B.second"] };
  const canonicalOutputs = { Source: [] };
  const topology = buildConsistentMockTopology(["Source"], canonicalInputs, canonicalOutputs, []);
  const order = { stage: "Source", inputs: [{ domain: "C", interface: "missing" }], outputs: [] };
  const layout = await layoutCompiled(["Source"], [], [], null, topology, order);
  const ports = layout.ports.filter(p => p.stage === "Source");
  assert.equal(ports.length, 2);
  assert.equal(ports[0].eventLabel, "A.first");
  assert.equal(ports[1].eventLabel, "B.second");
});

test("identity input order maps via stageInContracts canonical labels", async () => {
  const canonicalInputs = { Source: ["A.run", "B.run"] };
  const canonicalOutputs = { Source: [] };
  const topology = buildConsistentMockTopology(["Source"], canonicalInputs, canonicalOutputs, []);
  const order = { stage: "Source", inputs: [{ domain: "B", interface: "run" }, { domain: "A", interface: "run" }], outputs: [] };
  const layout = await layoutCompiled(["Source"], [], [], null, topology, order);
  const ports = layout.ports.filter(p => p.stage === "Source");
  assert.equal(ports.length, 2);
  assert.equal(ports[0].eventLabel, "B.run");
  assert.equal(ports[1].eventLabel, "A.run");
});

test("identity output order reorders by domain/interface/condition", async () => {
  const canonicalInputs = { Source: [] };
  const canonicalOutputs = { Source: [
    { eventLabel: "B.first", condition: "", switchExpression: "", domain: "B", interface: "first" },
    { eventLabel: "C.second", condition: "", switchExpression: "", domain: "C", interface: "second" }
  ]};
  const topology = buildConsistentMockTopology(["Source"], canonicalInputs, canonicalOutputs, []);
  const order = { stage: "Source", inputs: [], outputs: [{ domain: "C", interface: "second", condition: "" }, { domain: "B", interface: "first", condition: "" }] };
  const layout = await layoutCompiled(["Source"], [], [], null, topology, order);
  const exits = layout.exits.filter(x => x.stage === "Source");
  assert.equal(exits.length, 2);
  assert.equal(exits[0].emitsEvent, "C.second");
  assert.equal(exits[1].emitsEvent, "B.first");
});

test("identity order preserves edge identity and topology", async () => {
  const canonicalInputs = { Source: ["A.start"], Target: ["B.go"] };
  const canonicalOutputs = { Source: [{ eventLabel: "B.go", condition: "", switchExpression: "", domain: "B", interface: "go" }] };
  const links = [{ fromStage: "Source", toStage: "Target", eventLabel: "B.go", condition: "", switchExpression: "", edgeId: "link-1" }];
  const topology = buildConsistentMockTopology(["Source", "Target"], canonicalInputs, canonicalOutputs, links);
  // Layout without identity order
  const layoutBaseline = await layoutCompiled(["Source", "Target"], [], [], null, topology, null);
  // Layout with identity order
  const order = { stage: "Source", inputs: [], outputs: [{ domain: "B", interface: "go", condition: "" }] };
  const layoutOrdered = await layoutCompiled(["Source", "Target"], [], [], null, topology, order);
  // Find the Source→Target edge in both layouts
  const edgeBaseline = layoutBaseline.edges.find(e => e.targetStage === "Target" && e.eventLabel === "B.go");
  const edgeOrdered = layoutOrdered.edges.find(e => e.targetStage === "Target" && e.eventLabel === "B.go");
  assert.ok(edgeBaseline);
  assert.ok(edgeOrdered);
  // Edge identity preserved across layouts
  assert.equal(edgeBaseline.fromId, edgeOrdered.fromId);
  assert.equal(edgeBaseline.toPortId, edgeOrdered.toPortId);
  assert.equal(edgeBaseline.eventLabel, edgeOrdered.eventLabel);
  assert.equal(edgeBaseline.targetStage, edgeOrdered.targetStage);
  // Edge endpoint coordinates match the final port coordinates
  const fromExit = layoutOrdered.exits.find(x => x.id === edgeOrdered.fromId);
  const toPort = layoutOrdered.ports.find(p => p.id === edgeOrdered.toPortId);
  assert.ok(fromExit);
  assert.ok(toPort);
  assert.equal(edgeOrdered.points[0].x, fromExit.cx);
  assert.equal(edgeOrdered.points[0].y, fromExit.cy);
  assert.equal(edgeOrdered.points[edgeOrdered.points.length - 1].x, toPort.cx);
  assert.equal(edgeOrdered.points[edgeOrdered.points.length - 1].y, toPort.cy);
});

test("identity output condition must match exactly, not with whitespace", async () => {
  const canonicalInputs = { Source: [] };
  const canonicalOutputs = { Source: [
    { eventLabel: "A.ready", condition: "ready", switchExpression: "", domain: "A", interface: "go" },
    { eventLabel: "A.pending", condition: "pending", switchExpression: "", domain: "A", interface: "go" }
  ]};
  const topology = buildConsistentMockTopology(["Source"], canonicalInputs, canonicalOutputs, []);
  // Whitespace in condition should NOT match (exact match required)
  const orderWhitespace = { stage: "Source", inputs: [], outputs: [{ domain: "A", interface: "go", condition: " ready " }] };
  const layoutWhitespace = await layoutCompiled(["Source"], [], [], null, topology, orderWhitespace);
  const exitsWhitespace = layoutWhitespace.exits.filter(x => x.stage === "Source");
  assert.equal(exitsWhitespace.length, 2);
  // Not reordered because whitespace condition didn't match exactly
  assert.equal(exitsWhitespace[0].emitsEvent, "A.ready");
  assert.equal(exitsWhitespace[1].emitsEvent, "A.pending");
  // Exact match should reorder
  const orderExact = { stage: "Source", inputs: [], outputs: [{ domain: "A", interface: "go", condition: "pending" }, { domain: "A", interface: "go", condition: "ready" }] };
  const layoutExact = await layoutCompiled(["Source"], [], [], null, topology, orderExact);
  const exitsExact = layoutExact.exits.filter(x => x.stage === "Source");
  assert.equal(exitsExact.length, 2);
  assert.equal(exitsExact[0].emitsEvent, "A.pending");
  assert.equal(exitsExact[1].emitsEvent, "A.ready");
});

test("identity input with duplicate domain/interface is ambiguous and not reordered", async () => {
  // Defensive fixture: two distinct canonical labels with same (domain, interface)
  const canonicalInputs = { Source: ["A.shared-one", "A.shared-two"] };
  const topology = buildConsistentMockTopology(["Source"], canonicalInputs, { Source: [] }, []);
  // Make both map to same (domain, interface) → ambiguous
  topology.stageInContracts.Source = [
    { eventLabel: "A.shared-one", domain: "A", interface: "shared" },
    { eventLabel: "A.shared-two", domain: "A", interface: "shared" }
  ];
  const order = { stage: "Source", inputs: [{ domain: "A", interface: "shared" }], outputs: [] };
  const layout = await layoutCompiled(["Source"], [], [], null, topology, order);
  const ports = layout.ports.filter(p => p.stage === "Source");
  assert.equal(ports.length, 2);
  assert.equal(ports[0].eventLabel, "A.shared-one");
  assert.equal(ports[1].eventLabel, "A.shared-two");
});

test("identity output with duplicate semantic identity is ambiguous and not reordered", async () => {
  // Defensive fixture: two distinct outputs with same (domain, interface, condition)
  const canonicalOutputs = { Source: [
    { eventLabel: "A.first-out", condition: "", switchExpression: "", domain: "A", interface: "shared" },
    { eventLabel: "A.second-out", condition: "", switchExpression: "", domain: "A", interface: "shared" }
  ]};
  const topology = buildConsistentMockTopology(["Source"], { Source: [] }, canonicalOutputs, []);
  const order = { stage: "Source", inputs: [], outputs: [{ domain: "A", interface: "shared", condition: "" }] };
  const layout = await layoutCompiled(["Source"], [], [], null, topology, order);
  const exits = layout.exits.filter(x => x.stage === "Source");
  assert.equal(exits.length, 2);
  assert.equal(exits[0].emitsEvent, "A.first-out");
  assert.equal(exits[1].emitsEvent, "A.second-out");
});
