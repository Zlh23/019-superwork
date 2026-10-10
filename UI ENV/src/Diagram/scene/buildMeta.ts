import type { SceneMeta } from "./types";

/**
 * 从 ViewModel 构造 SceneMeta。
 * moduleToEnv / exportNames 由调用方（render）用 ViewModel 覆盖，此处不再扫 source。
 */
export function buildSceneMeta(input: {
  source?: string;
  stages: string[];
  active: string[] | Set<string>;
  substages?: string[];
  activeSubstages?: string[] | Set<string> | null;
  substageLabels?: Record<string, string>;
  tabGroups?: Array<{
    id: string;
    tabs: Array<{
      id: string;
      label: string;
      domains?: string[];
      envs?: string[];
      anchorDomain?: string;
    }>;
    domains?: string[];
    stage?: string;
  }>;
  activeTabs?: string[] | Set<string> | null;
  tabLabels?: Record<string, string>;
  collapsedEnvs?: string[] | Set<string>;
  collapsedStubs?: Record<string, string>;
  moduleToEnv?: Record<string, string>;
  exportNames?: string[] | Set<string>;
  callOwners?: Record<string, string | string[]>;
  humanLabels?: string[] | Set<string>;
  selfEvents?: string[] | Set<string>;
  awaitSpans?: SceneMeta["awaitSpans"];
  stayEdges?: SceneMeta["stayEdges"];
  executionTree?: SceneMeta["executionTree"];
  messageMorphKeys?: string[];
  stageIOName?: string;
  stageInputs?: SceneMeta["stageInputs"];
  stageOutputs?: SceneMeta["stageOutputs"];
}): SceneMeta {
  const tabGroups = input.tabGroups || [];
  const defaultTabs = tabGroups
    .map((g) => g.tabs[0]?.id)
    .filter((id): id is string => !!id);
  const activeTabs =
    input.activeTabs == null
      ? new Set(defaultTabs)
      : input.activeTabs instanceof Set
        ? input.activeTabs
        : new Set(input.activeTabs);

  return {
    source: input.source || "",
    stages: input.stages,
    active:
      input.active instanceof Set
        ? input.active
        : new Set(input.active || input.stages),
    substages: input.substages || [],
    activeSubstages:
      input.activeSubstages instanceof Set
        ? input.activeSubstages
        : new Set(input.activeSubstages || []),
    substageLabels: input.substageLabels || {},
    tabGroups,
    activeTabs,
    tabLabels: input.tabLabels || {},
    exportNames:
      input.exportNames instanceof Set
        ? input.exportNames
        : new Set(input.exportNames || []),
    moduleToEnv: { ...(input.moduleToEnv || {}) },
    collapsedEnvs:
      input.collapsedEnvs instanceof Set
        ? input.collapsedEnvs
        : new Set(input.collapsedEnvs || []),
    collapsedStubs: input.collapsedStubs || {},
    callOwners: input.callOwners || {},
    humanLabels:
      input.humanLabels instanceof Set
        ? input.humanLabels
        : new Set(input.humanLabels || []),
    selfEvents:
      input.selfEvents instanceof Set
        ? input.selfEvents
        : new Set(input.selfEvents || []),
    awaitSpans: input.awaitSpans || [],
    stayEdges: input.stayEdges || [],
    executionTree: input.executionTree || null,
    messageMorphKeys: input.messageMorphKeys || [],
    stageIOName: input.stageIOName || "",
    stageInputs: input.stageInputs || [],
    stageOutputs: input.stageOutputs || [],
  };
}
