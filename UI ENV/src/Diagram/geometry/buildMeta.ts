import type { FlowViewModel } from "../../shared/bridge/Compiler/flow/types";
import type { SceneMeta } from "./types.ts";

/** Only adapt collection representations; semantics remain in the server model. */
export function buildSceneMeta(vm: Partial<FlowViewModel>): SceneMeta {
  return {
    collapsedActors: new Set(vm.sequenceModel?.actors.filter(actor => actor.collapsed).map(actor => actor.name) || []),
    stages: vm.stages || [],
    active: new Set(vm.openStages == null ? (vm.stages || []) : vm.openStages),
    tabGroups: vm.tabGroups || [],
    activeTabs: new Set(vm.activeTabs || []),
    exportNames: new Set(vm.exportNames || []),
    moduleToEnv: vm.moduleToEnv || {},
    collapsedStubs: vm.collapsedStubs || {},
    awaitSpans: vm.awaitSpans || [],
    stayEdges: vm.stayEdges || [],
    executionTree: vm.executionTree || null,
    messageMorphKeys: vm.messageMorphKeys || [],
    stageIOName: vm.stageIO?.stage || "",
    stageInputs: vm.stageIO?.inputs || [],
    stageOutputs: vm.stageIO?.outputs || [],
  };
}
