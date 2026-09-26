import { prepareMermaidTypes } from "@/lib/diagram";
import {
  buildSceneMeta,
  layoutSceneFromMermaid,
  renderSceneSvg,
  type RenderHandlers,
} from "@/lib/diagram/scene";
import type { FlowViewModel } from "./types";

export type RenderResult = {
  svg: SVGSVGElement;
  graph: string;
};

/**
 * L4：只渲染。输入已是 L3 投影后的 ViewModel。
 * 同一条链路：Mermaid 布局 → FlowScene → SVG；不再事后 pack / 改折叠几何。
 */
export async function render(
  vm: FlowViewModel,
  handlers: RenderHandlers = {},
  source = "",
): Promise<RenderResult> {
  if (!vm.hasFlow || !vm.graph.trim()) {
    const empty = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    empty.setAttribute("width", "1");
    empty.setAttribute("height", "1");
    return { svg: empty, graph: "" };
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
    messageMorphKeys: vm.messageMorphKeys || [],
  });

  const prepared = prepareMermaidTypes(vm.graph);
  const scene = await layoutSceneFromMermaid(prepared, meta);
  const svg = renderSceneSvg(scene, meta, handlers);
  return { svg, graph: vm.graph };
}
