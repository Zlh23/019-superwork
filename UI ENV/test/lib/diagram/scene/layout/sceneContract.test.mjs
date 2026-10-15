import test from "node:test";
import assert from "node:assert/strict";
import { retainOverlayGeometry } from "../../../../../src/Diagram/geometry/layout/overlayGeometry.ts";

test("projectScene fails fast when sequenceModel is absent", async () => {
  const { projectScene } = await import("../../../../../src/Diagram/geometry/projectScene.ts");
  let thrown = null;
  try {
    projectScene({ stages: ["Plan"] });
  } catch (err) {
    thrown = err;
  }
  assert.ok(thrown, "should throw");
  assert.ok(String(thrown).includes("缺少执行序列"), "must report missing sequenceModel");
});

test("SceneMeta openStages default and empty-are-none semantics", async () => {
  const { buildSceneMeta } = await import("../../../../../src/Diagram/geometry/buildMeta.ts");
  assert.deepEqual([...buildSceneMeta({ stages: ["Plan"], openStages: null }).active], ["Plan"]);
  assert.deepEqual([...buildSceneMeta({ stages: ["Plan"], openStages: undefined }).active], ["Plan"]);
  assert.deepEqual([...buildSceneMeta({ stages: ["Plan", "Build"], openStages: [] }).active], []);
  assert.deepEqual([...buildSceneMeta({ stages: ["Plan", "Build"], openStages: ["Build"] }).active], ["Build"]);
});

test("SceneMeta activeTabs explicit semantics", async () => {
  const { buildSceneMeta } = await import("../../../../../src/Diagram/geometry/buildMeta.ts");
  assert.deepEqual([...buildSceneMeta({ activeTabs: null }).activeTabs], []);
  assert.deepEqual([...buildSceneMeta({ activeTabs: [] }).activeTabs], []);
  assert.deepEqual([...buildSceneMeta({ activeTabs: ["Tick"] }).activeTabs], ["Tick"]);
});

test("tab extraction: first-declared tab is presentation fallback when no explicit selection", async () => {
  const { layoutSceneFromSequence } = await import("../../../../../src/Diagram/geometry/layout/fromGraph.ts");
  const meta = {
    moduleToEnv: { Client: "UI ENV" },
    active: new Set(["Plan"]),
    collapsedActors: new Set(),
    stages: ["Plan"],
    tabGroups: [{
      id: "events",
      stage: "Plan",
      domains: ["Client"],
      tabs: [
        { id: "Click", label: "Click", domains: ["Client"] },
        { id: "Tick", label: "Tick", domains: ["Client"] },
      ],
    }],
    activeTabs: new Set(),
    exportNames: new Set(),
    collapsedStubs: {},
    awaitSpans: [],
    stayEdges: [],
    executionTree: null,
    messageMorphKeys: [],
  };
  const scene = layoutSceneFromSequence({
    actors: [
      { name: "Client", kind: "module", envName: "UI ENV", collapsed: false, isHuman: false },
    ],
    environmentOrder: ["UI ENV"],
    rows: [],
  }, meta);
  assert.ok(scene.tabGroups.length > 0, "should have tab groups");
  assert.equal(scene.tabGroups[0].activeId, "Click", "no explicit selection → first declared tab");
});

test("tab extraction: explicit selection wins over first-declared", async () => {
  const { layoutSceneFromSequence } = await import("../../../../../src/Diagram/geometry/layout/fromGraph.ts");
  const meta = {
    moduleToEnv: { Client: "UI ENV" },
    active: new Set(["Plan"]),
    collapsedActors: new Set(),
    stages: ["Plan"],
    tabGroups: [{
      id: "events",
      stage: "Plan",
      domains: ["Client"],
      tabs: [
        { id: "Click", label: "Click", domains: ["Client"] },
        { id: "Tick", label: "Tick", domains: ["Client"] },
      ],
    }],
    activeTabs: new Set(["Tick"]),
    exportNames: new Set(),
    collapsedStubs: {},
    awaitSpans: [],
    stayEdges: [],
    executionTree: null,
    messageMorphKeys: [],
  };
  const scene = layoutSceneFromSequence({
    actors: [
      { name: "Client", kind: "module", envName: "UI ENV", collapsed: false, isHuman: false },
    ],
    environmentOrder: ["UI ENV"],
    rows: [],
  }, meta);
  assert.ok(scene.tabGroups.length > 0, "should have tab groups");
  assert.equal(scene.tabGroups[0].activeId, "Tick", "explicit selection wins");
});

test("interface expansion requires exact module identity and fails on missing segmentation/membership", async () => {
  const { layoutSceneFromSequence } = await import("../../../../../src/Diagram/geometry/layout/fromGraph.ts");
  const { expandInterfaceInScene } = await import("../../../../../src/Diagram/geometry/layout/expandInterfaceInScene.ts");
  const scene = layoutSceneFromSequence({
    actors: [
      { name: "Client", kind: "module", envName: "UI ENV", collapsed: false, isHuman: false },
      { name: "Backend", kind: "module", envName: "Backend ENV", collapsed: false, isHuman: false },
    ],
    environmentOrder: ["UI ENV", "Backend ENV"],
    rows: [
      { kind: "note", note: { id: "iface", role: "interface", text: "interface submit()", actors: ["Backend"], interfaceTarget: { envName: "Backend ENV", domain: "Backend", interface: "submit" } } },
    ],
  }, { moduleToEnv: { Client: "UI ENV", Backend: "Backend ENV" }, active: new Set(["Plan"]), collapsedActors: new Set(), stages: ["Plan"], tabGroups: [], activeTabs: new Set(), exportNames: new Set(), collapsedStubs: {}, awaitSpans: [], stayEdges: [], executionTree: null, messageMorphKeys: [] });

  let segThrown = null;
  try {
    expandInterfaceInScene(scene, { envName: "Backend ENV", domain: "Backend", interface: "submit" }, { steps: [], segmentation: null, membership: { messageIds: [], stepMessageIds: {} } });
  } catch (err) { segThrown = err; }
  assert.ok(segThrown, "missing segmentation must throw");
  assert.ok(String(segThrown).includes("分组"), "error must mention segmentation");

  let memThrown = null;
  try {
    expandInterfaceInScene(scene, { envName: "Backend ENV", domain: "Backend", interface: "submit" }, { steps: [], segmentation: { ok: true, groups: [] }, membership: null });
  } catch (err) { memThrown = err; }
  assert.ok(memThrown, "missing membership must throw");
  assert.ok(String(memThrown).includes("归属"), "error must mention membership");

  const expanded = expandInterfaceInScene(scene, { envName: "Backend ENV", domain: "Backend", interface: "submit" }, { steps: [], segmentation: { ok: true, groups: [] }, membership: { messageIds: [], stepMessageIds: {} } });
  assert.ok(expanded, "matching target must expand");
  assert.equal(scene.notes.filter((n) => n.expand).length, 1);
});

test("overlayObstacles tracks final labelPlacement and StageRail curve bounds", async () => {
  const { projectScene } = await import("../../../../../src/Diagram/geometry/projectScene.ts");
  const result = projectScene({
    stages: ["Plan"],
    openStages: ["Plan"],
    sequenceModel: {
      actors: [
        { name: "Client", kind: "module", envName: "UI ENV", collapsed: false, isHuman: false },
        { name: "Backend", kind: "module", envName: "Backend ENV", collapsed: false, isHuman: false },
      ],
      environmentOrder: ["UI ENV", "Backend ENV"],
      rows: [
        { kind: "note", note: { id: "iface-1", role: "interface", text: "interface submit()", actors: ["Backend"], interfaceTarget: { envName: "Backend ENV", domain: "Backend", interface: "submit" } } },
        { kind: "message", message: { id: "call-1", from: "Client", to: "Backend", label: "submit()", dashed: false, role: "call" } },
      ],
    },
    moduleToEnv: { Client: "UI ENV", Backend: "Backend ENV" },
    collapsedStubs: {},
    exportNames: [],
    tabGroups: [],
    stageIO: {
      stage: "Plan",
      inputs: [{ interface: "submit", anchor: { kind: "interface", id: "iface-1" } }],
      outputs: [{ interface: "done", anchor: { kind: "interface", id: "iface-1" } }],
    },
  });
  const scene = result.scene;
  assert.ok(scene.overlayObstacles, "overlayObstacles must be populated after projectScene");

  // Verify label obstacles track final labelPlacement
  const callMsg = scene.messages.find((m) => m.id === "call-1");
  assert.ok(callMsg && callMsg.labelPlacement, "call-1 must have final labelPlacement");
  const labelObs = scene.overlayObstacles.find((o) => o.id === "label:call-1");
  assert.ok(labelObs, "label:call-1 must be an obstacle");
  assert.ok(labelObs.kind === "label", "must be label kind");
  assert.ok(Math.abs(labelObs.box.x - (callMsg.labelPlacement.midX - labelObs.box.width / 2)) < 1, "label box x must track labelPlacement.midX");
  assert.ok(Math.abs(labelObs.box.y - (callMsg.labelPlacement.aboveY - labelObs.box.height / 2)) < 1, "label box y must track labelPlacement.aboveY");

  // Verify StageRail curve obstacles derive from final curve bounds
  const stagerailObs = scene.overlayObstacles.filter((o) => o.id.startsWith("stagerail:"));
  assert.ok(stagerailObs.length > 0, "connected StageRail curves must be obstacles");
  for (const obs of stagerailObs) {
    const curveId = obs.id.slice(10);
    const curve = scene.stageRail.curves.find((c) => c.id === curveId);
    assert.ok(curve, `stagerail:${curveId} must correspond to a connected curve`);
    const minX = Math.min(curve.x1, curve.x2);
    const maxX = Math.max(curve.x1, curve.x2);
    const minY = Math.min(curve.y1, curve.y2);
    const maxY = Math.max(curve.y1, curve.y2);
    assert.ok(obs.box.x <= minX + 1 && obs.box.x + obs.box.width >= maxX - 1, "stagerail obstacle box must span final curve x bounds");
    assert.ok(obs.box.y <= minY + 1 && obs.box.y + obs.box.height >= maxY - 1, "stagerail obstacle box must span final curve y bounds");
  }

  // Verify container frames are not obstacles
  const kinds = new Set(scene.overlayObstacles.map((o) => o.kind));
  assert.ok(!kinds.has("frame"), "container frames must not be obstacles");
});

test("unmatched interface target yields no expansion", async () => {
  const { layoutSceneFromSequence } = await import("../../../../../src/Diagram/geometry/layout/fromGraph.ts");
  const { expandInterfaceInScene } = await import("../../../../../src/Diagram/geometry/layout/expandInterfaceInScene.ts");
  const scene = layoutSceneFromSequence({
    actors: [
      { name: "Client", kind: "module", envName: "UI ENV", collapsed: false, isHuman: false },
    ],
    environmentOrder: ["UI ENV"],
    rows: [],
  }, { moduleToEnv: { Client: "UI ENV" }, active: new Set(["Plan"]), collapsedActors: new Set(), stages: ["Plan"], tabGroups: [], activeTabs: new Set(), exportNames: new Set(), collapsedStubs: {}, awaitSpans: [], stayEdges: [], executionTree: null, messageMorphKeys: [] });

  const result = expandInterfaceInScene(scene, { envName: "Backend ENV", domain: "Backend", interface: "submit" }, { steps: [], segmentation: { ok: true, groups: [] }, membership: { messageIds: [], stepMessageIds: {} } });
  assert.equal(result, null, "unmatched target must return null");
});

test("selfLoop message label obstacle matches renderer start-anchored geometry", async () => {
  const { projectScene } = await import("../../../../../src/Diagram/geometry/projectScene.ts");
  const result = projectScene({
    stages: ["Plan"],
    openStages: ["Plan"],
    sequenceModel: {
      actors: [
        { name: "Worker", kind: "module", envName: "Service ENV", collapsed: false, isHuman: false },
      ],
      environmentOrder: ["Service ENV"],
      rows: [
        { kind: "message", message: { id: "selfloop-1", from: "Worker", to: "Worker", label: "event start()", dashed: false, role: "call", selfLoop: true } },
      ],
    },
    moduleToEnv: { Worker: "Service ENV" },
    collapsedStubs: {},
    exportNames: [],
    tabGroups: [],
  });
  const scene = result.scene;
  const worker = scene.actors.find(a => a.id === "Worker");
  assert.ok(worker, "Worker actor must exist");
  const msg = scene.messages.find(m => m.id === "selfloop-1");
  assert.ok(msg && msg.selfLoop, "selfLoop message must exist");
  const obs = scene.overlayObstacles.find(o => o.id === "label:selfloop-1");
  assert.ok(obs, "selfloop-1 label obstacle must exist");
  // Renderer uses: x = actor.centerX + 22, y = msg.y + 1 (middle baseline)
  assert.ok(Math.abs(obs.box.x - (worker.centerX + 22)) < 1, "selfloop label x must be actor.centerX + 22");
  assert.ok(Math.abs(obs.box.y + obs.box.height / 2 - (msg.y + 1)) < 1, "selfloop label y must be centered on msg.y + 1");
});

test("StageRail curve bounding box accumulates max across all control points", () => {
  // Adversarial control points: large Y first, then smaller Y, endpoints don't cover max
  const scene = {
    actors: [],
    notes: [],
    decisions: [],
    activations: [],
    messages: [],
    stageRail: {
      curves: [{
        id: "test-curve",
        socketId: "sock-1",
        kind: "out",
        x1: 100, y1: 100,
        x2: 100, y2: 200,
        points: [
          { x: 100, y: 150 },
          { x: 100, y: 300 }, // large Y appears after smaller
          { x: 100, y: 180 }, // smaller Y after larger
        ],
      }],
    },
  };
  retainOverlayGeometry(scene);
  const obs = scene.overlayObstacles.find(o => o.id === "stagerail:test-curve");
  assert.ok(obs, "stagerail obstacle must exist");
  // Bounding box must include max Y (300) and all endpoints
  assert.ok(obs.box.y <= 100, "box must include start Y");
  assert.ok(obs.box.y + obs.box.height >= 300, "box must include max control point Y (300)");
  assert.ok(obs.box.y + obs.box.height >= 200, "box must include end Y");
});

test("non-module actor interface note cannot be expanded", async () => {
  const { layoutSceneFromSequence } = await import("../../../../../src/Diagram/geometry/layout/fromGraph.ts");
  const { expandInterfaceInScene } = await import("../../../../../src/Diagram/geometry/layout/expandInterfaceInScene.ts");
  const scene = layoutSceneFromSequence({
    actors: [
      { name: "Client", kind: "module", envName: "UI ENV", collapsed: false, isHuman: false },
      { name: "Gateway", kind: "port", envName: "Backend ENV", collapsed: false, isHuman: false },
    ],
    environmentOrder: ["UI ENV", "Backend ENV"],
    rows: [
      { kind: "note", note: { id: "iface-port", role: "interface", text: "interface proxy()", actors: ["Gateway"], interfaceTarget: { envName: "Backend ENV", domain: "Gateway", interface: "proxy" } } },
    ],
  }, { moduleToEnv: { Client: "UI ENV", Gateway: "Backend ENV" }, active: new Set(["Plan"]), collapsedActors: new Set(), stages: ["Plan"], tabGroups: [], activeTabs: new Set(), exportNames: new Set(), collapsedStubs: {}, awaitSpans: [], stayEdges: [], executionTree: null, messageMorphKeys: [] });

  const result = expandInterfaceInScene(scene, { envName: "Backend ENV", domain: "Gateway", interface: "proxy" }, { steps: [], segmentation: { ok: true, groups: [] }, membership: { messageIds: [], stepMessageIds: {} } });
  assert.equal(result, null, "port actor interface note must not be expandable");
  assert.equal(scene.notes.filter((n) => n.expand).length, 0, "no notes should have expansion");
});

test("StageRail sockets preserve exact domain/interface identity across same-short-name ports", async () => {
  const { projectScene } = await import("../../../../../src/Diagram/geometry/projectScene.ts");
  const result = projectScene({
    stages: ["Plan"],
    openStages: ["Plan"],
    sequenceModel: {
      actors: [
        { name: "Client", kind: "module", envName: "UI ENV", collapsed: false, isHuman: false },
        { name: "Service", kind: "module", envName: "Backend ENV", collapsed: false, isHuman: false },
        { name: "Worker", kind: "module", envName: "Service ENV", collapsed: false, isHuman: false },
      ],
      environmentOrder: ["UI ENV", "Backend ENV", "Service ENV"],
      rows: [
        { kind: "note", note: { id: "iface-1", role: "interface", text: "interface submit()", actors: ["Service"], interfaceTarget: { envName: "Backend ENV", domain: "Backend", interface: "submit" } } },
        { kind: "note", note: { id: "iface-2", role: "interface", text: "interface submit()", actors: ["Worker"], interfaceTarget: { envName: "Service ENV", domain: "Worker", interface: "submit" } } },
      ],
    },
    moduleToEnv: { Client: "UI ENV", Service: "Backend ENV", Worker: "Service ENV" },
    collapsedStubs: {},
    exportNames: [],
    tabGroups: [],
    stageIO: {
      stage: "Plan",
      inputs: [
        { domain: "Backend", interface: "submit", anchor: { kind: "interface", id: "iface-1" } },
        { domain: "Worker", interface: "submit", anchor: { kind: "interface", id: "iface-2" } },
      ],
      outputs: [
        { domain: "Backend", interface: "done" },
        { domain: "Worker", interface: "done" },
      ],
    },
  });
  const scene = result.scene;
  const rail = scene.stageRail;
  assert.ok(rail, "stage rail must exist");
  // Inputs: two same-short-name ports from different Domains
  assert.equal(rail.inputs.length, 2, "both inputs must be present");
  assert.equal(rail.inputs[0].label, "submit", "input label remains short-name-only");
  assert.equal(rail.inputs[0].interface, "submit", "input interface field must match");
  assert.equal(rail.inputs[0].domain, "Backend", "first input domain must be Backend");
  assert.equal(rail.inputs[1].label, "submit", "second input label also short name");
  assert.equal(rail.inputs[1].interface, "submit", "second input interface field matches");
  assert.equal(rail.inputs[1].domain, "Worker", "second input domain must be Worker");
  // Outputs: two same-short-name unanchored ports from different Domains
  assert.equal(rail.outputs.length, 2, "both outputs must be present");
  assert.equal(rail.outputs[0].label, "done", "output label remains short-name-only");
  assert.equal(rail.outputs[0].interface, "done", "output interface field must match");
  assert.equal(rail.outputs[0].domain, "Backend", "first output domain must be Backend");
  assert.equal(rail.outputs[1].label, "done", "second output label also short name");
  assert.equal(rail.outputs[1].interface, "done", "second output interface field matches");
  assert.equal(rail.outputs[1].domain, "Worker", "second output domain must be Worker");
});
