import type { RenderHandlers } from "@/lib/diagram/scene";
import { project } from "./project";
import { render } from "./render";
import type { FlowIR, FlowViewModel, ViewState } from "./types";

export type PresentResult = {
  svg: SVGSVGElement;
  graph: string;
  warnings: string[];
  activeTabs: string[];
  humanLabels: string[];
  viewModel: FlowViewModel;
};

/**
 * L3 → L4 串联入口（Workbench 用）。
 * 分层仍分开：project 算模型，render 只出图。
 */
export async function present(
  ir: FlowIR,
  viewState: ViewState,
  handlers: RenderHandlers = {},
  source = "",
): Promise<PresentResult> {
  const viewModel = project(ir, viewState);
  const { svg, graph } = await render(viewModel, handlers, source);
  return {
    svg,
    graph,
    warnings: viewModel.warnings,
    activeTabs: viewModel.activeTabs,
    humanLabels: viewModel.humanLabels,
    viewModel,
  };
}
