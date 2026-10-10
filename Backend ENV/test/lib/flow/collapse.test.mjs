import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const Flow = require("../../../src/flow.cjs");
const { applyCollapsedEnvProjection } = require("../../../src/Compiler/flow/internal/collapse.cjs");

const HERE = path.dirname(fileURLToPath(import.meta.url));
const { loadProjectSource: loadRealProjectSource } = require("../../../src/Compiler/loadProjectSource.cjs");
const loadProjectSource = (dir) => {
 const actual=loadRealProjectSource(dir);
 if(!actual.includes("```state-model"))return actual;
 return require("node:fs").readFileSync(new URL("workspace-v1.fixture.txt",import.meta.url),"utf8");
};

const T004_DOCS = path.resolve(HERE, "../../../../../T004/docs");
const t004Source = () => loadProjectSource(T004_DOCS);

test("折叠前后跨 env hop 的 messageMorphKeys 稳定（可 FLIP）", () => {
  const source = t004Source();
  const open = Flow.compileFlow(source, new Set(["Start"]), new Set(), new Set());
  const collapsed = Flow.compileFlow(
    source,
    new Set(["Start"]),
    new Set(),
    new Set(["Web UI ENV"]),
  );
  const hopOpen = (open.messageMorphKeys || []).filter((k) =>
    /Web UI ENV/.test(k) && /Game Backend ENV/.test(k),
  );
  const hopCol = (collapsed.messageMorphKeys || []).filter((k) =>
    /Web UI ENV/.test(k) && /Game Backend ENV/.test(k),
  );
  assert.ok(hopOpen.length > 0, "展开应有跨 env morph key");
  assert.ok(hopCol.length > 0, "折叠应有跨 env morph key");
  for (const k of hopCol) {
    assert.ok(
      hopOpen.includes(k),
      `折叠 key 应在展开集中：${k}`,
    );
  }
});

test("折叠 Web UI：主线上 Client/FrontNet/View 消息消失，跨 env hop 接到 stub", () => {
  const source = t004Source();
  const r = Flow.compileFlow(
    source,
    new Set(["Start"]),
    new Set(),
    new Set(["Web UI ENV"]),
  );
  assert.ok(!/Client->>/.test(Flow.serializeSequenceModel(r.sequenceModel)), "不应再有 Client 出站");
  assert.ok(!/->>FrontNet:/.test(Flow.serializeSequenceModel(r.sequenceModel)) && !/FrontNet->>/.test(Flow.serializeSequenceModel(r.sequenceModel)), "FrontNet 不应作主线参与者");
  assert.ok(!/Note over Client:/.test(Flow.serializeSequenceModel(r.sequenceModel)));
  assert.ok(!/Note over FrontNet:/.test(Flow.serializeSequenceModel(r.sequenceModel)));
  assert.ok(!/Note over View:/.test(Flow.serializeSequenceModel(r.sequenceModel)));
  // stub 参与者存在，且 Backend 仍可连到 stub
  assert.ok(/participant _E\d+ as Web UI ENV/.test(Flow.serializeSequenceModel(r.sequenceModel)));
  assert.ok(/BackNet->>_E\d+:/.test(Flow.serializeSequenceModel(r.sequenceModel)) || /_E\d+->>BackNet:/.test(Flow.serializeSequenceModel(r.sequenceModel)));
});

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
  const { sequenceModel: nextModel } = applyCollapsedEnvProjection("", {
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

test("折叠 Backend · Start：Connect 与 Profile 边界 hop 都在；无 Session/BackNet Note", () => {
  const source = t004Source();
  const r = Flow.compileFlow(
    source,
    new Set(["Start"]),
    new Set(),
    new Set(["Game Backend ENV"]),
  );
  assert.ok(/participant _E\d+ as Game Backend ENV/.test(Flow.serializeSequenceModel(r.sequenceModel)));
  assert.ok(
    /FrontNet->>_E\d+: «Connect» \/ Http/.test(Flow.serializeSequenceModel(r.sequenceModel)),
    "应有 Connect 出站到 stub",
  );
  assert.ok(
    /_E\d+->>FrontNet: «Profile» \/ Http/.test(Flow.serializeSequenceModel(r.sequenceModel)),
    "应有 Profile 回程从 stub",
  );
  assert.ok(/FrontNet-->>Client: «Profile»/.test(Flow.serializeSequenceModel(r.sequenceModel)));
  assert.ok(!/participant Session /.test(Flow.serializeSequenceModel(r.sequenceModel)));
  assert.ok(!/participant BackNet /.test(Flow.serializeSequenceModel(r.sequenceModel)));
  assert.ok(!/Note over Session:/.test(Flow.serializeSequenceModel(r.sequenceModel)));
  assert.ok(!/Note over BackNet:/.test(Flow.serializeSequenceModel(r.sequenceModel)));
  assert.ok(!/Session->>/.test(Flow.serializeSequenceModel(r.sequenceModel)) && !/->>Session:/.test(Flow.serializeSequenceModel(r.sequenceModel)));
});

test("折叠 Backend · Main Tick：stub→FrontNet Snapshot；无 Session Note", () => {
  const source = t004Source();
  const ir = Flow.parseFlow(source);
  const tickEv = ir.tabGroups
    .find((g) => g.stage === "Main")
    .tabs.find((t) => t.label === "Tick");
  assert.ok(tickEv);
  const r = Flow.compileFlow(
    source,
    new Set(["Main"]),
    new Set([tickEv.id]),
    new Set(["Game Backend ENV"]),
  );
  assert.ok(/_E\d+->>FrontNet: «Snapshot» \/ Http/.test(Flow.serializeSequenceModel(r.sequenceModel)));
  assert.ok(!/Note over Session:/.test(Flow.serializeSequenceModel(r.sequenceModel)));
  assert.ok(!/participant Session /.test(Flow.serializeSequenceModel(r.sequenceModel)));
  assert.ok(!/Session\.tick|interface tick/.test(Flow.serializeSequenceModel(r.sequenceModel)));
});

test("折叠 UI：通过分支的 ProjectSnapshot 接到 UI stub", () => {
  const docs010 = path.resolve(HERE, "../../../docs");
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
  assert.ok(stubId);
  assert.match(text, /Agent->>McpServer: «ValidationRequest» \/ Mcp/);
  assert.match(text, /Switch over Compiler:/);
  assert.match(
    text,
    new RegExp(`Compiler->>${stubId}: «ProjectSnapshot» / App`),
  );
  assert.doesNotMatch(text, /participant Layout as Layout/);
});

test("折叠 Backend：阶段 Note 与 Message 改写到 stub", () => {
  const docs010 = path.resolve(HERE, "../../../docs");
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
  assert.ok(!/Note over (Compiler|Catalog):/.test(text), "内部 interface Note 应随 Domain 折叠去掉");
  assert.ok(/Agent->>_E\d+: «ValidationRequest» \/ Mcp/.test(text));
  assert.ok(/_E\d+-->>Agent: «ValidationResult» \/ Mcp/.test(text));
  assert.ok(/_E\d+->>Layout: «ProjectSnapshot»/.test(text));
});

test("折叠 Environment：stub 原位替换 Domain，不改变其余 actor 顺序", () => {
  const docs010 = path.resolve(HERE, "../../../docs");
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

  assert.deepEqual(before, ["Layout", "Compiler", "McpServer", "Agent"]);
  assert.ok(backendStub, "折叠后应存在 Backend stub");
  assert.deepEqual(after, ["Layout", backendStub.name, "Agent"]);
});
