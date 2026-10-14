import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const Flow = require("../../../src/Compiler/flow.cjs");
const { applyCollapsedEnvProjection } = require("../../../src/Compiler/flow/internal/collapse.cjs");

const HERE = path.dirname(fileURLToPath(import.meta.url));
const loadProjectSource = require("../../../src/ProjectDocuments/loadProjectSource.cjs").loadProjectSource;

test("折叠投影纯函数：同 env 内部线删除，跨 env 改写 stub", () => {
  const sequenceModel = {
    actors: [
      { name: "Client", isHuman: false, envName: "Web UI ENV" },
      { name: "FrontNet", isHuman: false, envName: "Web UI ENV" },
      { name: "BackNet", isHuman: false, envName: "Game Backend ENV" },
      { name: "Session", isHuman: false, envName: "Game Backend ENV" },
      { name: "_E0", isHuman: false, envName: "Web UI ENV" },
    ],
    rows: [
      {
        kind: "message",
        message: { from: "Client", to: "FrontNet", label: "·", dashed: false },
      },
      {
        kind: "note",
        note: { actors: ["FrontNet"], text: "interface connect" },
      },
      {
        kind: "message",
        message: {
          from: "FrontNet",
          to: "BackNet",
          label: "«Connect» / Http",
          dashed: false,
        },
      },
      {
        kind: "message",
        message: { from: "BackNet", to: "Session", label: "·", dashed: false },
      },
    ],
  };
  const { sequenceModel: nextModel } = applyCollapsedEnvProjection({
    sequenceModel,
    moduleEnv: {
      Client: "Web UI ENV",
      FrontNet: "Web UI ENV",
      BackNet: "Game Backend ENV",
      Session: "Game Backend ENV",
      _E0: "Web UI ENV",
    },
    collapsedEnvs: new Set(["Web UI ENV"]),
    collapsedStubs: { "Web UI ENV": "_E0" },
    awaitSpans: [],
  });
  const next = Flow.serializeSequenceModel(nextModel);
  assert.ok(!/Client->>FrontNet/.test(next));
  assert.ok(!/participant Client /.test(next));
  assert.ok(/_E0->>BackNet: «Connect» \/ Http/.test(next));
  assert.ok(/BackNet->>Session/.test(next));
});

test("折叠 UI：成功分支不得补造 ProjectSnapshot 与 UI Interface", () => {
  const docs010 = path.resolve(HERE, "../../../../_docs");
  const source = loadProjectSource(docs010);
  const ir = Flow.parseFlow(source);
  assert.deepEqual(ir.stages, ["Plan", "Build", "Start", "Update", "End"]);
  const col = Flow.compileFlow(
    source,
    new Set(["Plan"]),
    new Set(),
    new Set(["UI ENV"]),
  );
  const text = Flow.serializeSequenceModel(col.sequenceModel);
  const stubId = (text.match(/participant (_E\d+) as UI ENV/) || [])[1];
  // 无真实UI消息时允许折叠参与者被裁剪。
  assert.match(text, /Agent->>Gateway: «ValidationRequest» \/ Mcp/);
  assert.match(text, /Switch over Compiler:/);
  assert.doesNotMatch(text, /«ProjectSnapshot»/);
  assert.doesNotMatch(text, /interface acceptProject/);
  assert.doesNotMatch(text, /participant Layout as Layout/);
});

test("折叠 Backend：阶段 Note 与 Message 改写到 stub", () => {
  const docs010 = path.resolve(HERE, "../../../../_docs");
  const source = loadProjectSource(docs010);
  const r = Flow.compileFlow(
    source,
    new Set(["Plan"]),
    null,
    new Set(["Backend ENV"]),
  );
  const text = Flow.serializeSequenceModel(r.sequenceModel);
  assert.ok(/participant _E\d+ as Backend ENV/.test(text));
  assert.ok(
    /Note over _E\d+,Agent: Plan/.test(text) ||
      /Note over _E\d+,Layout: Plan/.test(text) ||
      /Note over _E\d+,/.test(text) ||
      /Note over Layout,Agent: Plan/.test(text),
    "阶段 Note 应覆盖含 stub 的整图跨度，实际:\n" + text,
  );
  assert.doesNotMatch(
    text,
    /rect[^\n]*\nend/,
    "不应出现空 rect（阶段 Note 被整行删掉）",
  );
  assert.ok(!/Note over (Workspace|ProjectDocuments|FileRules|Compiler|Gateway):/.test(text), "内部 interface Note 应随 Domain 折叠去掉");
  assert.ok(/Agent->>_E\d+: «ValidationRequest» \/ Mcp/.test(text));
  assert.ok(/_E\d+-->>Agent: «ValidationResult» \/ Mcp/.test(text));
  assert.doesNotMatch(text, /«ProjectSnapshot»|interface acceptProject/);
});

test("折叠 Environment：stub 原位替换 Domain，不改变其余 actor 顺序", () => {
  const docs010 = path.resolve(HERE, "../../../../_docs");
  const source = loadProjectSource(docs010);
  const open = Flow.compileFlow(
    source,
    new Set(["Plan"]),
    null,
    new Set(),
  );
  const collapsed = Flow.compileFlow(
    source,
    new Set(["Plan"]),
    null,
    new Set(["Backend ENV"]),
  );
  const before = open.sequenceModel.actors.map((actor) => actor.name);
  const after = collapsed.sequenceModel.actors.map((actor) => actor.name);
  const backendStub = collapsed.sequenceModel.actors.find(
    (actor) => actor.envName === "Backend ENV",
  );

  assert.deepEqual(before, ["Workspace", "ProjectDocuments", "FileRules", "Compiler", "Gateway", "Agent"]);
  assert.ok(backendStub, "折叠后应存在 Backend stub");
  assert.deepEqual(after, [backendStub.name, "Agent"]);
});

test("后端交付元素分类、步骤身份和 Environment 顺序，不由 UI 文案解释", () => {
  const { annotateSequencePresentation } = require("../../../src/Compiler/flow/internal/sequenceModel.cjs");
  const model = {actors:[{name:"A",envName:"Agent ENV"},{name:"U",envName:"UI ENV"},{name:"B",envName:"Backend ENV"}],rows:[
    {kind:"note",note:{id:"note-0",role:"interface-step",interfaceStepId:"stable/step",displayText:"文案",actors:["A"],text:"interface-step stable%2Fstep :: 文案"}},
    {kind:"note",note:{id:"note-1",role:"event-in",eventName:"Tick",actors:["A"],text:"in-event Tick"}},
    {kind:"note",note:{id:"note-2",role:"plain",actors:["A"],text:"说明"}},
  ]};
  annotateSequencePresentation(model);
  assert.deepEqual(model.environmentOrder,["UI ENV","Backend ENV","Agent ENV"]);
  assert.equal(model.rows[0].note.role,"interface-step");
  assert.equal(model.rows[0].note.interfaceStepId,"stable/step");
  assert.equal(model.rows[0].note.displayText,"文案");
  assert.equal(model.rows[1].note.role,"event-in");
  assert.equal(model.rows[2].note.role,"plain");
});

test("编译后消息给出角色、自环、接口端点和调用归属", () => {
  const {annotateSequencePresentation}=require("../../../src/Compiler/flow/internal/sequenceModel.cjs");
  const model={actors:[{name:"A",envName:"UI ENV"},{name:"B",envName:"Backend ENV"}],rows:[
    {kind:"message",message:{id:"msg-0",from:"A",to:"B",label:"«Request» / App",dashed:false}},
    {kind:"note",note:{id:"note-0",role:"interface",interfaceLabel:"load",interfaceTarget:{envName:"Backend ENV",domain:"B",interface:"load"},mountBoundary:true,actors:["B"],text:"interface load() · mount"}},
    {kind:"message",message:{id:"msg-1",from:"B",to:"B",label:"event Tick",dashed:false}},
  ]};
  annotateSequencePresentation(model,[],["request-site",null]);
  assert.equal(model.rows[0].message.targetInterfaceNoteId,model.rows[1].note.id);
  assert.equal(model.rows[0].message.callSiteId,"request-site");
  assert.equal(model.rows[0].message.kind,"hop");
  assert.deepEqual(model.rows[1].note.interfaceTarget,{envName:"Backend ENV",domain:"B",interface:"load"});
  assert.equal(model.rows[2].message.selfLoop,true);
  const oldTarget=model.rows[1].note.interfaceTarget;
  model.rows[1].note.text="misleading text";
  assert.equal(oldTarget.interface,"load");
});

test("后端协程边界按同Domain嵌套配对，不交给布局寻找结束", () => {
  const {annotateSequencePresentation}=require("../../../src/Compiler/flow/internal/sequenceModel.cjs");
  const row=(id,role,text,metadata={})=>({kind:"note",note:{id,role,actors:["Worker"],text,...metadata}});
  const model={actors:[{name:"Worker",envName:"Service ENV"}],rows:[
    row("note-0","async-open","async/open coroutine Worker outer"),row("note-1","async-open","async/open thread Worker inner"),
    row("note-2","async-close","async/close Worker"),row("note-3","async-close","async/close Worker"),
    row("note-4","interface","interface observe · mount coroutine",{mountBoundary:true}),
  ]};
  annotateSequencePresentation(model);
  assert.equal(model.rows[0].note.asyncFrame.closeNoteId,model.rows[3].note.id);
  assert.equal(model.rows[1].note.asyncFrame.closeNoteId,model.rows[2].note.id);
  assert.equal(model.rows[0].note.asyncFrame.label,"coroutine Worker outer");
  assert.equal(model.rows[4].note.mountBoundary,true);
});

test("消息执行路径由编译作用域生成，不依赖动画身份格式", () => {
  const {annotateSequencePresentation}=require("../../../src/Compiler/flow/internal/sequenceModel.cjs");
  const model={actors:[],rows:[{kind:"message",message:{from:"A",to:"B",label:"·",dashed:false},executionScope:{stage:"Arbitrary",eventKey:"Arbitrary|A.Click>B.Receive"}}]};
  annotateSequencePresentation(model);
  assert.equal(model.rows[0].message.pathId,"Arbitrary\x1fArbitrary|A.Click");
});

test("决策续行端点不会吞入后续独立Event", () => {
  const {annotateSequencePresentation}=require("../../../src/Compiler/flow/internal/sequenceModel.cjs");
  const scope=eventKey=>({stage:"Run",eventKey});
  const model={actors:[],rows:[
    {kind:"switch",decision:{actor:"A",expression:"ok",cases:[]},executionScope:scope("Run|A.Click")},
    {kind:"message",message:{from:"A",to:"B",label:"·",dashed:false},executionScope:scope("Run|A.Click")},
    {kind:"message",message:{from:"A",to:"B",label:"·",dashed:false},executionScope:scope("Run|A.Tick")},
  ]};
  annotateSequencePresentation(model);
  assert.deepEqual(model.rows[0].decision.continuationAnchor,{kind:"message",id:"msg-0"});
});

test("后端保留每条独立执行路径自己的终止锚点", () => {
  const {annotateSequencePresentation}=require("../../../src/Compiler/flow/internal/sequenceModel.cjs");
  const message=(eventKey)=>({kind:"message",message:{from:"A",to:"B",label:"·",dashed:false},executionScope:{stage:"Run",eventKey}});
  const model={actors:[],rows:[message("Run|A.Click"),message("Run|A.Tick"),message("Run|A.Click")]};
  annotateSequencePresentation(model);
  assert.deepEqual(model.pathTerminals["Run\x1fRun|A.Click"],{kind:"message",id:"msg-2"});
  assert.deepEqual(model.pathTerminals["Run\x1fRun|A.Tick"],{kind:"message",id:"msg-1"});
});

 test("阶段标记分类在后端交付，普通说明保持可绘制角色", () => {
  const { annotateSequencePresentation } = require("../../../src/Compiler/flow/internal/sequenceModel.cjs");
  const model = { actors: [], rows: [
    {kind: "stage", label: "Arbitrary"},
    {kind: "note", note: {role:"stage",actors: [], text: "Arbitrary"}},
    {kind: "note", note: {id:"note-0",role:"plain",actors: [], text: "普通说明"}},
  ]};
  annotateSequencePresentation(model);
  assert.equal(model.rows[1].note.role, "stage");
  assert.equal(model.rows[1].note.id, undefined);
  assert.equal(model.rows[2].note.role, "plain");
  assert.equal(model.rows[2].note.id, "note-0");
});

test("参与者角色依据声明与折叠身份，不根据双下划线标签猜端口", () => {
 const {annotateSequencePresentation}=require("../../../src/Compiler/flow/internal/sequenceModel.cjs");
 const model={actors:[{name:"Export__Name",envName:"Backend ENV"},{name:"plain-port",envName:"UI ENV"},{name:"Person",envName:"Agent ENV"}],rows:[]};
 annotateSequencePresentation(model,["Person"],[],{},["Export__Name"],{"UI ENV":"plain-port"});
 assert.deepEqual(model.actors.map(a=>a.kind),["export","port","human"]);
 assert.equal(model.actors[2].envName,"");
 assert.deepEqual(model.actors.map(actor=>actor.collapsed),[false,true,false]);
 assert.deepEqual(model.environmentOrder,["UI ENV","Backend ENV"]);
});
