import { emitFromView } from "./emit";
import type {
  AwaitSpan,
  FlowIR,
  FlowViewModel,
  SequenceModel,
  StayEdge,
  ViewState,
} from "./types";

const {projectOutputDecision, projectOutputTerminal, projectInputAnchor} = require("./internal/sequenceModel.cjs");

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
      outputs?: Array<{ domain?: string; interface?: string; condition?: string; switchExpression?: string; pathId?: string; sourceDomain?: string; sourceEvent?: string }>;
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
            anchor: projectInputAnchor(sequenceModel, stageName, x),
          })),
        outputs: (stageBlock?.outputs || [])
          .filter((x) => x.domain && x.interface)
          .flatMap(x => {
            const matches = (emitted.projectedStageOutputs || []).filter(o => o.stage === stageName && o.domain === x.domain && o.interface === x.interface);
            const sources = [...new Map(matches.map(o => [o.pathId, o])).values()];
            if (sources.length) return sources.map(source => ({...x, ...source}));
            return ir.handlerGroups?.some(g => g.stage === stageName) ? [] : [x];
          })
          .map((x) => ({
            domain: String(x.domain),
            interface: String(x.interface),
            condition: String(x.condition || ""),
            ...("pathId" in x ? {pathId: x.pathId} : {}),
            ...(x.sourceDomain ? {sourceDomain: x.sourceDomain, sourceEvent: x.sourceEvent} : {}),
            decisionAnchor: projectOutputDecision(sequenceModel, ir.blocks, stageName, x).anchor,
            anchor: (() => {
              const decision = projectOutputDecision(sequenceModel, ir.blocks, stageName, x);
              if (decision.anchor || decision.ambiguous) return undefined;
              return projectOutputTerminal(sequenceModel, stageName, x);
            })(),
          })),
      }
    : null;

  return {
    hasFlow: true,
    stageScopes: ir.stageScopes || [],
    warnings: [...(ir.warnings || []), ...(emitted.warnings || [])],
    sequenceModel,
    stages: ir.stages,
    openStages: [...openStages],
    tabGroups: emitted.tabGroups || ir.tabGroups || [],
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
