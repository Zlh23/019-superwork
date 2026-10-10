import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const Flow = require("../../../../../../Backend ENV/src/flow.cjs");
const { loadProjectSource } = require("../../../../../../Backend ENV/src/Compiler/loadProjectSource.cjs");
const HERE = path.dirname(fileURLToPath(import.meta.url));

const { parseSequenceGraph } = await import("../../../../../src/Diagram/scene/layout/parseSequenceGraph.ts");

test("parseSequenceGraph：actor / box / message / stage", () => {
  const g = `sequenceDiagram
actor Human
box transparent UI ENV
participant UI as UI
end
box transparent Agent ENV
participant Agent as Agent
end
rect rgb(35, 35, 35)
Note over Human,Agent: 文档
Note over Agent: in-event Brief
Note over Agent: interface buildDocs
Agent->>UI: «Prompt»
UI-->>Agent: «Answer»
end`;
  const p = parseSequenceGraph(g);
  assert.ok(p.actors.some((a) => a.name === "Human" && a.isHuman));
  assert.ok(p.actors.some((a) => a.name === "UI" && a.envName === "UI ENV"));
  assert.ok(p.actors.some((a) => a.name === "Agent"));
  assert.ok(p.rows.some((r) => r.kind === "stage" && r.label === "文档"));
  assert.equal(p.rows.filter((r) => r.kind === "message").length, 2);
});

test("emit sequenceModel：Plan stage 可布局语义齐全", () => {
  const source = loadProjectSource(path.resolve(HERE, "../../../../../docs"));
  const out = Flow.compileFlow(source, new Set(["Plan"]), null, new Set());
  assert.ok(out.sequenceModel);
  const m = out.sequenceModel;
  assert.ok(m.actors.some((a) => a.name === "Compiler"));
  assert.ok(m.actors.some((a) => a.name === "McpServer"));
  assert.ok(m.actors.some((a) => a.name === "Agent"));
  assert.ok(m.actors.some((a) => a.name === "Layout"));
  assert.ok(m.rows.some((r) => r.kind === "stage"));
  const messages = m.rows.filter((r) => r.kind === "message");
  assert.equal(messages.length, 5);
  assert.ok(
    m.rows.some((r) => r.kind === "switch" && r.decision?.cases?.some((c) => c.immediate === false && c.target === "Build")),
  );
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
        r.message?.from === "McpServer" &&
        r.message?.to === "Compiler",
    ),
    "控制脊须含 McpServer→Compiler 适配调用",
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
