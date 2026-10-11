import { updateOverlay } from "./overlayNodes";
import { sceneIndex } from "./sceneIndex";
import type { FlowScene, Rect } from "../types";

import { el } from "./primitives";
import { captureSceneMapper, type SceneMapper } from "./viewport";
/** 与 Stage IO overlay 共用同一宿主 SVG 层 */
export const DIAGRAM_OVERLAY_CLASS = "flow-stage-rail-overlay";
const EXPAND_ROOT = "interface-expand-overlay";
import { EXPAND_ANCHOR_KIND } from "@/shared/diagramAnchors";

function mapBox(
  map: SceneMapper,
  box: Rect,
): Rect {
  const tl = map(box.x, box.y);
  const br = map(box.x + box.width, box.y + box.height);
  return {
    x: tl.x,
    y: tl.y,
    width: Math.max(4, br.x - tl.x),
    height: Math.max(4, br.y - tl.y),
  };
}

/** 展开框/锚点在宿主 overlay；伪代码在左栏。 */
function ensureOverlay(
  host: HTMLElement,
  sceneSvg: SVGSVGElement,
): SVGSVGElement {
  sceneSvg.style.position = "relative";
  sceneSvg.style.zIndex = "2";
  if (getComputedStyle(host).position === "static") {
    host.style.position = "relative";
  }
  let overlay = host.querySelector(
    `.${DIAGRAM_OVERLAY_CLASS}`,
  ) as SVGSVGElement | null;
  const hostW = Math.max(host.clientWidth, 1);
  const hostH = Math.max(host.clientHeight, 1);
  if (!overlay) {
    overlay = el("svg") as SVGSVGElement;
    overlay.setAttribute("class", DIAGRAM_OVERLAY_CLASS);
    overlay.style.position = "absolute";
    overlay.style.left = "0";
    overlay.style.top = "0";
    overlay.style.width = "100%";
    overlay.style.height = "100%";
    overlay.style.pointerEvents = "none";
    overlay.style.zIndex = "3";
    overlay.setAttribute("aria-hidden", "true");
    host.appendChild(overlay);
  }
  overlay.setAttribute("viewBox", `0 0 ${hostW} ${hostH}`);
  overlay.setAttribute("width", String(hostW));
  overlay.setAttribute("height", String(hostH));
  return overlay;
}

/**
 * 接口展开：虚线范围框 + 锚点（供左栏伪代码组拉虚线指向）。
 * 不用角标；正文在 Layout 左栏阅读界面。
 */
export function mountInterfaceExpandOverlay(
  host: HTMLElement,
  sceneSvg: SVGSVGElement,
  scene: FlowScene,
  map: SceneMapper = captureSceneMapper(sceneSvg, host),
): void {
  const overlay = ensureOverlay(host, sceneSvg);
  const previous = new Map(Array.from(overlay.querySelectorAll(`[data-kind="${EXPAND_ROOT}"]`)).map(node => [node.getAttribute('data-id'), node]));
  host.querySelector(".interface-callout-rail")?.remove();
  host.style.minHeight = "";
  host.style.height = "";
  overlay.style.height = "100%";

  const hostOrigin = host.getBoundingClientRect();
  const svgRect = sceneSvg.getBoundingClientRect();
  const svgBand: Rect = {
    x: svgRect.left - hostOrigin.left,
    y: svgRect.top - hostOrigin.top,
    width: svgRect.width,
    height: svgRect.height,
  };

  const hasExpand = scene.notes.some(
    (note) => note.role === "interface" && note.expand,
  );
  if (!hasExpand) {
    previous.forEach(node => node.remove());
    window.dispatchEvent(new CustomEvent("pseudo-diagram-connectors"));
    return;
  }

  const actorMap = new Map(scene.actors.map((a) => [a.id, a]));
  for (const a of scene.actors) {
    if (a.name && !actorMap.has(a.name)) actorMap.set(a.name, a);
  }

  const messageBounds = (sceneIndex(sceneSvg).byKind.get("message") || []).map(node => {
    const rect = node.getBoundingClientRect();
    return { y: rect.top - hostOrigin.top, height: rect.height };
  });

  for (const note of scene.notes) {
    if (note.role !== "interface" || !note.expand) continue;
    const actor = note.actorId ? actorMap.get(note.actorId) : null;
    if (!actor || actor.kind !== "module" || !actor.envId) continue;

    const expand = note.expand;
    const color = actor.color || "#9aa4b2";
    const target = note.interfaceTarget;
    if (!target) continue;
    const interfaceName = target.interface;
    const root = el("g", {
      "data-kind": EXPAND_ROOT, "data-id": note.id, "data-interface": interfaceName, "data-actor": actor.id,
      "data-env": target.envName, "data-domain": target.domain,
    });

    const segments = expand.segments?.length ? expand.segments : [note.box];
    for (const segment of segments) {
      const mapped = mapBox(map, segment);
      let top = mapped.y;
      let bottom = mapped.y + mapped.height;
      const bandBottom = svgBand.y + svgBand.height;
      messageBounds.forEach(({y, height}) => {
        if (y < mapped.y - 12 || y >= bandBottom - 2) return;
        top = Math.min(top, y - 6);
        bottom = Math.max(bottom, y + height + 10);
      });
      const box = {
        x: mapped.x,
        y: top,
        width: mapped.width,
        height: Math.max(36, bottom - top),
      };
      const radius = Math.min(8, box.width / 4, box.height / 4);
      const bracket = el("path", {
        "data-kind": "interface-expand-frame",
        "d": [
          `M ${box.x} ${box.y + radius}`,
          `Q ${box.x} ${box.y} ${box.x + radius} ${box.y}`,
          `H ${box.x + box.width - radius}`,
          `Q ${box.x + box.width} ${box.y} ${box.x + box.width} ${box.y + radius}`,
          `M ${box.x} ${box.y + box.height - radius}`,
          `Q ${box.x} ${box.y + box.height} ${box.x + radius} ${box.y + box.height}`,
          `H ${box.x + box.width - radius}`,
          `Q ${box.x + box.width} ${box.y + box.height} ${box.x + box.width} ${box.y + box.height - radius}`,
        ].join(" "),
        "fill": "none", "stroke": color, "stroke-opacity": "0.75", "stroke-width": "1.5",
        "stroke-dasharray": "7 5", "stroke-linecap": "round", "stroke-linejoin": "round",
      });
      root.appendChild(bracket);
    }

    (expand.groups || []).forEach((group, groupIndex) => {
      if (!group.anchor) return;
      const anchor = map(group.anchor.x, group.anchor.y);
      const mark = el("circle", {
        "data-kind": EXPAND_ANCHOR_KIND, "data-group": groupIndex, "data-interface": interfaceName,
        "data-env": target.envName, "data-domain": target.domain, "data-color": color,
        "data-anchor-kind": "activation", "cx": anchor.x, "cy": anchor.y, "r": "3.5", "fill": color,
        "fill-opacity": "0.9", "stroke": "#0e1217", "stroke-width": "1",
      });
      root.appendChild(mark);
    });

    const current = previous.get(note.id);
    if (current) { updateOverlay(current, root); previous.delete(note.id); }
    else overlay.appendChild(root);
  }

  previous.forEach(node => node.remove());
  window.dispatchEvent(new CustomEvent("pseudo-diagram-connectors"));
}
