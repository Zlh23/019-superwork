import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const Flow = require("../flow.cjs");
const { applyCollapsedEnvProjection } = require("../flow/internal/collapse.cjs");

const HERE = path.dirname(fileURLToPath(import.meta.url));
const { loadProjectSource } = require("../loadProjectSource.cjs");
const T004_DOCS = path.resolve(HERE, "../../../../T004/docs");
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
  assert.ok(!/Client->>/.test(r.graph), "不应再有 Client 出站");
  assert.ok(!/->>FrontNet:/.test(r.graph) && !/FrontNet->>/.test(r.graph), "FrontNet 不应作主线参与者");
  assert.ok(!/Note over Client:/.test(r.graph));
  assert.ok(!/Note over FrontNet:/.test(r.graph));
  assert.ok(!/Note over View:/.test(r.graph));
  // stub 参与者存在，且 Backend 仍可连到 stub
  assert.ok(/participant _E\d+ as Web UI ENV/.test(r.graph));
  assert.ok(/BackNet->>_E\d+:/.test(r.graph) || /_E\d+->>BackNet:/.test(r.graph));
});

test("折叠投影纯函数：同 env 内部线删除，跨 env 改写 stub", () => {
  const graph = [
    "sequenceDiagram",
    "participant Client as Client",
    "participant FrontNet as FrontNet",
    "participant BackNet as BackNet",
    "participant _E0 as Web UI ENV",
    "Client->>FrontNet: ·",
    "Note over FrontNet: method connect",
    "FrontNet->>BackNet: {{Connect}} / Http",
    "BackNet->>Session: ·",
  ].join("\n");
  const { graph: next } = applyCollapsedEnvProjection(graph, {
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
  assert.ok(!/Client->>FrontNet/.test(next));
  assert.ok(!/participant Client /.test(next));
  assert.ok(/_E0->>BackNet: \{\{Connect\}\} \/ Http/.test(next));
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
  assert.ok(/participant _E\d+ as Game Backend ENV/.test(r.graph));
  assert.ok(
    /FrontNet->>_E\d+: \{\{Connect\}\} \/ Http/.test(r.graph),
    "应有 Connect 出站到 stub",
  );
  assert.ok(
    /_E\d+->>FrontNet: \{\{Profile\}\} \/ Http/.test(r.graph),
    "应有 Profile 回程从 stub",
  );
  assert.ok(/FrontNet-->>Client: \{\{Profile\}\}/.test(r.graph));
  assert.ok(!/participant Session /.test(r.graph));
  assert.ok(!/participant BackNet /.test(r.graph));
  assert.ok(!/Note over Session:/.test(r.graph));
  assert.ok(!/Note over BackNet:/.test(r.graph));
  assert.ok(!/Session->>/.test(r.graph) && !/->>Session:/.test(r.graph));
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
  assert.ok(/_E\d+->>FrontNet: \{\{Snapshot\}\} \/ Http/.test(r.graph));
  assert.ok(!/Note over Session:/.test(r.graph));
  assert.ok(!/participant Session /.test(r.graph));
  assert.ok(!/Session\.tick|method tick/.test(r.graph));
});
