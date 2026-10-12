import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { deriveStayEdges } = require("../../../../src/Compiler/flow/internal/deriveStayEdges.cjs");

test("deriveStayEdges：Plan 形 — Agent 根边 + await；Compiler 两段线性", () => {
  const awaitSpans = [
    {
      waitDomain: "Agent",
      startMessageId: "msg-0",
      endMessageId: "msg-1",
    },
  ];
  const edges = deriveStayEdges({
    sequenceModel: {
      actors: [{name:"Agent"},{name:"Compiler"},{name:"Layout"}],
      rows: [
        {kind:"note",note:{id:"note-0",role:"interface",actors:["Agent"],text:"interface Plan"}},
        {kind:"message",message:{id:"msg-0",from:"Agent",to:"Compiler"}},
        {kind:"message",message:{id:"msg-1",from:"Compiler",to:"Agent"}},
        {kind:"message",message:{id:"msg-2",from:"Compiler",to:"Layout"}},
      ],
    },
    awaitSpans,
    humans: ["Human"],
    stage: "Plan",
  });
  const byActor = (name) =>
    edges.filter((e) => e.actorId === name).map((e) => [
      e.fromAnchor?.kind === "message" ? e.fromAnchor.id : null,
      e.toAnchor.kind === "message" ? e.toAnchor.id : null,
    ]);
  assert.deepEqual(byActor("Agent"), [[null, "msg-0"]]);
  assert.deepEqual(byActor("Compiler"), [
    ["msg-0", "msg-1"],
    ["msg-1", "msg-2"],
  ]);
  assert.equal(byActor("Layout").length, 0);
});

test("deriveStayEdges：合法 interface 端点由 L3 明确给出，接收方可止于 interface", () => {
  const edges = deriveStayEdges({
    sequenceModel: {
      actors: [
        { name: "Agent", isHuman: false },
        { name: "Compiler", isHuman: false },
        { name: "Layout", isHuman: false },
      ],
      rows: [
        { kind: "stage", label: "Plan" },
        { kind: "note", note: { id: "note-0", role: "interface", actors: ["Agent"], text: "interface Plan" } },
        { kind: "message", message: { id: "msg-0", from: "Agent", to: "Compiler" } },
        { kind: "note", note: { id: "note-1", role: "interface", actors: ["Compiler"], text: "interface validatePlan" } },
        { kind: "switch", decision: { id: "switch-0", actor: "Compiler", expression: "ok", cases: [{ label: "通过", target: "Build", immediate: false }] } },
        { kind: "message", message: { id: "msg-1", from: "Compiler", to: "Agent" } },
        { kind: "message", message: { id: "msg-2", from: "Compiler", to: "Layout" } },
        { kind: "note", note: { id: "note-2", role: "interface", actors: ["Layout"], text: "interface acceptProject" } },
      ],
    },
    awaitSpans: [{ waitDomain: "Agent", startMessageId: "msg-0", endMessageId: "msg-1" }],
    stage: "Plan",
  });

  const byActor = (actorId) => edges.filter((e) => e.actorId === actorId);
  assert.deepEqual(byActor("Agent")[0].fromAnchor, {
    kind: "interface",
    id: "note-0",
  });
  assert.deepEqual(byActor("Compiler").map((e) => [e.fromAnchor, e.toAnchor]), [
    [{ kind: "message", id: "msg-0" }, { kind: "message", id: "msg-1" }],
    [{ kind: "message", id: "msg-1" }, { kind: "message", id: "msg-2" }],
  ]);
  assert.deepEqual(byActor("Layout")[0].toAnchor, {
    kind: "interface",
    id: "note-2",
  });
});

test("deriveStayEdges：只有立即离开的 switch 可作为末端", () => {
  const edges = deriveStayEdges({
    sequenceModel: {
      actors: [{ name: "Compiler", isHuman: false }],
      rows: [
        { kind: "message", message: { id: "msg-0", from: "Caller", to: "Compiler" } },
        { kind: "switch", decision: { id: "switch-0", actor: "Compiler", expression: "ok", cases: [{ label: "错误", target: "Plan", immediate: true }] } },
      ],
    },
  });
  assert.deepEqual(
    edges.find((e) => e.actorId === "Compiler").toAnchor,
    { kind: "switch", id: "switch-0" },
  );
});

test("deriveStayEdges：Human 与自环不产生 stay", () => {
  const edges = deriveStayEdges({
    sequenceModel: {
      actors: [{name:"Human",isHuman:true},{name:"Agent"},{name:"Compiler"}],
      rows: [
        {kind:"message",message:{id:"msg-0",from:"Human",to:"Agent"}},
        {kind:"message",message:{id:"msg-1",from:"Agent",to:"Agent"}},
        {kind:"message",message:{id:"msg-2",from:"Agent",to:"Compiler"}},
      ],
    },
    awaitSpans: [],
    humans: ["Human"],
  });
  assert.ok(edges.every((e) => e.actorId !== "Human"));
  assert.ok(!edges.some((e) => e.fromAnchor?.id === "msg-1"));
  assert.deepEqual(
    edges.filter((e) => e.actorId === "Agent").map((e) => e.toAnchor.id),
    ["msg-2"],
  );
});

test("deriveStayEdges：从 sequenceModel rows 取消息序", () => {
  const edges = deriveStayEdges({
    sequenceModel: {
      actors: [
        { name: "Agent", isHuman: false },
        { name: "Compiler", isHuman: false },
      ],
      rows: [
        {
          kind: "message",
          message: { id: "msg-0", from: "Agent", to: "Compiler", label: "A", dashed: false },
        },
        {
          kind: "message",
          message: { id: "msg-1", from: "Compiler", to: "Agent", label: "B", dashed: true },
        },
      ],
    },
    awaitSpans: [],
  });
  assert.deepEqual(
    edges.map((e) => [e.actorId, e.fromAnchor?.id ?? null, e.toAnchor.id]),
    [
      ["Compiler", "msg-0", "msg-1"],
    ],
  );
});
