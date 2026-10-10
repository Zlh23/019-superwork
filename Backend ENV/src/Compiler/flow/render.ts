import {
  buildSceneMeta,
  layoutSceneFromSequence,
  renderSceneSvg,
  type RenderHandlers,
} from "@/Diagram/scene";
import { expandInterfaceInScene } from "@/Diagram/scene/layout/expandInterfaceInScene";
import type { FlowScene } from "@/Diagram/scene/types";
import type { FlowViewModel } from "./types";

export type RenderResult = {
  svg: SVGSVGElement;
  graph: string;
  scene: FlowScene | null;
};

/**
 * L4：只渲染。输入已是 L3 投影后的 ViewModel。
 * 链路：sequenceModel → FlowScene →（可选接口展开）→ SVG。
 */
export async function render(
  vm: FlowViewModel,
  handlers: RenderHandlers = {},
  source = "",
): Promise<RenderResult> {
  if (!vm.hasFlow || !vm.sequenceModel) {
    const empty = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    empty.setAttribute("width", "1");
    empty.setAttribute("height", "1");
    return { svg: empty, graph: "", scene: null };
  }

  const meta = buildSceneMeta({
    source,
    stages: vm.stages,
    active: vm.openStages,
    tabGroups: vm.tabGroups,
    activeTabs: vm.activeTabs,
    tabLabels: vm.tabLabels,
    collapsedEnvs: vm.collapsedEnvs,
    collapsedStubs: vm.collapsedStubs || {},
    moduleToEnv: vm.moduleToEnv,
    exportNames: vm.exportNames,
    callOwners: vm.callOwners,
    humanLabels: vm.humanLabels,
    selfEvents: vm.selfEvents,
    awaitSpans: vm.awaitSpans || [],
    stayEdges: vm.stayEdges || [],
    executionTree: vm.executionTree,
    messageMorphKeys: vm.messageMorphKeys || [],
    stageIOName: vm.stageIO?.stage || "",
    stageInputs: vm.stageIO?.inputs || [],
    stageOutputs: vm.stageIO?.outputs || [],
  });

  const scene = layoutSceneFromSequence(vm.sequenceModel, meta);

  // 展开只挂 note.expand 元数据，供宿主 overlay 绘制；不重算 activations、不改排版。
  const expansion = vm.interfaceExpansion;
  const expanded = expansion?.target || null;
  if (expanded && expansion) {
    expandInterfaceInScene(scene, expanded, {
      steps: expansion.steps,
      messageCallSites: vm.messageCallSites || [],
    });
  }

  const svg = renderSceneSvg(scene, meta, handlers);
  return { svg, graph: vm.graph, scene };
}
