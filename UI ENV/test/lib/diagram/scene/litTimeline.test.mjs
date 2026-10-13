import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildLitTimelineSegments } from "../../../../src/Diagram/geometry/litTimeline.ts";

const agent = {
  id: "Agent",
  name: "Agent",
  envId: "agent",
  kind: "module",
  color: "#a6f",
  centerX: 200,
  header: { x: 0, y: 0, width: 40, height: 20 },
  footer: null,
  lineY1: 40,
  lineY2: 500,
};

describe("buildLitTimelineSegments from stayEdges", () => {
  it("无 stayEdges → 不点亮（不再几何猜）", () => {
    const lits = buildLitTimelineSegments([], [], [agent], [], [], []);
    assert.equal(lits.length, 0);
  });

  it("直接投影 L3 interface / switch 端点，不按附近距离猜", () => {
    const workspace = { ...agent, id: "Layout", name: "Layout", centerX: 320 };
    const notes = [{
      id: "note-0", text: "interface acceptProject", actorId: "Layout",
      box: { x: 280, y: 240, width: 80, height: 20 }, role: "interface",
    }];
    const messages = [{
      id: "msg-0", fromId: "Compiler", toId: "Layout", label: "Snapshot",
      y: 120, x1: 100, x2: 320, kind: "call", dashed: false,
    }];
    const lits = buildLitTimelineSegments(messages, notes, [workspace], [], [], [{
      id: "stay-0", seq: 1, pathId: "Plan\x1f_", actorId: "Layout",
      fromAnchor: { kind: "message", id: "msg-0" },
      toAnchor: { kind: "interface", id: "note-0" },
      parentId: null, children: [],
    }]);
    assert.equal(lits.length, 1);
    assert.equal(lits[0].box.y, 120);
    // interface 终点用外包围底边：240+20，不是中心 250
    assert.equal(lits[0].box.height, 140);
  });
});

it('missing stay origin cannot be supplied by a nearby interface or event label',()=>{
 const messages=[{id:'msg-0',fromId:'Agent',toId:'Remote',y:120}];
 const notes=[{id:'near',actorId:'Agent',role:'interface',box:{x:0,y:60,width:40,height:20}},{id:'event',actorId:'Agent',role:'event-in',text:'in-event request',box:{x:0,y:80,width:40,height:20}}];
 const edges=[{id:'stay',seq:1,actorId:'Agent',fromEvent:'request',toAnchor:{kind:'message',id:'msg-0'}}];
 assert.deepEqual(buildLitTimelineSegments(messages,notes,[agent],[],[],edges),[]);
});
it('collapsed actor does not invent a stay by pairing inbound and outbound coordinates',()=>{
 const stub={...agent,id:'__env__:Remote',name:'Remote',envId:'Remote',kind:'env-stub'};
 const messages=[{id:'in',fromId:'Agent',toId:stub.id,y:100},{id:'out',fromId:stub.id,toId:'Agent',y:140}];
 const edges=[{id:'other',seq:1,actorId:'Agent',fromAnchor:{kind:'message',id:'in'},toAnchor:{kind:'message',id:'out'}}];
 const result=buildLitTimelineSegments(messages,[],[agent,stub],[],[],edges);
 assert.equal(result.length,1);assert.equal(result[0].stayId,'other');
});
