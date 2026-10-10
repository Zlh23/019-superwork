import { emitFromView } from "./emit";
import type {
  AwaitSpan,
  FlowIR,
  FlowViewModel,
  SequenceModel,
  StayEdge,
  ViewState,
} from "./types";

function asSet(v: Set<string> | string[] | null | undefined): Set<string> {
  if (v instanceof Set) return v;
  return new Set(v || []);
}

/**
 * L3：按 viewState 计算「当前模型应长什么样」。
 * sequenceModel 由 emit/collapse 直接产出；不再在此 parse graph。
 */
export function project(ir: FlowIR, viewState: ViewState): FlowViewModel {
  if (!ir?.hasFlow) {
    return {
      hasFlow: false,
      stageScopes: [],
      warnings: ir?.warnings || [],
      graph: "",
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
      stayEdges: [],
      executionTree: null,
      interfaceExpansion: null,
      messageCallSites: [],
      callStructure: null,
      collapsedStubs: {},
      stageIO: null,
    };
  }

  const openStages = asSet(
    viewState.openStages == null ? ir.stages : viewState.openStages,
  );
  const collapsedEnvs = asSet(viewState.collapsedEnvs);
  const emitted = emitFromView(ir, {
    openStages,
    activeTabs: viewState.activeTabs,
    collapsedEnvs,
    expandedInterface: viewState.expandedInterface || null,
  });

  const humanLabels = (emitted.humanLabels || []).map((h) =>
    typeof h === "string" ? h : h.label,
  );
  const selfEvents = (
    (emitted as { selfEvents?: string[] }).selfEvents || []
  ).slice();
  const awaitSpans = (
    (emitted as { awaitSpans?: AwaitSpan[] }).awaitSpans || []
  ).slice();
  const messageMorphKeys = (
    (emitted as { messageMorphKeys?: string[] }).messageMorphKeys || []
  ).slice();
  const stayEdges = (
    (emitted as { stayEdges?: StayEdge[] }).stayEdges || []
  ).slice();
  const messageCallSites = (
    (emitted as { messageCallSites?: Array<string | null> }).messageCallSites ||
    []
  ).slice();

  const collapsedStubs = (emitted as { collapsedStubs?: Record<string, string> })
    .collapsedStubs || {};
  const moduleToEnv: Record<string, string> = {
    ...ir.moduleEnv,
    ...((emitted as { moduleEnv?: Record<string, string> }).moduleEnv || {}),
  };
  for (const [envName, stubId] of Object.entries(collapsedStubs)) {
    moduleToEnv[stubId] = envName;
    moduleToEnv[envName] = envName;
  }

  const sequenceModel =
    ((emitted as { sequenceModel?: SequenceModel | null }).sequenceModel ||
      null) as SequenceModel | null;

  const openList = [...openStages];
  const stageName = openList[0] || (ir.stages || [])[0] || "";
  const stageBlock = (
    (ir.blocks || []) as Array<{
      label?: string;
      inputs?: Array<{ domain?: string; interface?: string }>;
      outputs?: Array<{ domain?: string; interface?: string; condition?: string }>;
    }>
  ).find((b) => b.label === stageName);
  const stageIO = stageName
    ? {
        stage: stageName,
        inputs: (stageBlock?.inputs || [])
          .filter((x) => x.domain && x.interface)
          .map((x) => ({
            domain: String(x.domain),
            interface: String(x.interface),
          })),
        outputs: (stageBlock?.outputs || [])
          .filter((x) => x.domain && x.interface)
          .filter((x) => !ir.handlerGroups?.some((g) => g.stage === stageName) || (emitted.projectedStageOutputs || []).some((o) => o.stage === stageName && o.domain === x.domain && o.interface === x.interface))
          .map((x) => ({
            domain: String(x.domain),
            interface: String(x.interface),
            condition: String(x.condition || ""),
            ...((emitted.projectedStageOutputs || []).find((o) => o.stage === stageName && o.domain === x.domain && o.interface === x.interface) || {}),
          })),
      }
    : null;

  return {
    hasFlow: true,
    stageScopes: ir.stageScopes || [],
    warnings: [...(ir.warnings || []), ...(emitted.warnings || [])],
    graph: emitted.graph || "",
    sequenceModel,
    stages: ir.stages,
    openStages: [...openStages],
    tabGroups: ir.tabGroups || emitted.tabGroups || [],
    tabLabels: ir.tabLabels || emitted.tabLabels || {},
    activeTabs: emitted.activeTabs || [],
    collapsedEnvs: [...collapsedEnvs],
    moduleToEnv,
    exportNames: [...(ir.exportNames || [])],
    callOwners: ir.callOwners || emitted.callOwners || {},
    humanLabels,
    selfEvents,
    awaitSpans,
    stayEdges,
    executionTree: emitted.executionTree || null,
    messageMorphKeys,
    interfaceExpansion:
      (emitted as { interfaceExpansion?: FlowViewModel["interfaceExpansion"] })
        .interfaceExpansion || null,
    messageCallSites,
    callStructure:
      (emitted as { callStructure?: FlowViewModel["callStructure"] })
        .callStructure ??
      ir.callStructure ??
      null,
    sequenceOps:
      (emitted as { sequenceOps?: FlowViewModel["sequenceOps"] }).sequenceOps ??
      null,
    collapsedStubs,
    stageIO,
  };
}
