import test from "node:test";
import assert from "node:assert/strict";
import {
  stageRailPortOrder,
  stageRailPortOrderByIdentity,
  resolveStageMapTarget,
  resolveExitTarget,
} from "../../../src/Diagram/stageMapModel.ts";
import { diagramPortOrderReducer } from "../../../src/Diagram/ControlFlowPanel.tsx";

test("stageRailPortOrderByIdentity derives semantic identity from sockets", () => {
  const scene = {
    stageRail: {
      stage: "Plan",
      inputs: [
        { id: "in-1", label: "Plan", kind: "in", domain: "Agent", interface: "plan" },
        { id: "in-2", label: "updateWorkspace", kind: "in", domain: "Context", interface: "updateWorkspace" },
      ],
      outputs: [
        { id: "out-1", label: "Build", kind: "out", domain: "Compiler", interface: "compileFlow", condition: "" },
        { id: "out-2", label: "Start", kind: "out", domain: "Agent", interface: "start", condition: "retry" },
      ],
    },
  };
  const identity = stageRailPortOrderByIdentity(scene);
  assert.equal(identity.stage, "Plan");
  assert.deepEqual(identity.inputs, [
    { domain: "Agent", interface: "plan" },
    { domain: "Context", interface: "updateWorkspace" },
  ]);
  assert.deepEqual(identity.outputs, [
    { domain: "Compiler", interface: "compileFlow", condition: "" },
    { domain: "Agent", interface: "start", condition: "retry" },
  ]);
});

test("stageRailPortOrderByIdentity returns null when no rail", () => {
  assert.equal(stageRailPortOrderByIdentity({ stageRail: null }), null);
  assert.equal(stageRailPortOrderByIdentity({}), null);
});

test("same short-name interfaces across Domains are distinguishable by identity", () => {
  const scene = {
    stageRail: {
      stage: "Build",
      inputs: [
        { id: "in-a", label: "run", kind: "in", domain: "Agent", interface: "run" },
        { id: "in-b", label: "run", kind: "in", domain: "Compiler", interface: "run" },
      ],
      outputs: [],
    },
  };
  const identity = stageRailPortOrderByIdentity(scene);
  const legacy = stageRailPortOrder(scene);
  // Legacy labels are ambiguous (both "run")
  assert.deepEqual(legacy.inputs, ["run", "run"]);
  // Identity disambiguates by domain
  assert.deepEqual(identity.inputs, [
    { domain: "Agent", interface: "run" },
    { domain: "Compiler", interface: "run" },
  ]);
});

test("stageRailPortOrderByIdentity preserves condition on outputs", () => {
  const scene = {
    stageRail: {
      stage: "Start",
      inputs: [],
      outputs: [
        { id: "o1", label: "updateWorkspace", kind: "out", domain: "Context", interface: "updateWorkspace", condition: "" },
        { id: "o2", label: "Plan", kind: "out", domain: "Agent", interface: "plan", condition: "needs plan" },
      ],
    },
  };
  const identity = stageRailPortOrderByIdentity(scene);
  assert.equal(identity.outputs[0].condition, "");
  assert.equal(identity.outputs[1].condition, "needs plan");
});

test("requestStageMap sends identity order when provided", async () => {
  let capturedRequest = null;
  global.fetch = async (url, opts) => {
    capturedRequest = JSON.parse(opts.body);
    return {
      ok: true,
      json: async () => ({
        modelVersion: 4,
        stages: ["Plan"],
        parentStage: null,
        topology: {
          navigation: {},
          ids: { nodes: { Plan: "n-plan" }, inputs: {}, outputs: {} },
          stages: ["Plan"],
          stageIns: {},
          exitsByStage: {},
          stageOuts: {},
          links: [],
          inputKinds: {},
          stageInContracts: {},
        },
        parentTopology: null,
        tabGroups: [],
        controlPortOrder: null,
        controlPortOrderByIdentity: null,
      }),
    };
  };
  const { requestStageMap } = await import("../../../src/Diagram/stageMapModel.ts");
  const identityOrder = {
    stage: "Plan",
    inputs: [{ domain: "Agent", interface: "plan" }],
    outputs: [{ domain: "Compiler", interface: "compileFlow", condition: "" }],
  };
  const controller = new AbortController();
  await requestStageMap("test", ["Plan"], null, null, controller.signal, identityOrder);
  assert.ok(capturedRequest.controlPortOrderByIdentity);
  assert.equal(capturedRequest.controlPortOrder, undefined);
  assert.equal(capturedRequest.controlPortOrderByIdentity.stage, "Plan");
  delete global.fetch;
});

test("requestStageMap consumes echoed identity order via geometry", async () => {
  global.fetch = async (url, opts) => {
    return {
      ok: true,
      json: async () => ({
        modelVersion: 4,
        stages: ["Plan"],
        parentStage: null,
        topology: {
          navigation: {},
          ids: {
            nodes: { Plan: "n-plan" },
            inputs: { '["Plan","A.first"]': "p-a-first", '["Plan","B.second"]': "p-b-second" },
            outputs: {}
          },
          stages: ["Plan"],
          stageIns: { Plan: ["A.first", "B.second"] },
          exitsByStage: {},
          stageOuts: {},
          links: [],
          inputKinds: {},
          stageInContracts: {
            Plan: [
              { eventLabel: "A.first", domain: "A", interface: "first" },
              { eventLabel: "B.second", domain: "B", interface: "second" }
            ]
          }
        },
        parentTopology: null,
        tabGroups: [],
        controlPortOrder: null,
        controlPortOrderByIdentity: {
          stage: "Plan",
          inputs: [{ domain: "B", interface: "second" }, { domain: "A", interface: "first" }],
          outputs: []
        }
      }),
    };
  };
  const { requestStageMap } = await import("../../../src/Diagram/stageMapModel.ts");
  const controller = new AbortController();
  const layout = await requestStageMap("test", ["Plan"], null, null, controller.signal);
  const ports = layout.ports.filter(p => p.stage === "Plan");
  assert.equal(ports.length, 2);
  // Identity order consumed via geometry
  assert.equal(ports[0].eventLabel, "B.second");
  assert.equal(ports[1].eventLabel, "A.first");
  delete global.fetch;
});

test("requestStageMap applies production inputKinds by port ID", async () => {
  global.fetch = async (url, opts) => {
    return {
      ok: true,
      json: async () => ({
        modelVersion: 4,
        stages: ["Update"],
        parentStage: null,
        topology: {
          navigation: {},
          ids: {
            nodes: { Update: "n-update" },
            inputs: { '["Update","updateWorkspace"]': "p-update" },
            outputs: {}
          },
          stages: ["Update"],
          stageIns: { Update: ["updateWorkspace"] },
          exitsByStage: {},
          stageOuts: {},
          links: [],
          inputKinds: { "p-update": "scope" },
          stageInContracts: {
            Update: [{ eventLabel: "updateWorkspace", domain: "Context", interface: "updateWorkspace" }]
          }
        },
        parentTopology: null,
        tabGroups: [],
        controlPortOrder: null,
        controlPortOrderByIdentity: null,
      }),
    };
  };
  const { requestStageMap } = await import("../../../src/Diagram/stageMapModel.ts");
  const controller = new AbortController();
  const layout = await requestStageMap("test", ["Update"], null, null, controller.signal);
  const ports = layout.ports.filter(p => p.stage === "Update");
  assert.equal(ports.length, 1);
  assert.equal(ports[0].rootKind, "scope");
  delete global.fetch;
});

test("requestStageMap builds unique exact exit navigation from stageOuts", async () => {
  global.fetch = async (url, opts) => {
    return {
      ok: true,
      json: async () => ({
        modelVersion: 4,
        stages: ["Plan", "Build"],
        parentStage: null,
        topology: {
          navigation: {},
          ids: {
            nodes: { Plan: "n-plan", Build: "n-build" },
            inputs: { '["Build","build"]': "p-build" },
            outputs: { '["Plan","build",""]': "o-plan-build" }
          },
          stages: ["Plan", "Build"],
          stageIns: { Build: ["build"] },
          exitsByStage: { Plan: ["build"] },
          stageOuts: {
            Plan: [{ eventLabel: "build", condition: "", switchExpression: "", domain: "Compiler", interface: "compileFlow" }]
          },
          links: [{ fromStage: "Plan", toStage: "Build", eventLabel: "build", condition: "", switchExpression: "", edgeId: "l-1" }],
          inputKinds: {},
          stageInContracts: { Build: [{ eventLabel: "build", domain: "Compiler", interface: "compileFlow" }] }
        },
        parentTopology: null,
        tabGroups: [],
        controlPortOrder: null,
        controlPortOrderByIdentity: null,
      }),
    };
  };
  const { requestStageMap } = await import("../../../src/Diagram/stageMapModel.ts");
  const controller = new AbortController();
  const layout = await requestStageMap("test", ["Plan", "Build"], null, null, controller.signal);
  // Unique exact exit has navigation target keyed by canonical output ID
  assert.ok(layout.exitNavigation["o-plan-build"]);
  assert.equal(layout.exitNavigation["o-plan-build"].domain, "Compiler");
  assert.equal(layout.exitNavigation["o-plan-build"].interface, "compileFlow");
  delete global.fetch;
});

test("requestStageMap omits exit navigation for ambiguous output identity", async () => {
  global.fetch = async (url, opts) => {
    return {
      ok: true,
      json: async () => ({
        modelVersion: 4,
        stages: ["Plan"],
        parentStage: null,
        topology: {
          navigation: {},
          ids: {
            nodes: { Plan: "n-plan" },
            inputs: {},
            outputs: { '["Plan","build",""]': "o1" }
          },
          stages: ["Plan"],
          stageIns: {},
          exitsByStage: { Plan: ["build"] },
          stageOuts: {
            Plan: [
              { eventLabel: "build", condition: "", switchExpression: "", domain: "A", interface: "first" },
              { eventLabel: "build", condition: "", switchExpression: "", domain: "B", interface: "second" }
            ]
          },
          links: [],
          inputKinds: {},
          stageInContracts: {}
        },
        parentTopology: null,
        tabGroups: [],
        controlPortOrder: null,
        controlPortOrderByIdentity: null,
      }),
    };
  };
  const { requestStageMap } = await import("../../../src/Diagram/stageMapModel.ts");
  const controller = new AbortController();
  const layout = await requestStageMap("test", ["Plan"], null, null, controller.signal);
  // Ambiguous: two outputs with same event label, no exact unique match
  assert.equal(layout.exitNavigation["o1"], undefined);
  delete global.fetch;
});

test("requestStageMap sends legacy order when identity not provided", async () => {
  let capturedRequest = null;
  global.fetch = async (url, opts) => {
    capturedRequest = JSON.parse(opts.body);
    return {
      ok: true,
      json: async () => ({
        modelVersion: 4,
        stages: ["Plan"],
        parentStage: null,
        topology: {
          navigation: {},
          ids: { nodes: { Plan: "n-plan" }, inputs: {}, outputs: {} },
          stages: ["Plan"],
          stageIns: {},
          exitsByStage: {},
          stageOuts: {},
          links: [],
          inputKinds: {},
          stageInContracts: {},
        },
        parentTopology: null,
        tabGroups: [],
        controlPortOrder: null,
        controlPortOrderByIdentity: null,
      }),
    };
  };
  const { requestStageMap } = await import("../../../src/Diagram/stageMapModel.ts");
  const legacyOrder = {
    stage: "Plan",
    inputs: ["Plan"],
    outputs: [{ eventLabel: "Build", condition: "" }],
  };
  const controller = new AbortController();
  await requestStageMap("test", ["Plan"], null, legacyOrder, controller.signal);
  assert.equal(capturedRequest.controlPortOrderByIdentity, undefined);
  assert.ok(capturedRequest.controlPortOrder);
  assert.equal(capturedRequest.controlPortOrder.stage, "Plan");
  delete global.fetch;
});

test("requestStageMap prefers identity over legacy when both provided", async () => {
  let capturedRequest = null;
  global.fetch = async (url, opts) => {
    capturedRequest = JSON.parse(opts.body);
    return {
      ok: true,
      json: async () => ({
        modelVersion: 4,
        stages: ["Plan"],
        parentStage: null,
        topology: {
          navigation: {},
          ids: { nodes: { Plan: "n-plan" }, inputs: {}, outputs: {} },
          stages: ["Plan"],
          stageIns: {},
          exitsByStage: {},
          stageOuts: {},
          links: [],
          inputKinds: {},
          stageInContracts: {},
        },
        parentTopology: null,
        tabGroups: [],
        controlPortOrder: null,
        controlPortOrderByIdentity: null,
      }),
    };
  };
  const { requestStageMap } = await import("../../../src/Diagram/stageMapModel.ts");
  const legacyOrder = { stage: "Plan", inputs: ["Plan"], outputs: [] };
  const identityOrder = { stage: "Plan", inputs: [{ domain: "Agent", interface: "plan" }], outputs: [] };
  const controller = new AbortController();
  await requestStageMap("test", ["Plan"], null, legacyOrder, controller.signal, identityOrder);
  assert.ok(capturedRequest.controlPortOrderByIdentity);
  assert.equal(capturedRequest.controlPortOrder, undefined);
  delete global.fetch;
});

test("edge click resolves destination port navigation from exact toPortId", async () => {
  global.fetch = async (url, opts) => {
    return {
      ok: true,
      json: async () => ({
        modelVersion: 4,
        stages: ["Plan", "Build"],
        parentStage: null,
        topology: {
          navigation: {
            "p-build": { domain: "Compiler", interface: "compileFlow", tabId: "tab-build" }
          },
          ids: {
            nodes: { Plan: "n-plan", Build: "n-build" },
            inputs: { '["Build","build"]': "p-build" },
            outputs: { '["Plan","build",""]': "o-plan-build" }
          },
          stages: ["Plan", "Build"],
          stageIns: { Build: ["build"] },
          exitsByStage: { Plan: ["build"] },
          stageOuts: {
            Plan: [{ eventLabel: "build", condition: "", switchExpression: "", domain: "Compiler", interface: "compileFlow" }]
          },
          links: [{ fromStage: "Plan", toStage: "Build", eventLabel: "build", condition: "", switchExpression: "", edgeId: "l-1" }],
          inputKinds: {},
          stageInContracts: { Build: [{ eventLabel: "build", domain: "Compiler", interface: "compileFlow" }] }
        },
        parentTopology: null,
        tabGroups: [],
        controlPortOrder: null,
        controlPortOrderByIdentity: null,
      }),
    };
  };
  const { requestStageMap } = await import("../../../src/Diagram/stageMapModel.ts");
  const controller = new AbortController();
  const layout = await requestStageMap("test", ["Plan", "Build"], null, null, controller.signal);
  // Edge click uses exact toPortId to resolve navigation via shared resolver
  const edge = layout.edges.find(e => e.targetStage === "Build");
  assert.ok(edge);
  const target = resolveStageMapTarget(layout, edge.toPortId);
  assert.ok(target);
  assert.equal(target.domain, "Compiler");
  assert.equal(target.interface, "compileFlow");
  assert.equal(target.tabId, "tab-build");
  delete global.fetch;
});

test("parent port click resolves compiled navigation by port ID", async () => {
  global.fetch = async (url, opts) => {
    // Single request with parentStage set - child response includes parentTopology
    return {
      ok: true,
      json: async () => ({
        modelVersion: 4,
        stages: ["Plan"],
        parentStage: "Update",
        topology: {
          navigation: {},
          ids: { nodes: { Plan: "n-plan" }, inputs: {}, outputs: {} },
          stages: ["Plan"],
          stageIns: {},
          exitsByStage: {},
          stageOuts: {},
          links: [],
          inputKinds: {},
          stageInContracts: {},
        },
        parentTopology: {
          navigation: {
            "p-update": { domain: "Context", interface: "updateWorkspace", tabId: "tab-update" }
          },
          ids: {
            nodes: { Update: "n-update" },
            inputs: { '["Update","updateWorkspace"]': "p-update" },
            outputs: { '["Update","done",""]': "o-update-done" }
          },
          stages: ["Update"],
          stageIns: { Update: ["updateWorkspace"] },
          exitsByStage: { Update: ["done"] },
          stageOuts: {
            Update: [{ eventLabel: "done", condition: "", switchExpression: "", domain: "Agent", interface: "plan" }]
          },
          links: [],
          inputKinds: {},
          stageInContracts: { Update: [{ eventLabel: "updateWorkspace", domain: "Context", interface: "updateWorkspace" }] }
        },
        tabGroups: [],
        controlPortOrder: null,
        controlPortOrderByIdentity: null,
      }),
    };
  };
  const { requestStageMap } = await import("../../../src/Diagram/stageMapModel.ts");
  const controller = new AbortController();
  const layout = await requestStageMap("test", ["Plan"], "Update", null, controller.signal);
  // Parent port navigation is compiled by port ID via shared resolver
  assert.ok(layout.parentLayout);
  const parentPort = layout.parentLayout.ports.find(p => p.id === "p-update");
  assert.ok(parentPort);
  assert.equal(parentPort.id, "p-update"); // Verify ID is present for SVG rendering
  const target = resolveStageMapTarget(layout, "p-update", layout.parentLayout);
  assert.ok(target);
  assert.equal(target.domain, "Context");
  assert.equal(target.interface, "updateWorkspace");
  assert.equal(target.tabId, "tab-update");

  // Verify parent exit has ID for SVG rendering
  const parentExit = layout.parentLayout.exits.find(e => e.id === "o-update-done");
  assert.ok(parentExit);
  assert.equal(parentExit.id, "o-update-done");

  // Verify parent exit navigation via shared resolver
  const exitTarget = resolveExitTarget(layout.parentExitNavigation, "o-update-done");
  assert.ok(exitTarget);
  assert.equal(exitTarget.domain, "Agent");
  assert.equal(exitTarget.interface, "plan");
  delete global.fetch;
});

test("exit click resolves unique exact exit navigation via shared resolver", async () => {
  global.fetch = async (url, opts) => {
    return {
      ok: true,
      json: async () => ({
        modelVersion: 4,
        stages: ["Plan", "Build"],
        parentStage: null,
        topology: {
          navigation: {},
          ids: {
            nodes: { Plan: "n-plan", Build: "n-build" },
            inputs: { '["Build","build"]': "p-build" },
            outputs: { '["Plan","build",""]': "o-plan-build" }
          },
          stages: ["Plan", "Build"],
          stageIns: { Build: ["build"] },
          exitsByStage: { Plan: ["build"] },
          stageOuts: {
            Plan: [{ eventLabel: "build", condition: "", switchExpression: "", domain: "Compiler", interface: "compileFlow" }]
          },
          links: [{ fromStage: "Plan", toStage: "Build", eventLabel: "build", condition: "", switchExpression: "", edgeId: "l-1" }],
          inputKinds: {},
          stageInContracts: { Build: [{ eventLabel: "build", domain: "Compiler", interface: "compileFlow" }] }
        },
        parentTopology: null,
        tabGroups: [],
        controlPortOrder: null,
        controlPortOrderByIdentity: null,
      }),
    };
  };
  const { requestStageMap } = await import("../../../src/Diagram/stageMapModel.ts");
  const controller = new AbortController();
  const layout = await requestStageMap("test", ["Plan", "Build"], null, null, controller.signal);
  // Exit click uses stable canonical exit ID to resolve unique exact navigation
  const target = resolveExitTarget(layout.exitNavigation, "o-plan-build");
  assert.ok(target);
  assert.equal(target.domain, "Compiler");
  assert.equal(target.interface, "compileFlow");
  delete global.fetch;
});

test("framed parent SVG renders compiled port/exit IDs and resolves via production resolvers", async () => {
  global.fetch = async (url, opts) => {
    return {
      ok: true,
      json: async () => ({
        modelVersion: 4,
        stages: ["Plan"],
        parentStage: "Update",
        topology: {
          navigation: {},
          ids: { nodes: { Plan: "n-plan" }, inputs: {}, outputs: {} },
          stages: ["Plan"],
          stageIns: {},
          exitsByStage: {},
          stageOuts: {},
          links: [],
          inputKinds: {},
          stageInContracts: {},
        },
        parentTopology: {
          navigation: {
            "p-update": { domain: "Context", interface: "updateWorkspace", tabId: "tab-update" },
          },
          ids: {
            nodes: { Update: "n-update" },
            inputs: { '["Update","updateWorkspace"]': "p-update" },
            outputs: { '["Update","done",""]': "o-update-done" }
          },
          stages: ["Update"],
          stageIns: { Update: ["updateWorkspace"] },
          exitsByStage: { Update: ["done"] },
          stageOuts: {
            Update: [{ eventLabel: "done", condition: "", switchExpression: "", domain: "Agent", interface: "plan" }]
          },
          links: [],
          inputKinds: {},
          stageInContracts: { Update: [{ eventLabel: "updateWorkspace", domain: "Context", interface: "updateWorkspace" }] }
        },
        tabGroups: [],
        controlPortOrder: null,
        controlPortOrderByIdentity: null,
      }),
    };
  };
  const { requestStageMap } = await import("../../../src/Diagram/stageMapModel.ts");
  const { renderSvg } = await import("../../../src/Diagram/StageMap.tsx");
  const controller = new AbortController();
  const layout = await requestStageMap("test", ["Plan"], "Update", null, controller.signal);
  assert.ok(layout.parentLayout);

  // Build production SVG
  const svg = renderSvg(layout, null, "", {});

  // Assert parent port has compiled data-port-id in actual markup
  assert.ok(svg.includes('data-port-id="p-update"'));

  // Assert parent exit has compiled data-exit-id and exact condition in actual markup
  assert.ok(svg.includes('data-exit-id="o-update-done"'));
  assert.ok(svg.includes('data-condition=""'));
  assert.ok(svg.includes('class="stage-map-exit"'));

  // Resolve via production parent resolvers
  const portTarget = resolveStageMapTarget(layout, "p-update", layout.parentLayout);
  assert.ok(portTarget);
  assert.equal(portTarget.domain, "Context");
  assert.equal(portTarget.interface, "updateWorkspace");

  const exitTarget = resolveExitTarget(layout.parentExitNavigation, "o-update-done");
  assert.ok(exitTarget);
  assert.equal(exitTarget.domain, "Agent");
  assert.equal(exitTarget.interface, "plan");

  delete global.fetch;
});

test("diagramPortOrderReducer maintains mutual exclusion, ignores stale actions, handles project switch", () => {
  let state = { projectName: "p1", order: null, orderByIdentity: null };
  const order1 = { stage: "Plan", inputs: ["Plan"], outputs: [] };
  const identity1 = { stage: "Plan", inputs: [{ domain: "Agent", interface: "plan" }], outputs: [] };
  const order2 = { stage: "Build", inputs: ["Build"], outputs: [] };

  // Set legacy order for p1
  state = diagramPortOrderReducer(state, { type: "SET_ORDER", projectName: "p1", order: order1 });
  assert.ok(state.order);
  assert.equal(state.orderByIdentity, null);

  // Set identity order clears legacy
  state = diagramPortOrderReducer(state, { type: "SET_IDENTITY_ORDER", projectName: "p1", order: identity1 });
  assert.ok(state.orderByIdentity);
  assert.equal(state.order, null);

  // Project switch via SET_PROJECT action: discards stale order
  state = diagramPortOrderReducer(state, { type: "SET_PROJECT", projectName: "p2" });
  assert.equal(state.projectName, "p2");
  assert.equal(state.order, null);
  assert.equal(state.orderByIdentity, null);

  // Stale p1 action ignored
  state = diagramPortOrderReducer(state, { type: "SET_ORDER", projectName: "p1", order: order2 });
  assert.equal(state.projectName, "p2");
  assert.equal(state.order, null);
  assert.equal(state.orderByIdentity, null);

  // Current project action applies
  state = diagramPortOrderReducer(state, { type: "SET_ORDER", projectName: "p2", order: order2 });
  assert.ok(state.order);
  assert.equal(state.order.stage, "Build");

  // Switch back to p1: does not revive p1 stale order
  state = diagramPortOrderReducer(state, { type: "SET_PROJECT", projectName: "p1" });
  assert.equal(state.projectName, "p1");
  assert.equal(state.order, null);
  assert.equal(state.orderByIdentity, null);

  // Null clears both
  state = diagramPortOrderReducer(state, { type: "SET_ORDER", projectName: "p1", order: null });
  assert.equal(state.order, null);
  assert.equal(state.orderByIdentity, null);

  state = diagramPortOrderReducer(state, { type: "SET_IDENTITY_ORDER", projectName: "p1", order: null });
  assert.equal(state.order, null);
  assert.equal(state.orderByIdentity, null);
});