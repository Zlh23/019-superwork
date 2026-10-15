import type {
  AnnotationChoiceRequestDTO,
  ControlFlowProjectionDTO,
  ControlFlowProjectionRequestDTO,
  ProjectCatalogDTO,
  ProjectSnapshotDTO,
  ProjectUpdateDTO,
  StageMapProjectionDTO,
  StageMapProjectionRequestDTO,
  SourceAnnotationDTO,
  SourceAnnotationViewDTO,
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

/** Legacy canonical label port order (exact string match). */
export const legacyPortOrderRequest = {
  ...stageMapRequest,
  controlPortOrder: {
    stage: "Start",
    inputs: ["start"],
    outputs: [{ eventLabel: "done", condition: "ok" }],
  },
  controlPortOrderByIdentity: null,
} satisfies StageMapProjectionRequestDTO;

/** Semantic identity port order via sibling field. */
export const identityPortOrderRequest = {
  ...stageMapRequest,
  controlPortOrder: null,
  controlPortOrderByIdentity: {
    stage: "Start",
    inputs: [{ domain: "Start", interface: "initialize" }],
    outputs: [{ domain: "Start", interface: "complete", condition: "ok" }],
  },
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
    inputKinds: {},
    stageInContracts: {},
  },
  parentTopology: null,
  tabGroups: [],
  controlPortOrder: null,
  controlPortOrderByIdentity: null,
} satisfies StageMapProjectionDTO;

export const projectUpdate = { project: "demo" } satisfies ProjectUpdateDTO;
export const annotationView = {
  sourceRevision: "demo-revision-abc123",
  annotations: [{
    annotationKey: "key-1",
    documentTarget: {
      sourceFile: "_docs/_Backend-ENV/Gateway/app-bridge.md",
      anchorRange: { start: 100, end: 200 },
    },
    flowTarget: {
      elementRef: "msg-42",
    },
    message: "Review this point",
    title: "注释 1",
    kind: "debug",
    severity: "suggestion",
    placement: "auto",
    solutions: [{ id: "s1", title: "方案 1", description: "Use the first option" }],
    selectedSolutionId: null,
  }],
} satisfies SourceAnnotationViewDTO;

export const selectedAnnotationView = {
  ...annotationView,
  annotations: [{
    ...annotationView.annotations[0],
    selectedSolutionId: "s1",
  }],
} satisfies SourceAnnotationViewDTO;

export const annotationChoiceRequest = {
  project: "demo",
  sourceRevision: "demo-revision-abc123",
  annotationKey: "key-1",
  solutionId: "s1",
} satisfies AnnotationChoiceRequestDTO;

export const clearSelectionRequest = {
  ...annotationChoiceRequest,
  solutionId: null,
} satisfies AnnotationChoiceRequestDTO;
