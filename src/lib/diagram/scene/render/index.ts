import type { FlowScene, SceneMeta } from "../types";
import type { RenderHandlers } from "./handlers";
export type { RenderHandlers } from "./handlers";
import { NS, arrowMarker, el } from "./primitives";
import { finalizeSvgViewport } from "./viewport";
export { finalizeSvgViewport } from "./viewport";
import { stampAllElements } from "./element";
import { drawLifelines } from "./layers/lifelines";
import { drawTabWraps } from "./layers/tabWraps";
import { drawEnvironments } from "./layers/environments";
import { drawFrames } from "./layers/frames";
import { drawActors } from "./layers/actors";
import { drawActivations } from "./layers/activations";
import { drawMessages } from "./layers/messages";
import { drawNotes } from "./layers/notes";
import { drawChrome } from "./chrome";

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
  svg.style.background = "#1c1f24";
  svg.style.fontFamily =
    "ui-sans-serif, system-ui, -apple-system, Segoe UI, sans-serif";

  const defs = el("defs");
  defs.appendChild(arrowMarker("arrow-call", "#e8eaed"));
  defs.appendChild(arrowMarker("arrow-hop", "#e8eaed"));
  defs.appendChild(arrowMarker("arrow-return", "#9aa4b2"));
  defs.appendChild(arrowMarker("arrow-colored", "#e8eaed"));
  defs.appendChild(arrowMarker("arrow-stub", "#e8eaed"));
  svg.appendChild(defs);

  const actorMap = new Map(scene.actors.map((a) => [a.id, a]));
  for (const a of scene.actors) {
    if (a.name && !actorMap.has(a.name)) actorMap.set(a.name, a);
    if (a.kind === "env-stub" && a.envId && !actorMap.has(a.envId)) {
      actorMap.set(a.envId, a);
    }
  }

  drawLifelines(svg, scene);
  drawTabWraps(svg, scene);
  drawEnvironments(svg, scene, handlers);
  drawFrames(svg, scene);
  drawActors(svg, scene, handlers);
  drawActivations(svg, scene, actorMap);
  drawMessages(svg, scene, actorMap);
  drawNotes(svg, scene, actorMap, handlers);
  drawChrome(svg, scene, meta, handlers);

  stampAllElements(svg);
  finalizeSvgViewport(svg, 24);
  return svg;
}
