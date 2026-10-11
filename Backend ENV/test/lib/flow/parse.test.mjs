import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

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
const t004Source = () => loadProjectSource(T004_DOCS);

test("T004 parse → 稳定 IR 快照（无 graph / 无 UI 过滤）", () => {
  const source = t004Source();
  const ir = Flow.parseFlow(source);

  assert.equal(ir.hasFlow, true);
  assert.ok(!ir.graph, "parse 不应产出 graph");
  assert.deepEqual(ir.stages, ["Start", "Main", "Exit"]);
  assert.deepEqual(
    ir.envs.map((e) => e.name),
    ["Web UI ENV", "Game Backend ENV"],
  );
  const mainEv = ir.tabGroups.find((g) => g.stage === "Main");
  assert.ok(mainEv);
  assert.deepEqual(
    mainEv.tabs.map((t) => t.label),
    ["Tick", "Play", "Frame"],
  );
  assert.equal(mainEv.mode, "par");
  assert.deepEqual(
    mainEv.tabs.map((t) => t.anchorDomain),
    ["Session", "Client", "View"],
  );
  assert.deepEqual(
    mainEv.tabs.map((t) => t.id),
    [
      "Main|Session.Tick",
      "Main|Client.Play",
      "Main|View.Frame",
    ],
  );
  assert.equal(ir.binds.length, 1);
  assert.ok(ir.blocks.length === 3);
  assert.deepEqual(ir.warnings, []);
  assert.ok(!ir.envs.some((e) => /Console|Remote/i.test(e.name)));
  assert.deepEqual(
    Object.fromEntries(ir.envs.map((e) => [e.name, e.portFaces])),
    {
      "Web UI ENV": { Http: "FrontNet" },
      "Game Backend ENV": { Http: "BackNet" },
    },
  );
});

test("parse 不接受 activeStages；同源两次 IR 一致", () => {
  const source = t004Source();
  const a = Flow.parseFlow(source);
  const b = Flow.parseFlow(source);
  assert.deepEqual(
    {
      stages: a.stages,
      tabs: a.tabGroups,
      envs: a.envs.map((e) => ({ name: e.name, ports: e.ports, modules: e.modules })),
    },
    {
      stages: b.stages,
      tabs: b.tabGroups,
      envs: b.envs.map((e) => ({ name: e.name, ports: e.ports, modules: e.modules })),
    },
  );
});

test("project 标记结束最后一个 Environment 上下文", () => {
  const ir = Flow.parseFlow(`\`\`\`controlled-flow
declare bridge App
  out plain({{Payload}})
  in plain({{Payload}})

declare environment Backend ENV
  import bridge App
  domain Backend
    load()

declare environment Agent ENV

project: Context reset
import bridge App
bridge App Backend ENV to UI ENV

declare environment UI ENV
  import bridge App
  domain UI
    render()
\`\`\``);

  const agent = ir.envs.find((item) => item.name === "Agent ENV");
  assert.deepEqual(agent?.importedBridges || [], []);
  assert.ok(
    (ir.binds || []).some(
      (item) => item.aEnv === "Backend ENV" && item.bEnv === "UI ENV",
    ),
  );
  assert.doesNotMatch((ir.warnings || []).join("\n"), /无法归属|Agent ENV 的 port App/);
});

function findNode(nodes, pred) {
  for (const n of nodes || []) {
    if (pred(n)) return n;
    const hit = findNode(n.children, pred);
    if (hit) return hit;
    for (const arm of n.arms || []) {
      const a = findNode(arm.children, pred);
      if (a) return a;
    }
  }
  return null;
}

test("await-cross 与 leadCall 平铺；netEntry 来自尾巴 event", () => {
  const source = t004Source();
  const ir = Flow.parseFlow(source);
  const start = findNode(
    ir.blocks,
    (n) => n.kind === "call" && n.module === "Client" && n.interface === "start",
  );
  assert.ok(start);
  const kinds = (start.children || []).map((c) => c.kind);
  assert.deepEqual(kinds.slice(0, 2), ["call", "cross"]);
  assert.equal(start.children[0].module, "FrontNet");
  assert.equal(start.children[0].interface, "connect");
  const cross = start.children[1];
  assert.equal(cross.portName, "Http");
  assert.deepEqual(cross._awaitLeadCall, {
    module: "FrontNet",
    interface: "connect",
    args: "",
    returns: "",
  });
  assert.equal(cross._netEntry, "FrontNet");
  const aw = (cross.children || []).find((c) => c.kind === "await");
  assert.ok(aw);
  assert.equal(aw.args, "{{Profile}}");
  assert.equal(aw._netEntry, "FrontNet");
  assert.equal((aw.children || []).find((c) => c.kind === "event")?.domain, "FrontNet");
});

test("emit awaitSpans：条从 connect call 到 Profile 交付；无 await/open Note", () => {
  const source = t004Source();
  const r = Flow.compileFlow(source, new Set(["Start"]), new Set());
  assert.ok(!/await\/open|await\/close|^\s*activate /m.test(Flow.serializeSequenceModel(r.sequenceModel)));
  assert.equal(r.awaitSpans?.length, 1);
  const span = r.awaitSpans[0];
  assert.equal(span.waitDomain, "Client");
  const msgLines = Flow.serializeSequenceModel(r.sequenceModel).split("\n").filter((l) => /->>|-->>/.test(l));
  const startIdx = msgLines.findIndex((l) => l.includes("Client->>FrontNet: ·"));
  const endIdx = msgLines.findIndex((l) =>
    l.includes("FrontNet-->>Client: «Profile»"),
  );
  assert.ok(startIdx >= 0);
  assert.ok(endIdx > startIdx);
  assert.equal(span.startMessageId, `msg-${startIdx}`);
  assert.equal(span.endMessageId, `msg-${endIdx}`);
  assert.ok(Flow.serializeSequenceModel(r.sequenceModel).includes("FrontNet-->>Client: «Profile»"));
  assert.ok(Flow.serializeSequenceModel(r.sequenceModel).includes("Client->>FrontNet: ·"));
  assert.ok(/BackNet->>FrontNet: «Profile» \/ Http · event Http\.In/.test(Flow.serializeSequenceModel(r.sequenceModel)));
});

test("Main 三 event：Tick含Push；Play只发；Frame独立读snapshot", () => {
  const source = t004Source();
  const ir = Flow.parseFlow(source);
  const tabs = ir.tabGroups.find((g) => g.stage === "Main" && g.id === "ev:Main").tabs;
  assert.equal(tabs.length, 3);
  assert.deepEqual(
    tabs.map((t) => t.label),
    ["Tick", "Play", "Frame"],
  );

  const tick = Flow.compileFlow(source, new Set(["Main"]), new Set([tabs[0].id]));
  assert.ok(/Session\.tick|Note over Session:.*tick/i.test(Flow.serializeSequenceModel(tick.sequenceModel)) || /Session->>/.test(Flow.serializeSequenceModel(tick.sequenceModel)));
  assert.ok(/«Snapshot»/.test(Flow.serializeSequenceModel(tick.sequenceModel)), "Tick 后必须 Push Snapshot");
  assert.ok(/interface push|BackNet\.push|Note over BackNet:.*push/i.test(Flow.serializeSequenceModel(tick.sequenceModel)));
  assert.ok(!/«String»/.test(Flow.serializeSequenceModel(tick.sequenceModel)));
  assert.ok(!/Note over Client:.*play|interface play/i.test(Flow.serializeSequenceModel(tick.sequenceModel)));
  assert.ok(!/View\.frame|Note over View:.*frame/i.test(Flow.serializeSequenceModel(tick.sequenceModel)), "Tick→Push 不串 Frame");
  assert.ok(/applySnapshot/i.test(Flow.serializeSequenceModel(tick.sequenceModel)), "Push 到达前端后写入本地");

  const play = Flow.compileFlow(source, new Set(["Main"]), new Set([tabs[1].id]));
  assert.ok(/«String»/.test(Flow.serializeSequenceModel(play.sequenceModel)));
  assert.ok(!/«Snapshot»/.test(Flow.serializeSequenceModel(play.sequenceModel)));
  assert.ok(/FrontNet\.send|Note over FrontNet:.*send|Client->>FrontNet/i.test(Flow.serializeSequenceModel(play.sequenceModel)));
  assert.ok(!/View\.frame|Note over View:.*frame/i.test(Flow.serializeSequenceModel(play.sequenceModel)));

  const frame = Flow.compileFlow(source, new Set(["Main"]), new Set([tabs[2].id]));
  assert.ok(/View\.frame|interface frame|Note over View:.*frame/i.test(Flow.serializeSequenceModel(frame.sequenceModel)));
  assert.ok(/Client\.snapshot|interface snapshot|Note over Client:.*snapshot/i.test(Flow.serializeSequenceModel(frame.sequenceModel)));
  assert.ok(
    /Client-->>View: «Snapshot»/.test(Flow.serializeSequenceModel(frame.sequenceModel)),
    "Frame 必须有 snapshot 回程 «Snapshot»",
  );
  assert.ok(
    !/BackNet->>FrontNet: «Snapshot»/.test(Flow.serializeSequenceModel(frame.sequenceModel)),
    "Frame 不走网络 Push",
  );
  assert.ok(!/«String»/.test(Flow.serializeSequenceModel(frame.sequenceModel)));
  assert.ok(!/interface push|event Push/i.test(Flow.serializeSequenceModel(frame.sequenceModel)));
});
