import type {
  AnnotationViewDTO,
  ControlFlowProjectionDTO,
  ControlFlowProjectionRequestDTO,
  ProjectCatalogDTO,
  ProjectSnapshotDTO,
  ProjectUpdateDTO,
  StageMapProjectionDTO,
  StageMapProjectionRequestDTO,
} from "../../src/shared/bridge/appBridge";

export const catalog = {
  projects: ["demo"],
  root: "/workspace/projects",
} satisfies ProjectCatalogDTO;

export const snapshot = {
  name: "demo",
  path: "/workspace/projects/demo/_docs/__Project.md",
  source: "",
  hasFlow: true,
  errors: [],
  warnings: [],
  ir: {
    hasFlow: true,
    warnings: [],
    stages: [],
    stageParents: {},
    tabGroups: [],
    handlerGroups: [],
    tabs: [],
    tabLabels: {},
    humans: [],
    stageMapTopologies: {},
    envs: [],
    links: [],
    binds: [],
    bridges: [],
    blocks: [],
    exportNames: [],
    declaredEvents: {},
    declaredEventBind: {},
    declaredInterfaceBodies: {},
    declaredInterfaceIo: {},
    moduleEnv: {},
    declarationErrors: [],
    declaredCallables: {},
    declaredBehaviors: {},
    declaredInterfaces: {},
    callOwners: {},
    stageScopes: [],
    callStructure: { roots: [], nodes: {}, interfaceRoots: {}, errors: [] },
    resolveErrors: [],
  },
  testTree: {
    title: "项目",
    source: "",
    focus: null,
    passed: 0,
    total: 0,
    tests: [],
    children: [],
  },
  projectDoc: {
    path: "_docs/__Project.md",
    testPath: "_docs/test/__Project.md",
    markdown: "",
    headText: "",
    phases: [],
  },
  environments: [{
    name: "UI ENV",
    file: "_docs/_UI-ENV/_UI-ENV.md",
    testPath: "_docs/test/_UI-ENV/_UI-ENV.md",
    markdown: "",
    parts: { intro: "", composition: "", preTests: "", phases: [], domains: [] },
    types: {},
  }],
} satisfies ProjectSnapshotDTO;

/**
 * No-flow snapshot: Backend returns the minimal observable FlowIR
 * {hasFlow:false, warnings, stages, alts, tabGroups, humans, callOwners,
 * stageMapTopologies} when the source has no controlled-flow block.
 */
export const minimalSnapshot = {
  ...snapshot,
  hasFlow: false,
  ir: {
    hasFlow: false,
    warnings: ["没有 controlled-flow 块"],
    stages: [],
    alts: [],
    tabGroups: [],
    humans: [],
    callOwners: {},
    stageMapTopologies: {},
  },
} satisfies ProjectSnapshotDTO;

export const controlFlowRequest = {
  name: "demo",
  viewState: {
    openStages: [],
    activeTabs: null,
    collapsedEnvs: [],
    expandedInterface: null,
  },
} satisfies ControlFlowProjectionRequestDTO;

export const controlFlowProjection = {
  viewModel: {
    modelVersion: 4,
    hasFlow: false,
    warnings: [],
    sequenceModel: null,
    stages: [],
    openStages: [],
    tabGroups: [],
    tabLabels: {},
    activeTabs: [],
    collapsedEnvs: [],
    moduleToEnv: {},
    exportNames: [],
    callOwners: {},
    humanLabels: [],
    selfEvents: [],
    awaitSpans: [],
    messageMorphKeys: [],
    collapsedStubs: {},
    stayEdges: [],
    executionTree: null,
    interfaceExpansion: null,
    sequenceOps: null,
    messageCallSites: [],
    callStructure: null,
    stageIO: null,
  },
} satisfies ControlFlowProjectionDTO;

/**
 * Interface-expansion variant: target carries steps, expansion steps carry
 * stepId+index, and sequenceOps may be null. Mirrors the real Backend payload.
 */
export const expandedInterfaceProjection = {
  viewModel: {
    ...controlFlowProjection.viewModel,
    hasFlow: true,
    interfaceExpansion: {
      interfaceId: "demo|Context|updateWorkspace",
      expandedCallSiteId: "call-1",
      target: {
        envName: "UI ENV",
        domain: "Context",
        interface: "updateWorkspace() → void",
        steps: [{ kind: "call", text: "Context 读取快照", depth: 1, sourceFile: "useContextController.ts" }],
      },
      steps: [{ kind: "call", text: "Context 读取快照", depth: 1, sourceFile: "useContextController.ts", stepId: "UI ENV|Context|updateWorkspace|step-0", index: 0 }],
      segmentation: { ok: true, groups: [], separators: [{ stepIndex: 0, stepId: "UI ENV|Context|updateWorkspace|step-0" }], errors: [] },
      membership: { messageIds: [], stepMessageIds: { "UI ENV|Context|updateWorkspace|step-0": [] } },
      sequenceOps: null,
    },
  },
} satisfies ControlFlowProjectionDTO;

export const stageMapRequest = {
  name: "demo",
  viewKind: "stageMap",
  stages: [],
  parentStage: null,
  controlPortOrder: null,
} satisfies StageMapProjectionRequestDTO;

export const stageMapProjection = {
  modelVersion: 4,
  stages: [],
  parentStage: null,
  topology: {
    navigation: {},
    ids: { nodes: {}, inputs: {}, outputs: {} },
    stages: [],
    stageIns: {},
    exitsByStage: {},
    stageOuts: {},
    links: [],
  },
  parentTopology: null,
  tabGroups: [],
  controlPortOrder: null,
} satisfies StageMapProjectionDTO;

export const projectUpdate = { project: "demo" } satisfies ProjectUpdateDTO;
export const annotationView = {
  set: {
    id: "annotations-demo",
    project: "demo",
    title: "Review",
    createdAt: 1,
    annotations: [{
      id: "a1",
      title: "注释 1",
      message: "Review this point",
      kind: "debug",
      solutions: [{ id: "s1", title: "方案 1", description: "Use the first option" }],
      target: {
        environment: "",
        domain: "Context",
        internalFile: "",
        interface: "",
        stage: "",
        flowElementId: "",
        stepId: "",
      },
      severity: "suggestion",
      placement: "auto",
    }],
    selections: {},
  },
} satisfies AnnotationViewDTO;
