import { drawTabWraps, drawFrames, drawDecisions } from "./layers/ranges";
import { drawActivations, drawMessages, drawNotes } from "./layers/calls";
import { drawLifelines, drawEnvironmentCards, drawEnvironmentLabels, drawActors } from "./layers/participants";
import { sceneIndex } from "./sceneIndex";
import type { FlowScene } from "../../geometry/types";
import type { ExecutionTreeNode } from "../../geometry/flowTypes";
import type { RenderHandlers } from "./handlers";
export type { RenderHandlers } from "./handlers";
import { NS, SCENE_BG, HOP_STROKE, arrowMarker, el } from "./primitives";
import { finalizeSvgViewport } from "./viewport";
export { finalizeSvgViewport } from "./viewport";
import { stampAllElements } from "./element";










/**
 * 自有 SVG 渲染：层只画场景；chrome 才碰 handlers。
 * 出图后 stampAllElements：画面上每个可动画单元都是统一 Element。
 */
export function renderSceneSvg(
  scene: FlowScene,
  executionTree: ExecutionTreeNode | null,
  handlers: RenderHandlers = {},
): SVGSVGElement {
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("xmlns", NS);
  svg.setAttribute("width", String(scene.width));
  svg.setAttribute("height", String(scene.height));
  svg.setAttribute("viewBox", `0 0 ${scene.width} ${scene.height}`);
  svg.setAttribute("data-kind", "flow-scene");
  if (executionTree) svg.setAttribute("data-execution-tree", JSON.stringify(executionTree));
  svg.style.background = SCENE_BG;
  svg.style.fontFamily =
    "ui-sans-serif, system-ui, -apple-system, Segoe UI, sans-serif";

  const defs = el("defs");
  defs.appendChild(arrowMarker("arrow-call", "#334155"));
  defs.appendChild(arrowMarker("arrow-hop", HOP_STROKE));
  defs.appendChild(arrowMarker("arrow-return", "#64748b"));
  defs.appendChild(arrowMarker("arrow-return-error", "#dc2626"));
  defs.appendChild(arrowMarker("arrow-return-warning", "#f59e0b"));
  defs.appendChild(arrowMarker("arrow-colored", "#334155"));
  svg.appendChild(defs);

  const actorMap = new Map(scene.actors.map((a) => [a.id, a]));
  for (const a of scene.actors) {
    if (a.name && !actorMap.has(a.name)) actorMap.set(a.name, a);
    if (a.kind === "env-stub" && a.envId && !actorMap.has(a.envId)) {
      actorMap.set(a.envId, a);
    }
  }


  // 卡片底最先画（在内容之下）；标签稍后压在内容上
  drawEnvironmentCards(svg, scene);
  drawLifelines(svg, scene);
  drawTabWraps(svg, scene);
  drawFrames(svg, scene);
  drawActors(svg, scene, handlers);
  drawActivations(svg, scene, actorMap);
  drawMessages(svg, scene, actorMap);
  // 接口展开虚线框/锚点改由宿主 overlay，不进主 SVG
  drawNotes(svg, scene, actorMap, handlers);
  drawDecisions(svg, scene);
  drawEnvironmentLabels(svg, scene, handlers);

  stampAllElements(svg, scene.drawingElements);
  sceneIndex(svg);
  finalizeSvgViewport(svg, 12);
  return svg;
}
