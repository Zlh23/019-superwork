import test from "node:test";
import assert from "node:assert/strict";
import { revealAnnotation } from "../../../src/Context/model.ts";

/**
 * Stale refresh tests: verify that revealAnnotation correctly refreshes
 * the project snapshot when the source revision is stale, and uses the
 * NEW snapshot for resolution.
 */

// Old snapshot: sourceFile maps to "OldDomain" via interface step
const oldProject = {
  name: "demo",
  source: "old-source",
  hasFlow: true,
  errors: [],
  warnings: [],
  ir: {
    hasFlow: true,
    stages: ["OldStage"],
    tabGroups: [{ stage: "OldStage", tabs: [{ id: "tab-old", label: "Old Method", anchorDomain: "OldDomain" }] }],
    handlerGroups: [],
    envs: [{ name: "UI ENV" }],
    moduleEnv: {},
    stageParents: {},
  },
  projectDoc: null,
  environments: [{
    name: "UI ENV",
    parts: {
      domains: [{
        name: "OldDomain",
        interfaces: [{ sig: "oldMethod()", steps: [{ sourceFile: "src/start.ts" }] }],
        documents: [{
          id: "old-doc",
          title: "Old Doc",
          path: "old.md",
          implementedInterfaces: ["oldMethod()"],
        }],
      }],
    },
  }],
};

// New snapshot: same sourceFile maps to "NewDomain" via interface step
const newProject = {
  name: "demo",
  source: "new-source",
  hasFlow: true,
  errors: [],
  warnings: [],
  ir: {
    hasFlow: true,
    stages: ["NewStage"],
    tabGroups: [{ stage: "NewStage", tabs: [{ id: "tab-new", label: "New Method", anchorDomain: "NewDomain" }] }],
    handlerGroups: [],
    envs: [{ name: "UI ENV" }],
    moduleEnv: {},
    stageParents: {},
  },
  projectDoc: null,
  environments: [{
    name: "UI ENV",
    parts: {
      domains: [{
        name: "NewDomain",
        interfaces: [{ sig: "newMethod()", steps: [{ sourceFile: "src/start.ts" }] }],
        documents: [{
          id: "new-doc",
          title: "New Doc",
          path: "new.md",
          implementedInterfaces: ["newMethod()"],
        }],
      }],
    },
  }],
};

const sourceTarget = {
  project: "demo",
  sourceRevision: "new-rev-123",
  sourceFile: "src/start.ts",
  annotationKey: "start-workspace",
};

const annotation = {
  annotationKey: "start-workspace",
  documentTarget: { sourceFile: "src/start.ts" },
};

test("stale-refresh: resolves using NEW snapshot after refresh", async () => {
  let generation = 0;
  let callCount = 0;

  const deps = {
    currentProject: oldProject,
    readAnnotationView: async (project) => {
      callCount++;
      if (callCount === 1) {
        // First call: stale revision (triggers refresh)
        return { sourceRevision: "stale-rev", annotations: [annotation] };
      }
      // Second call after refresh: fresh revision
      return { sourceRevision: "new-rev-123", annotations: [annotation] };
    },
    refreshProjectSnapshot: async (project) => {
      generation++;
      return newProject;
    },
    getGeneration: () => generation,
    isSelectedProject: (project) => true,
  };

  const navigation = await revealAnnotation(sourceTarget, deps);

  // Must resolve using NEW snapshot (NewDomain), not old (OldDomain)
  // If helper used oldProject, domain would be "OldDomain"
  assert.notEqual(navigation, null, "navigation should succeed after refresh");
  assert.equal(navigation.focus?.envName, "UI ENV");
  assert.equal(navigation.focus?.domain, "NewDomain", "must use new snapshot's domain, not old");
  assert.equal(navigation.focus?.interface, "newMethod()", "must resolve to new interface");
  assert.equal(navigation.stage, "NewStage", "must resolve to new stage");
  assert.equal(navigation.stageTabId, "tab-new", "must resolve to new tab");

  // Verify the helper actually refreshed: readAnnotationView called twice, snapshot refreshed once
  assert.equal(callCount, 2, "should have read annotation view twice (stale check + post-refresh)");
  assert.equal(generation, 1, "should have refreshed snapshot once");
});

test("stale-refresh: rejects when project changes during refresh", async () => {
  let generation = 0;
  let selected = "demo";

  const deps = {
    currentProject: oldProject,
    readAnnotationView: async (project) => {
      return { sourceRevision: "stale-rev", annotations: [annotation] };
    },
    refreshProjectSnapshot: async (project) => {
      generation++;
      // Simulate external project switch during refresh
      selected = "other-project";
      return { ...oldProject, name: "other-project", source: "new-source" };
    },
    getGeneration: () => generation,
    isSelectedProject: (project) => selected === project,
  };

  const navigation = await revealAnnotation(sourceTarget, deps);

  // Should fail because project changed during refresh
  assert.equal(navigation, null, "navigation should fail when project changes during refresh");
});