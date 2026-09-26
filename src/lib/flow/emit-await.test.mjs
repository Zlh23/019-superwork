import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const Flow = require("../flow.cjs");
const HERE = path.dirname(fileURLToPath(import.meta.url));
const { loadProjectSource } = require("../loadProjectSource.cjs");
const T004_DOCS = path.resolve(HERE, "../../../../T004/docs");
const t004Source = () => loadProjectSource(T004_DOCS);

function msgLines(graph) {
  return String(graph || "")
    .split("\n")
    .filter((l) => /->>|-->>/.test(l));
}

test("Connect hop 带 event Http.In", () => {
  const source = t004Source();
  const r = Flow.compileFlow(source, new Set(["Start"]), new Set());
  assert.ok(
    msgLines(r.graph).some((l) => /Http\s*·\s*event\s+Http\.In/.test(l)),
    "至少一条 hop 带 · event Http.In",
  );
});

test("Profile 回程 hop 带 event Http.In", () => {
  const source = t004Source();
  const r = Flow.compileFlow(source, new Set(["Start"]), new Set());
  assert.ok(
    /BackNet->>FrontNet: \{\{Profile\}\} \/ Http · event Http\.In/.test(
      r.graph,
    ),
  );
});

test("交付线 FrontNet-->>Client: {{Profile}} 且无 · event", () => {
  const source = t004Source();
  const r = Flow.compileFlow(source, new Set(["Start"]), new Set());
  const delivery = msgLines(r.graph).find((l) =>
    l.includes("FrontNet-->>Client: {{Profile}}"),
  );
  assert.ok(delivery, "应有交付线");
  assert.ok(!/·\s*event/.test(delivery), "交付线不应带 · event");
});

test("awaitSpans msg-N 与 graph 消息行下标一致", () => {
  const source = t004Source();
  const r = Flow.compileFlow(source, new Set(["Start"]), new Set());
  assert.equal(r.awaitSpans?.length, 1);
  const lines = msgLines(r.graph);
  const span = r.awaitSpans[0];
  const startN = Number(String(span.startMessageId).replace(/^msg-/, ""));
  const endN = Number(String(span.endMessageId).replace(/^msg-/, ""));
  assert.ok(Number.isInteger(startN) && startN >= 0);
  assert.ok(Number.isInteger(endN) && endN > startN);
  assert.ok(lines[startN].includes("Client->>FrontNet: ·"));
  assert.ok(lines[endN].includes("FrontNet-->>Client: {{Profile}}"));
});
