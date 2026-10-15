import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const Flow = require("../../../../../../Backend ENV/src/Compiler/flow.cjs");
const { loadProjectSource } = require("../../../../../../Backend ENV/src/ProjectDocuments/loadProjectSource.cjs");
const HERE = path.dirname(fileURLToPath(import.meta.url));

test("emit sequenceModel：Plan stage 可布局语义齐全", () => {
  const source = loadProjectSource(path.resolve(HERE, "../../../../../../_docs"));
  const out = Flow.compileFlow(source, new Set(["Plan"]), null, new Set());
  assert.ok(out.sequenceModel);
  const m = out.sequenceModel;
  assert.ok(m.actors.some((a) => a.name === "Compiler"));
  assert.ok(m.actors.some((a) => a.name === "Gateway"));
  assert.ok(m.actors.some((a) => a.name === "Agent"));
  assert.equal(m.actors.some((a) => a.name === "Layout"), false, "未声明的UI调用不得保留假参与者");
  assert.ok(m.rows.some((r) => r.kind === "stage"));
  const messages = m.rows.filter((r) => r.kind === "message");
  assert.equal(messages.length, 12, "完整 Plan 调用链包含 Gateway、Workspace、ProjectDocuments、FileRules 与 Compiler 的请求和回程");
  assert.ok(messages.some((row) => row.message?.from === "Workspace" && row.message?.to === "ProjectDocuments"));
  assert.equal(messages.filter((row) => row.message?.from === "Workspace" && row.message?.to === "FileRules").length, 2, "源码归属准备与文档规则校验分别调用 FileRules");
  assert.equal(messages.filter((row) => row.message?.from === "FileRules" && row.message?.to === "Workspace").length, 2, "两个 FileRules 操作分别返回结果");
  assert.ok(messages.some((row) => row.message?.from === "Workspace" && row.message?.to === "Compiler"));
  assert.ok(
    m.rows.some((r) => r.kind === "switch" && r.decision?.cases?.some((c) => c.target === "Plan")),
    "Plan returns a ready/revise result; it does not transition directly to Build",
  );
  assert.equal(m.rows.some((r) => r.kind === "switch" && r.decision?.cases?.some((c) => c.target === "Build")), false);
  assert.ok(
    m.rows.some(
      (r) =>
        r.kind === "note" &&
        /interface (Plan|serveValidate|validatePlan)/.test(r.note?.text || ""),
    ),
  );
  assert.ok(
    m.rows.some(
      (r) =>
        r.kind === "message" &&
        r.message?.from === "Gateway" &&
        r.message?.to === "Workspace",
    ),
    "Gateway 将验证用例交给 Workspace 编排",
  );
  const graphMsgs = String(Flow.serializeSequenceModel(out.sequenceModel) || "")
    .split("\n")
    .filter((l) => /->>|-->>/.test(l)).length;
  assert.equal(
    m.rows.filter((r) => r.kind === "message").length,
    graphMsgs,
    "sequenceModel 消息数应与 graph 一致",
  );
});

test("async frame consumes explicit endpoint despite misleading text and closer unrelated end", async () => {
  const {buildAsyncFrames}=await import("../../../../../src/Diagram/geometry/layout/frameGeometry.ts");
  const notes=[
    {id:"open",actorId:"Worker",role:"async-open",text:"wrong label",box:{x:100,y:50,width:40,height:10},asyncFrame:{kind:"coroutine",domain:"Worker",label:"declared frame",closeNoteId:"real-end"}},
    {id:"near-end",actorId:"Worker",role:"async-close",text:"async/close Worker",box:{x:100,y:80,width:40,height:10}},
    {id:"real-end",actorId:"Worker",role:"async-close",text:"unrelated label",box:{x:100,y:220,width:40,height:10}},
  ];
  const actor={id:"Worker",envId:"Service ENV",centerX:120,color:"#fff"};
  const frames=buildAsyncFrames(notes,[actor],[],[],[],{moduleToEnv:{Worker:"Service ENV"}});
  assert.equal(frames.length,1);
  assert.equal(frames[0].label,"declared frame");
  assert.ok(frames[0].box.y+frames[0].box.height>80);
});

test("human frame preserves environment clipping and display padding", async () => {
  const {buildHumanSpanFrames}=await import("../../../../../src/Diagram/geometry/layout/frameGeometry.ts");
  const notes=[{id:"open",actorId:"Worker",role:"human-open",text:"start()",box:{x:100,y:50,width:40,height:10}}];
  const actors=[{id:"Worker",envId:"Service ENV",centerX:120,lineY2:220,color:"#fff"}];
  const environments=[{name:"Service ENV",box:{x:110,y:0,width:30,height:400},exportIds:[]}];
  const frames=buildHumanSpanFrames(notes,actors,[],[],environments,[],{moduleToEnv:{Worker:"Service ENV"}});
  assert.deepEqual(frames[0].box,{x:94,y:42,width:90,height:98});
});

test("SceneMeta不把缺少事件选择解释为每组首个事件", async () => {
 const {buildSceneMeta}=await import("../../../../../src/Diagram/geometry/buildMeta.ts");
 const input={stages:["Run"],openStages:["Run"],tabGroups:[{id:"events",tabs:[{id:"Click",label:"Click"},{id:"Tick",label:"Tick"}]}]};
 assert.deepEqual([...buildSceneMeta(input).activeTabs],[]);
 assert.deepEqual([...buildSceneMeta({...input,activeTabs:null}).activeTabs],[]);
 assert.deepEqual([...buildSceneMeta({...input,activeTabs:["Tick"]}).activeTabs],["Tick"]);
});
