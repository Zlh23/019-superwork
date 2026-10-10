import type { RenderHandlers } from "@/Diagram/scene";
import type { FlowScene } from "@/Diagram/scene/types";
import { acceptFlowProjection } from "@/Diagram/acceptFlowProjection";
import { render } from "./render";
import type { FlowViewModel, ViewState } from "./types";

export type PresentResult = {
  svg: SVGSVGElement;
  graph: string;
  warnings: string[];
  activeTabs: string[];
  humanLabels: string[];
  viewModel: FlowViewModel;
  scene: FlowScene | null;
};

/**
 * L3 → L4 串联入口（Workbench 用）。
 * L3 模型由服务端返回；浏览器只进行 L4 几何与绘制。
 */
export async function present(
  projectName: string,
  viewState: ViewState,
  handlers: RenderHandlers = {},
  source = "",
): Promise<PresentResult> {
  const response = await fetch("/api/project", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: projectName, viewState: {
      openStages: [...viewState.openStages],
      activeTabs: viewState.activeTabs == null ? null : [...viewState.activeTabs],
      collapsedEnvs: [...viewState.collapsedEnvs],
      expandedInterface: viewState.expandedInterface ? {
        envName: viewState.expandedInterface.envName,
        domain: viewState.expandedInterface.domain,
        interface: viewState.expandedInterface.interface,
      } : null,
    } }),
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error || "服务端流程投影失败");
  const viewModel = acceptFlowProjection(payload);
  const { svg, graph, scene } = await render(viewModel, handlers, source);
  return {
    svg,
    graph,
    warnings: viewModel.warnings,
    activeTabs: viewModel.activeTabs,
    humanLabels: viewModel.humanLabels,
    viewModel,
    scene,
  };
}
