import type { ExecutionTreeNode, FlowIR, ViewState } from "./types";

// flow.cjs 为纯 JS（UMD），客户端与 Node 均可加载
// eslint-disable-next-line @typescript-eslint/no-require-imports
const Flow = require("../../flow.cjs") as {
  emitGraph: (
    ir: FlowIR,
    openStages: Set<string> | string[] | null,
    activeTabs: Set<string> | string[] | null,
    collapsedEnvs: Set<string> | string[],
    expandedInterface?: ViewState["expandedInterface"],
  ) => {
    hasFlow?: boolean;
    graph: string;
    warnings: string[];
    stages?: string[];
    tabGroups?: FlowIR["tabGroups"];
    tabLabels?: Record<string, string>;
    activeTabs?: string[];
    callOwners?: Record<string, string | string[]>;
    humanLabels?: Array<string | { domain: string; label: string }>;
    selfEvents?: string[];
    projectedStageOutputs?: Array<{ stage: string; domain: string; interface: string; sourceDomain?: string; sourceEvent?: string }>;
    awaitSpans?: Array<{
      id: string;
      waitDomain: string;
      startMessageId: string;
      endMessageId: string;
      inType: string;
    }>;
    moduleEnv?: Record<string, string>;
    collapsedStubs?: Record<string, string>;
    executionTree?: ExecutionTreeNode | null;
    interfaceExpansion?: unknown;
    messageCallSites?: Array<string | null>;
    sequenceOps?: unknown;
    sequenceModel?: {
      actors: Array<{ name: string; isHuman: boolean; envName: string }>;
      rows: unknown[];
    } | null;
  };
};

export type EmitResult = ReturnType<typeof Flow.emitGraph>;

/** 投影序列图文本；折叠/stage/tab 在此生效 */
export function emitFromView(ir: FlowIR, view: ViewState): EmitResult {
  return Flow.emitGraph(
    ir,
    view.openStages,
    view.activeTabs,
    view.collapsedEnvs,
    view.expandedInterface || null,
  );
}
