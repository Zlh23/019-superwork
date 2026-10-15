/**
 * UI-side wire DTOs for App Bridge Alpha 1.0.002.
 * The normative field/status contract lives in _docs/bridge/app-bridge.openapi.yaml.
 * Keep these types aligned with that document; do not import Backend runtime code.
 */
import type { FlowIR } from "./Compiler/flow/types";
import type { StageMapTopology, FlowTabGroup, FlowViewModel } from "./Compiler/flow/types";
import type { TypesCatalog } from "./ProjectDocuments/typeRefs";
import type { DesignReading } from "./ProjectDocuments/parseDocParts";

export type AppBridgeVersion = "Alpha 1.0.002";
export type ErrorEnvelope = { error: string; errors?: string[] };

export type ProjectCatalogDTO = { projects: string[]; root: string };

/** Pure data projection of the Environment document. */
export type EnvironmentDoc = {
  name: string;
  file: string;
  markdown: string;
  parts: EnvDocParts;
  types?: TypesCatalog;
  error?: string;
};

export type InterfaceBodyStep = {
  kind: "pseudo" | "call" | "note";
  text: string;
  depth?: number;
  sourceFile?: string;
  stepId?: string;
};

export type DomainInterface = {
  segmentation?: import("./Compiler/flow/types").NoteSegmentation;
  sig: string;
  declarationKind?: "interface" | "stage-behavior";
  desc: string;
  pseudo: string;
  steps?: InterfaceBodyStep[];
  event?: string;
  phases: PhaseTests[];
  callTree?: {
    domain: string;
    interface: string;
    children: Array<{
      domain: string;
      interface: string;
      children: unknown[];
    }>;
  } | null;
};

export type EnvDomain = {
  name: string;
  intro: string;
  desc?: string;
  state?: string;
  fields?: Array<{ name: string; typeName: string; typeRef: string; meaning: string }>;
  interfaces: DomainInterface[];
  implMarkdown?: string;
  overviewMarkdown?: string;
  implementationFiles?: string[];
  resolvedImplementationFiles?: string[];
  resolvedImplementationFileStats?: Array<{ path: string; lineCount: number }>;
  sourceClaims?: SourceClaimDTO[];
  sourceChanges?: SourceChangeDTO[];
  sourceChangeErrors?: string[];
  implementationSkills?: string[];
  implementationContract?: {
    markdown: string;
    sections: Record<string, string>;
  };
  documents?: DomainDocumentFile[];
};

export type EnvDocParts = {
  intro: string;
  composition: string;
  preTests: string;
  phases: PhaseTests[];
  domains: EnvDomain[];
};

export type TestRow = {
  title?: string;
  in: string;
  out: string;
  note: string;
  pass?: boolean;
  status?: "pending" | "pass" | "fail";
};

export type PhaseTests = {
  title: string;
  body?: string;
  rows?: TestRow[];
  aiRows?: TestRow[];
  human?: string[];
};

export type DomainDocumentFile = {
  id: string;
  title: string;
  path: string;
  markdown: string;
  reading?: DesignReading;
  implementedInterfaces: string[];
  implementationFiles: string[];
  resolvedImplementationFiles?: string[];
  resolvedImplementationFileStats?: Array<{ path: string; lineCount: number }>;
  sourceClaims?: SourceClaimDTO[];
  sourceChanges?: SourceChangeDTO[];
  sourceChangeErrors?: string[];
  implementationSkills: string[];
};

/** Pure data projection of the Project document. */
export type ProjectDocView = {
  path: string;
  markdown: string;
  headText: string;
  phases: PhaseTests[];
};

export type TestDirectory = {
  title: string;
  source: string;
  focus: { envName: string; domain?: string; interface?: string; internalFile?: string; testId?: string } | null;
  passed: number;
  total: number;
  tests: Array<{ title: string; input: string; expected: string; note: string; status: string }>;
  children: TestDirectory[];
};

export type ProjectDocumentDTO = ProjectDocView & { testPath: string };
export type EnvironmentDocumentDTO = EnvironmentDoc & { testPath: string };

export type ProjectSnapshotDTO = {
  name: string;
  path: string;
  source: string;
  hasFlow: boolean;
  errors: string[];
  pendingSourceErrors?: string[];
  warnings: string[];
  ir: FlowIR;
  testTree: TestDirectory;
  projectDoc: ProjectDocumentDTO;
  environments: EnvironmentDocumentDTO[];
};

export type ProjectionViewStateDTO = {
  openStages: string[];
  activeTabs: string[] | null;
  collapsedEnvs: string[];
  expandedInterface?: { envName: string; domain: string; interface: string } | null;
};

export type ControlFlowProjectionRequestDTO = {
  name: string;
  viewState: ProjectionViewStateDTO;
};

export type StageMapProjectionRequestDTO = {
  name: string;
  viewKind: "stageMap";
  stages: string[];
  parentStage?: string | null;
  controlPortOrder?: {
    stage: string;
    inputs: string[];
    outputs: Array<{ eventLabel: string; condition: string }>;
  } | null;
  controlPortOrderByIdentity?: {
    stage: string;
    inputs: Array<{ domain: string; interface: string }>;
    outputs: Array<{ domain: string; interface: string; condition: string }>;
  } | null;
};

export type ControlFlowProjectionDTO = { viewModel: FlowViewModel };

export type StageMapProjectionDTO = {
  modelVersion: 4;
  stages: string[];
  parentStage: string | null;
  topology: StageMapTopology;
  parentTopology: StageMapTopology | null;
  tabGroups: FlowTabGroup[];
  controlPortOrder: {
    stage: string;
    inputs: string[];
    outputs: Array<{ eventLabel: string; condition: string }>;
  } | null;
  controlPortOrderByIdentity: {
    stage: string;
    inputs: Array<{ domain: string; interface: string }>;
    outputs: Array<{ domain: string; interface: string; condition: string }>;
  } | null;
};

export type ProjectUpdateDTO = { project: string };

export type AnnotationSolutionDTO = { id: string; title: string; description?: string };

/** Always present document target with source file and byte range. */
export type AnnotationDocumentTargetDTO = {
  sourceFile: string;
  anchorRange: { start: number; end: number };
};

/** Optional ephemeral flow target valid only for the current compiled snapshot. */
export type AnnotationFlowTargetDTO = {
  elementRef: string;
};

export type SourceAnnotationDTO = {
  annotationKey: string;
  documentTarget: AnnotationDocumentTargetDTO;
  flowTarget?: AnnotationFlowTargetDTO | null;
  message: string;
  kind: "debug" | "description";
  title?: string;
  severity?: "note" | "suggestion" | "warning";
  placement?: "auto" | "top" | "right" | "bottom" | "left";
  solutions: AnnotationSolutionDTO[];
  selectedSolutionId: string | null;
};

/** Alpha 1.0.002 source-annotation view. */
export type SourceAnnotationViewDTO = {
  sourceRevision: string;
  annotations: SourceAnnotationDTO[];
};

/** Legacy in-memory AnnotationSet protocol (pre Alpha 1.0.002). Kept for U-19 migration. */
export type AnnotationViewDTO = { set: AnnotationSetDTO | null };

export type AnnotationChoiceRequestDTO = {
  project: string;
  sourceRevision: string;
  annotationKey: string;
  solutionId: string | null;
};

/** Legacy in-memory AnnotationSet protocol (pre Alpha 1.0.002). Kept for U-19 migration. */
export type AnnotationSetDTO = {
  id: string;
  project: string;
  title: string;
  createdAt: number;
  annotations: AnnotationDTO[];
  selections: Record<string, string>;
};

export type AnnotationDTO = {
  id: string;
  title: string;
  message: string;
  kind: "debug" | "description";
  solutions: AnnotationSolutionDTO[];
  target: AnnotationTargetDTO;
  severity: "note" | "suggestion" | "warning";
  placement: "auto" | "top" | "right" | "bottom" | "left";
};

export type AnnotationTargetDTO = {
  environment?: string;
  domain?: string;
  internalFile?: string;
  interface?: string;
  stage?: string;
  flowElementId?: string;
  stepId?: string;
};

export type AnnotationSelectionRequestDTO = {
  project: string;
  setId: string;
  annotationId: string;
  solutionId: string;
};

/** Declared ownership and dynamic document plans; existence and execution are separate. */
export type SourceClaimDTO = {
  path: string;
  status: "existing" | "pending";
  kind: "file" | "pattern";
  lineCount: number | null;
};
export type SourceChangeDTO = {
  id: string;
  action: "keep" | "create" | "modify" | "deprecate" | "delete" | "move";
  status: "pending" | "in-progress" | "completed" | "blocked" | "cancelled";
  path: string;
  reason: string;
  target?: string;
  targetDesign?: string;
  dependsOn?: string[];
  verification?: string[];
};
