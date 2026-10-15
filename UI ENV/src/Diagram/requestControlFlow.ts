import { projectScene } from "./geometry/projectScene";
import { renderSceneSvg, type RenderHandlers } from "@/Diagram/scene/render/renderScene";
import type { FlowScene } from "@/Diagram/scene/types";
import { acceptFlowProjection } from "@/Diagram/acceptFlowProjection";
import type { FlowViewModel, ViewState } from "../shared/bridge/Compiler/flow/types";
import type { ControlFlowProjectionRequestDTO, ControlFlowProjectionDTO, ErrorEnvelope } from "../shared/bridge/appBridge";

export type RequestControlFlowResult = {
  svg: SVGSVGElement;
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
export async function requestControlFlow(
  projectName: string,
  viewState: ViewState,
  handlers: RenderHandlers = {},
  signal?: AbortSignal,
): Promise<RequestControlFlowResult> {
  const request: ControlFlowProjectionRequestDTO = { name: projectName, viewState: {
    openStages: [...viewState.openStages],
    activeTabs: viewState.activeTabs == null ? null : [...viewState.activeTabs],
    collapsedEnvs: [...viewState.collapsedEnvs],
    expandedInterface: viewState.expandedInterface ? {
      envName: viewState.expandedInterface.envName,
      domain: viewState.expandedInterface.domain,
      interface: viewState.expandedInterface.interface,
    } : null,
  } };
  const response = await fetch("/api/project", {
    method: "POST",
    signal,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request),
  });
  const payload = await response.json() as ControlFlowProjectionDTO & Partial<ErrorEnvelope>;
  if (!response.ok) throw new Error(payload.error || "服务端流程投影失败");
  signal?.throwIfAborted();
  const viewModel = acceptFlowProjection(payload);
  const scene = viewModel.hasFlow ? projectScene(viewModel).scene : null;
  const svg = scene ? renderSceneSvg(scene, viewModel.executionTree || null, handlers)
    : document.createElementNS("http://www.w3.org/2000/svg", "svg");
  if (!scene) { svg.setAttribute("width", "1"); svg.setAttribute("height", "1"); }
  signal?.throwIfAborted();
  return {
    svg,
    warnings: viewModel.warnings,
    activeTabs: viewModel.activeTabs,
    humanLabels: viewModel.humanLabels,
    viewModel,
    scene,
  };
}
