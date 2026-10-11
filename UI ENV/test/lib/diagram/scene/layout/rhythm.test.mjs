import test from "node:test";
import assert from "node:assert/strict";

const { uniformVerticalRhythm } = await import("../../../../../src/Diagram/geometry/layout/rhythm.ts");

test("uniformVerticalRhythm：菱形占真实时序行，夹在上下内容之间", () => {
  const scene = {
    width: 400,
    height: 400,
    actors: [
      {
        id: "Compiler",
        name: "Compiler",
        centerX: 200,
        header: { x: 160, y: 20, width: 80, height: 24 },
        footer: { x: 160, y: 360, width: 80, height: 24 },
        lineY1: 44,
        lineY2: 360,
        kind: "module",
        envId: "Backend",
        color: "#b780ff",
      },
    ],
    environments: [],
    messages: [
      {
        id: "m0",
        fromId: "Compiler",
        toId: "Agent",
        label: "ValidationResult",
        y: 200,
        x1: 200,
        x2: 320,
        kind: "hop",
        dashed: true,
      },
    ],
    notes: [
      {
        id: "n0",
        text: "interface validatePlan",
        actorId: "Compiler",
        box: { x: 160, y: 100, width: 80, height: 22 },
        role: "interface",
      },
    ],
    stages: [],
    decisions: [
      {
        id: "switch-0",
        actorId: "Compiler",
        expression: "ok",
        cx: 200,
        cy: 150,
        rx: 22,
        ry: 18,
        cases: [],
      },
    ],
    substages: [],
    tabGroups: [],
    frames: [],
    activations: [],
    source: "",
  };

  uniformVerticalRhythm(scene, { rowGap: 44, sameRowEps: 6 });

  const note = scene.notes[0];
  const decision = scene.decisions[0];
  const msg = scene.messages[0];
  assert.ok(
    decision.cy > note.box.y + note.box.height,
    "菱形中心应在 validatePlan 下方",
  );
  assert.ok(decision.cy < msg.y, "菱形中心应在 ValidationResult 回程上方");
  const gapAbove = decision.cy - (note.box.y + note.box.height);
  const gapBelow = msg.y - decision.cy;
  assert.ok(gapAbove > 8, "菱形上方须有真实间距");
  assert.ok(gapBelow > 8, "菱形下方须有真实间距");
});
