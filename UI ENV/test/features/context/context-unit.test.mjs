import test from "node:test";
import assert from "node:assert/strict";
import { resolveDocumentNavigation } from "../../../src/Context/documentNavigation.ts";
import { resolveAnnotationNavigation, matchAnnotation } from "../../../src/Context/model.ts";
import {
  sanitizeViewState,
  defaultViewForIr,
  usesStageDirectory,
  viewStorageKey,
  readPersistedView,
  writePersistedView,
  resolveViewOnAccept,
} from "../../../src/Context/persistContext.ts";

const irWithStages = {
  hasFlow: true,
  stages: ["Build", "Plan", "Run"],
  tabGroups: [
    { stage: "Build", tabs: [{ id: "tab-build", label: "Build" }] },
    { stage: "Plan", tabs: [{ id: "tab-plan", label: "Plan" }] },
    { stage: "Run", tabs: [{ id: "tab-run", label: "Run" }] },
  ],
  handlerGroups: [],
  envs: [{ name: "UI ENV" }, { name: "Agent ENV" }],
  moduleEnv: {},
  stageParents: {},
};

const project = {
  name: "demo",
  source: "",
  hasFlow: true,
  errors: [],
  warnings: [],
  ir: irWithStages,
  projectDoc: null,
  environments: [
    {
      name: "UI ENV",
      parts: {
        domains: [
          {
            name: "Context",
            interfaces: [{ sig: "startWorkspace()" }],
            documents: [{ id: "project-context", title: "Project Context", path: "project-context.md", implementedInterfaces: ["startWorkspace()"] }],
          },
          { name: "Layout", interfaces: [], documents: [] },
        ],
      },
    },
    {
      name: "Agent ENV",
      parts: {
        domains: [
          {
            name: "Agent",
            interfaces: [{ sig: "Plan() → Plan" }],
            documents: [],
          },
        ],
      },
    },
  ],
};

test("resolveDocumentNavigation: persisted focus projects correctly", () => {
  const focus = { envName: "UI ENV", domain: "Context", interface: "interface startWorkspace()", internalFile: "__document__:project-context", rev: 3 };
  const nav = resolveDocumentNavigation(project.environments, focus);
  assert.deepEqual(nav, {
    activeName: "UI ENV",
    sectionId: "Context",
    ifaceSig: "startWorkspace()",
    designTab: "__document__:project-context",
  });
});

test("resolveDocumentNavigation: environment-level focus produces no interface", () => {
  const nav = resolveDocumentNavigation(project.environments, { envName: "Agent ENV", rev: 1 });
  assert.equal(nav.ifaceSig, "");
  assert.equal(nav.designTab, "");
});

test("resolveDocumentNavigation: stale domain falls back to first domain", () => {
  const nav = resolveDocumentNavigation(project.environments, { envName: "UI ENV", domain: "Gone", interface: "Plan()", internalFile: "old", rev: 1 });
  assert.equal(nav.sectionId, "Context");
  assert.equal(nav.ifaceSig, "");
});

test("resolveDocumentNavigation: empty environments produce empty navigation", () => {
  const nav = resolveDocumentNavigation([], null);
  assert.deepEqual(nav, { activeName: "", sectionId: "", ifaceSig: "", designTab: "" });
});

test("resolveAnnotationNavigation: resolves from source claims mapping", () => {
  // Add source claims to document for source-identity matching
  const projectWithClaims = {
    ...project,
    environments: project.environments.map(env => ({
      ...env,
      parts: {
        ...env.parts,
        domains: env.parts.domains.map(domain => ({
          ...domain,
          documents: (domain.documents || []).map(doc =>
            doc.id === "project-context"
              ? { ...doc, implementationFiles: ["src/Context/useContextController.ts"] }
              : doc
          )
        }))
      }
    }))
  };
  const target = { project: "demo", sourceRevision: "rev-1", sourceFile: "src/Context/useContextController.ts", annotationKey: "any-key" };
  const nav = resolveAnnotationNavigation(projectWithClaims, target);
  assert.equal(nav.focus?.envName, "UI ENV");
  assert.equal(nav.focus?.domain, "Context");
  assert.ok(nav.focus?.internalFile.startsWith("__document__:project-context"));
});

test("resolveAnnotationNavigation: no matching source file yields no focus", () => {
  const target = { project: "demo", sourceRevision: "rev-1", sourceFile: "src/nonexistent.ts", annotationKey: "key" };
  const nav = resolveAnnotationNavigation(project, target);
  assert.equal(nav.focus, null);
});

test("resolveAnnotationNavigation: null project yields no focus", () => {
  const target = { project: "demo", sourceRevision: "rev-1", sourceFile: "src/test.ts", annotationKey: "key" };
  const nav = resolveAnnotationNavigation(null, target);
  assert.equal(nav.focus, null);
});

test("resolveAnnotationNavigation: ambiguous source file yields no focus", () => {
  // Two different documents in different domains claim the same file → ambiguous
  const projectAmbiguous = {
    ...project,
    environments: [
      {
        name: "UI ENV",
        parts: {
          domains: [
            {
              name: "Context",
              interfaces: [{ sig: "startWorkspace()" }],
              documents: [{ id: "project-context", title: "Project Context", path: "project-context.md", implementedInterfaces: ["startWorkspace()"], implementationFiles: ["src/ambiguous.ts"] }],
            },
            {
              name: "Layout",
              interfaces: [],
              documents: [{ id: "workbench", title: "Workbench", path: "workbench.md", implementedInterfaces: [], implementationFiles: ["src/ambiguous.ts"] }],
            },
          ],
        },
      },
    ],
  };
  const target = { project: "demo", sourceRevision: "rev-1", sourceFile: "src/ambiguous.ts", annotationKey: "key" };
  const nav = resolveAnnotationNavigation(projectAmbiguous, target);
  assert.equal(nav.focus, null);
});

test("matchAnnotation: exact match returns annotation", () => {
  const annotations = [
    { annotationKey: "key1", documentTarget: { sourceFile: "src/a.ts" } },
    { annotationKey: "key2", documentTarget: { sourceFile: "src/b.ts" } },
  ];
  const result = matchAnnotation(annotations, "src/a.ts", "key1");
  assert.equal(result?.annotationKey, "key1");
});

test("matchAnnotation: no match returns null", () => {
  const annotations = [{ annotationKey: "key1", documentTarget: { sourceFile: "src/a.ts" } }];
  const result = matchAnnotation(annotations, "src/b.ts", "key1");
  assert.equal(result, null);
});

test("matchAnnotation: duplicate matches return null", () => {
  const annotations = [
    { annotationKey: "key1", documentTarget: { sourceFile: "src/a.ts" } },
    { annotationKey: "key1", documentTarget: { sourceFile: "src/a.ts" } },
  ];
  const result = matchAnnotation(annotations, "src/a.ts", "key1");
  assert.equal(result, null);
});

test("usesStageDirectory: detects hierarchical stages", () => {
  assert.equal(usesStageDirectory(null), false);
  assert.equal(usesStageDirectory(irWithStages), false);
  const hierarchical = { ...irWithStages, stageParents: { "Build.Step1": "Build" } };
  assert.equal(usesStageDirectory(hierarchical), true);
});

test("defaultViewForIr: selects first stage and its tab", () => {
  const view = defaultViewForIr(irWithStages);
  assert.deepEqual(view.openStages, ["Build"]);
  assert.deepEqual(view.activeTabs, ["tab-build"]);
});

test("sanitizeViewState: filters stale stage and tab ids", () => {
  const raw = {
    openStages: ["OldStage", "Build"],
    activeTabs: ["tab-old", "tab-build"],
    collapsedEnvs: ["Ghost ENV", "UI ENV"],
    focus: { envName: "UI ENV", domain: "Context", interface: "", internalFile: "", rev: 1 },
  };
  const sanitized = sanitizeViewState(raw, irWithStages);
  assert.ok(!sanitized.openStages.includes("OldStage"));
  assert.ok(sanitized.openStages.includes("Build"));
  assert.ok(!sanitized.activeTabs.includes("tab-old"));
  assert.ok(sanitized.activeTabs.includes("tab-build"));
  assert.ok(!sanitized.collapsedEnvs.includes("Ghost ENV"));
  assert.ok(sanitized.collapsedEnvs.includes("UI ENV"));
});

test("sanitizeViewState: restores default when raw is empty", () => {
  const view = sanitizeViewState(null, irWithStages);
  assert.deepEqual(view.openStages, ["Build"]);
});

test("viewStorageKey: prefixes by project name", () => {
  const key = viewStorageKey("my-project");
  assert.ok(key.startsWith("my-ai-workspace:view:"));
  assert.ok(key.includes("my-project"));
});

test("resolveViewOnAccept: prefers memory for same project reload", () => {
  const memory = {
    openStages: ["Plan"],
    activeTabs: ["tab-plan"],
    collapsedEnvs: ["UI ENV"],
    focus: { envName: "UI ENV", domain: "Context", interface: "", internalFile: "", rev: 2 },
  };
  const view = resolveViewOnAccept({
    projectName: "demo",
    ir: irWithStages,
    previousProjectName: "demo",
    memory,
  });
  assert.deepEqual(view.openStages, ["Plan"]);
  assert.ok(view.collapsedEnvs.includes("UI ENV"));
  assert.equal(view.focus?.envName, "UI ENV");
});

test("resolveViewOnAccept: uses persisted view when switching projects", () => {
  const persisted = {
    openStages: ["Run"],
    activeTabs: ["tab-run"],
    collapsedEnvs: [],
    focus: null,
  };
  // Simulate persisted view via global window.localStorage stub
  global.window = { localStorage: { getItem: () => JSON.stringify(persisted), setItem: () => {}, removeItem: () => {} } };
  const view = resolveViewOnAccept({
    projectName: "demo",
    ir: irWithStages,
    previousProjectName: "other",
    memory: null,
  });
  assert.deepEqual(view.openStages, ["Run"]);
  assert.deepEqual(view.activeTabs, ["tab-run"]);
  delete global.window;
});

test("resolveViewOnAccept: falls back to default when nothing persisted", () => {
  global.window = { localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} } };
  const view = resolveViewOnAccept({
    projectName: "demo",
    ir: irWithStages,
    previousProjectName: "other",
    memory: null,
  });
  assert.deepEqual(view.openStages, ["Build"]);
  delete global.window;
});

test("writePersistedView and readPersistedView round-trip", () => {
  const storage = {};
  global.window = {
    localStorage: {
      getItem: (k) => storage[k] ?? null,
      setItem: (k, v) => { storage[k] = v; },
      removeItem: (k) => { delete storage[k]; },
    },
  };
  const view = {
    openStages: ["Plan"],
    activeTabs: ["tab-plan"],
    collapsedEnvs: ["Agent ENV"],
    focus: { envName: "UI ENV", domain: "Context", interface: "startWorkspace()", internalFile: "", rev: 5 },
  };
  writePersistedView("test-project", view);
  const restored = readPersistedView("test-project");
  assert.deepEqual(restored.openStages, ["Plan"]);
  assert.deepEqual(restored.activeTabs, ["tab-plan"]);
  assert.deepEqual(restored.collapsedEnvs, ["Agent ENV"]);
  assert.equal(restored.focus?.envName, "UI ENV");
  assert.equal(restored.focus?.interface, "startWorkspace()");
  delete global.window;
});
