import type { FlowScene, SceneMeta } from "../types";
import type { RenderHandlers } from "./handlers";
export type { RenderHandlers } from "./handlers";
import { NS, SCENE_BG, HOP_STROKE, arrowMarker, el } from "./primitives";
import { finalizeSvgViewport } from "./viewport";
export { finalizeSvgViewport } from "./viewport";
import { stampAllElements } from "./element";
import { drawLifelines } from "./layers/lifelines";
import { drawTabWraps } from "./layers/tabWraps";
import { drawEnvironmentCards, drawEnvironmentLabels } from "./layers/environments";
import { drawFrames } from "./layers/frames";
import { drawActors } from "./layers/actors";
import { drawActivations } from "./layers/activations";
import { drawMessages } from "./layers/messages";
import { drawNotes } from "./layers/notes";
import { drawChrome } from "./chrome";
import { drawStageRail } from "./layers/stageRail";
import { drawDecisions } from "./layers/decisions";

/** 当前展开的 event tab 作用域；切 tab 时内容件必须换身份，禁止跨 event 糊配对 */
export function tabMorphScope(meta: SceneMeta): string {
  return [...(meta.activeTabs || [])].map(String).sort().join(",") || "_";
}

/**
 * 自有 SVG 渲染：层只画场景；chrome 才碰 handlers / open stages。
 * 出图后 stampAllElements：画面上每个可动画单元都是统一 Element。
 */
export function renderSceneSvg(
  scene: FlowScene,
  meta: SceneMeta,
  handlers: RenderHandlers = {},
): SVGSVGElement {
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("xmlns", NS);
  svg.setAttribute("width", String(scene.width));
  svg.setAttribute("height", String(scene.height));
  svg.setAttribute("viewBox", `0 0 ${scene.width} ${scene.height}`);
  svg.setAttribute("data-kind", "flow-scene");
  if (meta.executionTree) svg.setAttribute("data-execution-tree", JSON.stringify(meta.executionTree));
  svg.style.background = SCENE_BG;
  svg.style.fontFamily =
    "ui-sans-serif, system-ui, -apple-system, Segoe UI, sans-serif";

  const defs = el("defs");
  defs.appendChild(arrowMarker("arrow-call", "#e8eaed"));
  defs.appendChild(arrowMarker("arrow-hop", HOP_STROKE));
  defs.appendChild(arrowMarker("arrow-return", "#9aa4b2"));
  defs.appendChild(arrowMarker("arrow-colored", "#e8eaed"));
  svg.appendChild(defs);

  const actorMap = new Map(scene.actors.map((a) => [a.id, a]));
  for (const a of scene.actors) {
    if (a.name && !actorMap.has(a.name)) actorMap.set(a.name, a);
    if (a.kind === "env-stub" && a.envId && !actorMap.has(a.envId)) {
      actorMap.set(a.envId, a);
    }
  }

  const tabScope = tabMorphScope(meta);

  // 卡片底最先画（在内容之下）；标签稍后压在内容上
  drawEnvironmentCards(svg, scene);
  drawLifelines(svg, scene);
  drawTabWraps(svg, scene);
  drawFrames(svg, scene, tabScope);
  drawActors(svg, scene, handlers);
  drawActivations(svg, scene, actorMap, tabScope);
  drawMessages(svg, scene, actorMap);
  // 接口展开虚线框/锚点改由宿主 overlay（与 Stage IO 同层），不进主 SVG
  drawNotes(svg, scene, actorMap, handlers, tabScope);
  drawDecisions(svg, scene);
  drawStageRail(svg, scene);
  drawEnvironmentLabels(svg, scene, handlers, meta);
  drawChrome(svg, scene, meta, handlers);

  stampAllElements(svg);
  finalizeSvgViewport(svg, 12);
  return svg;
}
