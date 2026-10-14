import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const Flow = require("../../../src/Compiler/flow.cjs");
const { createSequenceRecorder } = require("../../../src/Compiler/flow/internal/sequenceModel.cjs");
const HERE = path.dirname(fileURLToPath(import.meta.url));
const loadProjectSource = require("../../../src/ProjectDocuments/loadProjectSource.cjs").loadProjectSource;

const AI_DOCS = path.resolve(HERE, "../../../../_docs");
const aiSource = () => loadProjectSource(AI_DOCS);

test("SequenceModel annotationId survives unrelated insertion while row id remains projection-local", () => {
  const emit = (withUnrelated) => {
    const recorder = createSequenceRecorder();
    if (withUnrelated) {
      recorder.addMessage("Other", "Domain", "unrelated", false,
        { stage: "Plan", eventKey: "Plan.Event", callSiteId: "other-call" },
        { callSiteId: "other-call" });
    }
    recorder.addMessage("Agent", "Backend", "loadProject()", false,
      { stage: "Plan", eventKey: "Plan.Event", callSiteId: "stable-call" },
      { callSiteId: "stable-call" });
    return recorder.snapshot().rows.filter((row) => row.kind === "message");
  };
  const before = emit(false)[0];
  const after = emit(true)[1];
  assert.equal(after.message.annotationId, before.message.annotationId);
  assert.notEqual(after.message.id, before.message.id);
});

test("sequenceOps：loadProject 含步骤与唯一 ProjectSnapshot drive", () => {
  const ir = Flow.parseFlow(aiSource());
  const root = ir.callStructure.interfaceRoots["Gateway.serveProject"];
  assert.ok(root);
  const seq = Flow.projectSequenceOps(ir.callStructure, root);
  const kinds = seq.map((o) => o.kind);
  assert.ok(kinds.includes("drive"), "应有 drive（cross/ask）");
  assert.ok(kinds.includes("step"), "应有 step");
  const drives = seq.filter((o) => o.kind === "drive");
  const snapshotDrives = drives.filter(
    (o) => o.driveKind === "cross" && /ProjectSnapshot/.test(String(o.ast?.args || "")),
  );
  assert.equal(snapshotDrives.length, 1, "ProjectSnapshot cross 在 sequenceOps 中仅一次");
  // await 子流程已剥：drive.ast 的 await 下不应再有 nested cross
  for (const d of drives) {
    for (const c of d.ast?.children || []) {
      if (c.kind !== "await") continue;
      assert.ok(
        !(c.children || []).some((x) => x.kind === "cross" || x.kind === "call"),
        "drive 不得携带已 flatten 的 await 子 call/cross",
      );
    }
  }
});

test("sequenceOps：展开 emit 挂载同一投影", () => {
  const ir = Flow.parseFlow(aiSource());
  const out = Flow.emitGraph(
    ir,
    new Set(["Plan"]),
    null,
    new Set(),
    {
      envName: "Backend ENV",
      domain: "Gateway",
      interface: "serveProject",
    },
  );
  assert.ok(out.interfaceExpansion?.steps?.length, "展开应有 steps");
  assert.equal(out.interfaceExpansion?.interfaceId, "Backend ENV|Gateway|serveProject");
  // Stage 直接暴露 Interface 时，顶层 sequenceOps 可能与 expansion 共用或由 steps 承载
  if (out.sequenceOps?.length && out.interfaceExpansion.sequenceOps?.length) {
    assert.equal(
      out.interfaceExpansion.sequenceOps,
      out.sequenceOps,
      "顶层与 expansion 共用同一 sequenceOps 引用",
    );
  }
});

test("emit 直接产出 Plan sequenceModel（无需再 parse graph）", () => {
  const out = Flow.compileFlow(aiSource(), new Set(["Plan"]), null, new Set());
  assert.ok(out.sequenceModel, "应有 sequenceModel");
  assert.ok(out.sequenceModel.actors.some((a) => a.name === "Workspace"));
  assert.ok(out.sequenceModel.actors.some((a) => a.name === "Agent"));
  assert.ok(out.sequenceModel.rows.some((r) => r.kind === "stage"));
  assert.ok(
    out.sequenceModel.rows.some(
      (r) => r.kind === "message" && /ValidationRequest|«ValidationRequest»/.test(r.message.label),
    ),
  );
  // 标签已归一 {{}} → «»
  const labels = out.sequenceModel.rows
    .filter((r) => r.kind === "message")
    .map((r) => r.message.label)
    .join("\n");
  assert.doesNotMatch(labels, /\{\{/);
});

test("Interface 展开：步骤只进入 overlay 数据，不进入时序行", () => {
  const ir = Flow.parseFlow(aiSource());
  const out = Flow.emitGraph(
    ir,
    new Set(["Plan"]),
    null,
    new Set(),
    {
      envName: "Backend ENV",
      domain: "Gateway",
      interface: "serveProject",
    },
  );
  const rowIds = (out.sequenceModel.rows || [])
    .filter((row) => row.kind === "note")
    .map((row) => String(row.note.text || "").match(/^interface-step\s+(\S+)/)?.[1])
    .filter(Boolean);
  const ids = (out.interfaceExpansion?.steps || []).map((step) => step.stepId);

  assert.equal(rowIds.length, 0, "伪代码不能作为真实时序元素改变布局");
  assert.ok(ids.length > 0);
  assert.equal(new Set(ids).size, ids.length, "overlay 中不得重复发射 step");
});

test("Stage出口决策按真实目标Stage的输入契约定位，歧义不按序兜底", () => {
 const {projectOutputDecision}=require("../../../src/Compiler/flow/internal/sequenceModel.cjs");
 const blocks=[{label:"Destination",inputs:[{domain:"Worker",interface:"begin"}]}];
 const row=(id,stage="Source")=>({kind:"switch",executionScope:{stage},decision:{id,expression:"result",cases:[{label:"ready",target:"Destination",immediate:false}]}});
 const output={domain:"Worker",interface:"begin",condition:"ready"};
 assert.deepEqual(projectOutputDecision({rows:[row("unrelated","Other"),row("right")]},blocks,"Source",output),{ambiguous:false,anchor:{id:"right",immediate:false,label:"ready"}});
 assert.equal(projectOutputDecision({rows:[row("a"),row("b")]},blocks,"Source",output).ambiguous,true);
 assert.equal(projectOutputDecision({rows:[row("a"),row("b")]},blocks,"Source",output).anchor,undefined);
 assert.equal(projectOutputDecision({rows:[row("a")]},blocks,"Source",{...output,domain:"Other"}).anchor,undefined);
});

test("同Stage的事件出口使用自己的终止路径，缺少唯一归属时不接第一条", () => {
 const {projectOutputTerminal,projectOutputDecision}=require("../../../src/Compiler/flow/internal/sequenceModel.cjs");
 const model={pathTerminals:{["Run\x1fClick"]:{kind:"message",id:"click-return"},["Run\x1fTick"]:{kind:"message",id:"tick-return"}}};
 assert.equal(projectOutputTerminal(model,"Run",{pathId:"Run\x1fTick"}).id,"tick-return");
 assert.equal(projectOutputTerminal(model,"Run",{}),undefined);
 assert.equal(projectOutputTerminal(model,"Run",{pathId:"Run\x1fMissing"}),undefined);
 model.rows=[{kind:"switch",executionScope:{stage:"Run",eventKey:"Click"},decision:{id:"click",cases:[{target:"End",label:"done"}]}}];
 assert.equal(projectOutputDecision(model,[{label:"End",inputs:[{domain:"UI",interface:"close"}]}],"Run",{domain:"UI",interface:"close",pathId:"Run\x1fTick"}).anchor,undefined);
});

test("Stage入口排除同名事件接口与其他Stage，歧义不取首个", () => {
 const {projectInputAnchor}=require("../../../src/Compiler/flow/internal/sequenceModel.cjs");
 const input={domain:"UI",interface:"start"};
 const row=(id,stage="Root",eventKey="_")=>({kind:"note",executionScope:{stage,eventKey},note:{id,role:"interface",interfaceTarget:input}});
 assert.deepEqual(projectInputAnchor({rows:[row("event","Root","Click"),row("other","Other"),row("entry")]},"Root",input),{kind:"interface",id:"entry"});
 assert.equal(projectInputAnchor({rows:[row("a"),row("b")]},"Root",input),undefined);
 assert.equal(projectInputAnchor({rows:[row("a")]},"Root",{...input,domain:"Other"}),undefined);
});
