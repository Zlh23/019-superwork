import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  expandInterfaceInScene as drawExpandedInterface,
  findExpandedInterfaceNote,
} from "../../../../../src/Diagram/geometry/layout/expandInterfaceInScene.ts";

import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { projectNoteSteps, projectNoteSegments } = require("../../../../../../Backend ENV/src/Compiler/flow/internal/projectNoteSegments.cjs");
function expandInterfaceInScene(scene,target,content) {
  scene.messages.forEach((message,index) => {message.callSiteId = content.messageCallSites?.[index] || null;});
  const steps=projectNoteSteps(content.steps);
  const stepMessageIds=Object.fromEntries(steps.map(step=>[step.stepId,scene.messages.filter(message=>message.callSiteId===step.stepId).map(message=>message.id)]));
  const membership={messageIds:scene.messages.filter(message=>steps.some(step=>step.stepId===message.callSiteId)).map(message=>message.id),stepMessageIds};
  return drawExpandedInterface(scene,target,{...content,steps,segmentation:projectNoteSegments(steps),membership});
}
const geometryOf = (scene) => JSON.stringify({
  width: scene.width,
  height: scene.height,
  actors: scene.actors.map((actor) => ({ centerX: actor.centerX, header: actor.header, footer: actor.footer, lineY1: actor.lineY1, lineY2: actor.lineY2 })),
  messages: scene.messages.map((message) => ({ x1: message.x1, x2: message.x2, y: message.y })),
  notes: scene.notes.map((note) => ({ id: note.id, box: note.box })),
  environments: scene.environments.map((env) => env.box),
});

describe("expandInterfaceInScene fuse", () => {
  it("keeps cross-Domain fanout in the expanded interface", () => {
    const scene = {
      width: 500,
      height: 500,
      environments: [],
      actors: [{
        id: "Agent", name: "Agent", envId: "Agent ENV", kind: "module",
        centerX: 200, header: { x: 180, y: 0, width: 40, height: 20 },
        footer: null, lineY1: 20, lineY2: 460, color: "#fff",
      }],
      messages: [
        { id: "msg-0", fromId: "Agent", toId: "Peer", label: "call", y: 180, x1: 200, x2: 350, kind: "call", dashed: false },
        { id: "msg-1", fromId: "Peer", toId: "Agent", label: "return", y: 320, x1: 350, x2: 200, kind: "return", dashed: true },
      ],
      notes: [
        { id: "iface-a", text: "interface run", interfaceTarget:{envName:"Agent ENV",domain:"Agent",interface:"run"}, actorId: "Agent", box: { x: 170, y: 80, width: 60, height: 24 }, role: "interface", interfaceLabel:"run" },
        { id: "local-step", text: "prepare", actorId: "Agent", box: { x: 160, y: 120, width: 80, height: 18 }, role: "interface-step", interfaceStepId: "m|step-0" },
        { id: "iface-b", text: "interface independent", interfaceTarget:{envName:"Agent ENV",domain:"Agent",interface:"independent"}, actorId: "Agent", box: { x: 150, y: 220, width: 100, height: 24 }, role: "interface" },
        { id: "local-step-2", text: "finish", actorId: "Agent", box: { x: 160, y: 370, width: 80, height: 18 }, role: "interface-step", interfaceStepId: "m|step-2" },
      ],
      stages: [], substages: [], tabGroups: [], frames: [], activations: [], source: "",
    };
    scene.messages.push({id:"unrelated",fromId:"Agent",toId:"Peer",label:"independent",y:550,x1:200,x2:350,kind:"call",dashed:false});
    const before = geometryOf(scene);
    const note = expandInterfaceInScene(
      scene,
      { envName: "Agent ENV", domain: "Agent", interface: "run" },
      {
        steps: [
          { kind: "pseudo", text: "prepare", stepId: "m|step-0", index: 0 },
          { kind: "call", text: "remote", stepId: "m|step-1", index: 1 },
          { kind: "pseudo", text: "finish", stepId: "m|step-2", index: 2 },
        ],
        messageCallSites: ["m|step-1", "m|step-1"],
      },
    );
    assert.ok(note?.expand);
    assert.equal(note.expand.segments.length, 1);
    assert.ok(note.expand.segments[0].y + note.expand.segments[0].height >= 320);
    assert.ok(note.expand.segments[0].y + note.expand.segments[0].height < 550, "独立消息不得因其位于接口之后被吞入展开外框");
    assert.equal(scene.notes.some((n) => n.id === "iface-b"), true);
    assert.equal(geometryOf(scene), before, "展开只能增加 overlay 元数据，不能改变时序布局");
  });

  it("uses L3 message→step links even when message labels cannot be Type-matched", () => {
    const scene = {
      width: 500,
      height: 400,
      environments: [],
      actors: [{
        id: "Agent", name: "Agent", envId: "Agent ENV", kind: "module",
        centerX: 200, header: { x: 180, y: 0, width: 40, height: 20 },
        footer: null, lineY1: 20, lineY2: 360, color: "#fff",
      }],
      messages: [
        { id: "msg-0", fromId: "Agent", toId: "Peer", label: "same", y: 130, x1: 200, x2: 350, kind: "call", dashed: false },
        { id: "msg-1", fromId: "Peer", toId: "Agent", label: "same", y: 190, x1: 350, x2: 200, kind: "return", dashed: true },
      ],
      notes: [{ id: "iface", text: "interface run", interfaceTarget:{envName:"Agent ENV",domain:"Agent",interface:"run"}, actorId: "Agent", box: { x: 170, y: 80, width: 60, height: 24 }, role: "interface" }],
      stages: [], substages: [], tabGroups: [], frames: [], activations: [], source: "",
    };
    const before = geometryOf(scene);
    const note = expandInterfaceInScene(
      scene,
      { envName: "Agent ENV", domain: "Agent", interface: "run" },
      {
        steps: [
          { kind: "pseudo", text: "prepare", stepId: "m|step-0", index: 0 },
          { kind: "call", text: "unmatchable call text", stepId: "m|step-1", index: 1 },
        ],
        messageCallSites: ["m|step-1", "m|step-1"],
      },
    );
    assert.ok(note?.expand);
    assert.equal(note.expand.groups.length, 1, "末尾连线步骤只作分隔符，不产生空组");
    assert.equal("steps" in note.expand, false, "Scene 不应保存第二份伪代码正文");
    assert.ok(scene.messages[0].y < scene.messages[1].y);
    assert.ok(note.expand.segments[0].y <= scene.messages[0].y);
    assert.ok(scene.messages[1].y <= note.expand.segments[0].y + note.expand.segments[0].height);
    assert.equal(geometryOf(scene), before);
  });

  it("groups file steps by call boundaries without moving the timeline", () => {
    const scene = {
      width: 800,
      height: 600,
      environments: [
        {
          id: "Agent ENV",
          box: { x: 0, y: 0, width: 400, height: 500 },
        },
      ],
      actors: [
        {
          id: "Agent",
          name: "Agent",
          envId: "Agent ENV",
          kind: "module",
          centerX: 200,
          header: { x: 160, y: 0, width: 80, height: 20 },
          lineY1: 20,
          lineY2: 500,
          color: "#fff",
        },
      ],
      messages: [
        {
          id: "msg-0",
          fromId: "Agent",
          toId: "Peer",
          label: "«Prompt» / Mcp",
          y: 120,
          x1: 200,
          x2: 400,
          kind: "call",
          dashed: false,
        },
        {
          id: "msg-1",
          fromId: "Peer",
          toId: "Agent",
          label: "«Answer» / Mcp",
          y: 200,
          x1: 400,
          x2: 200,
          kind: "return",
          dashed: true,
        },
        {
          id: "msg-2",
          fromId: "Agent",
          toId: "Peer",
          label: "«Check» / Mcp",
          y: 280,
          x1: 200,
          x2: 400,
          kind: "call",
          dashed: false,
        },
        {
          id: "msg-3",
          fromId: "Peer",
          toId: "Agent",
          label: "«Verdict» / Mcp",
          y: 360,
          x1: 400,
          x2: 200,
          kind: "return",
          dashed: true,
        },
      ],
      notes: [
        {
          id: "n-iface",
          text: "interface buildDocs", interfaceTarget:{envName:"Agent ENV",domain:"Agent",interface:"buildDocs"},
          actorId: "Agent",
          box: { x: 150, y: 80, width: 100, height: 24 },
          role: "interface",
        },
      ],
      stages: [],
      substages: [],
      tabGroups: [],
      frames: [],
      activations: [
        { id: "lit-0", actorId: "Agent", kind: "lit", box: { x: 198, y: 104, width: 4, height: 70 } },
        { id: "lit-1", actorId: "Agent", kind: "lit", box: { x: 198, y: 202, width: 4, height: 70 } },
        { id: "lit-2", actorId: "Agent", kind: "lit", box: { x: 198, y: 362, width: 4, height: 90 } },
      ],
      source: "",
    };

    const before = geometryOf(scene);
    const note = expandInterfaceInScene(
      scene,
      { envName: "Agent ENV", domain: "Agent", interface: "buildDocs" },
      {
        steps: [
          { kind: "pseudo", text: "读取 Brief", stepId: "s0", index: 0 },
          { kind: "pseudo", text: "组成本轮问题", stepId: "s0b", index: 1 },
          {
            kind: "call",
            text: "Mcp.cross({{Prompt}}).await({{Answer}})",
            stepId: "s1",
            index: 2,
          },
          { kind: "pseudo", text: "读 Answer", stepId: "s2", index: 3 },
          { kind: "pseudo", text: "写出文档", stepId: "s2b", index: 4 },
          {
            kind: "call",
            text: "Mcp.cross({{Check}}).await({{Verdict}})",
            stepId: "s3",
            index: 5,
          },
          { kind: "pseudo", text: "读 Verdict", stepId: "s4", index: 6 },
          { kind: "pseudo", text: "交付 Update", stepId: "s5", index: 7 },
        ],
        // L3 callSite 回链：消息归属只来自身份，不靠 Type zip
        messageCallSites: ["s1", "s1", "s3", "s3"],
      },
    );

    assert.ok(note?.expand);
    assert.equal("steps" in note.expand, false, "图上展开模型只保留范围与锚点");
    assert.deepEqual(
      note.expand.groups.map((group) => group.stepIndexes),
      [[0, 1], [3, 4], [6, 7]],
      "真实连线步骤是组间分隔符，不能进入任何组",
    );

    const anchors = note.expand.groups.map((group) => group.anchor?.y);
    assert.ok(note.expand.groups.every((group) => group.anchor?.x === 200));
    assert.ok(note.expand.groups.every((group) =>
      scene.activations.some((activation) =>
        group.anchor &&
        group.anchor.y >= activation.box.y &&
        group.anchor.y <= activation.box.y + activation.box.height,
      ),
    ), "每个组锚点必须落在 lit activation 内");
    assert.ok(
      anchors.every((anchor, index) => index === 0 || Number(anchor) > Number(anchors[index - 1])),
      "组锚点必须沿激活段保持文档时间顺序",
    );
    const top = note.expand.segments[0].y;
    const bot = top + note.expand.segments[0].height;
    // 宽度只罩本 Domain 列，不拉到对端消息
    assert.ok(note.expand.segments[0].x <= 200);
    assert.ok(note.expand.segments[0].x + note.expand.segments[0].width >= 200);
    assert.ok(
      note.expand.segments[0].width <= 140,
      "展开框宽度应只覆盖本 Domain，不应吞掉跨域消息",
    );
    for (const m of scene.messages) {
      assert.ok(m.y >= top && m.y <= bot, `msg ${m.id} y=${m.y} in frame`);
    }
    assert.equal(geometryOf(scene), before, "展开前后所有原始坐标必须完全一致");
  });

});

it("rejects a missing backend grouping contract rather than deriving groups", () => {
  const scene={actors:[{id:"A",name:"A",envId:"E",kind:"module"}],notes:[{id:"n",actorId:"A",role:"interface",text:"interface run",interfaceTarget:{envName:"E",domain:"A",interface:"run"},box:{x:0,y:0,width:1,height:1}}]};
  assert.throws(()=>drawExpandedInterface(scene,{envName:"E",domain:"A",interface:"run"},{steps:[]}),/服务端尚未提供展开分组/);
});

it("展开使用完整编译归属而非actor展示名",()=>{
 const scene={actors:[{id:"lane",name:"显示别名",envId:"显示环境",kind:"module"}],notes:[{id:"wrong",actorId:"lane",role:"interface",interfaceTarget:{envName:"Other",domain:"A",interface:"run"}},{id:"right",actorId:"lane",role:"interface",interfaceTarget:{envName:"E",domain:"A",interface:"run"}}]};
 assert.equal(findExpandedInterfaceNote(scene,{envName:"E",domain:"A",interface:"run"})?.id,"right");
 assert.equal(findExpandedInterfaceNote(scene,{envName:"E",domain:"B",interface:"run"}),null);
});
