import type { FlowScene, Rect } from "../types";

const NS = "http://www.w3.org/2000/svg";
/** 与 Stage IO overlay 共用同一宿主 SVG 层 */
export const DIAGRAM_OVERLAY_CLASS = "flow-stage-rail-overlay";
const EXPAND_ROOT = "interface-expand-overlay";
export const EXPAND_ANCHOR_KIND = "interface-expand-anchor";

function el(name: string): SVGElement {
  return document.createElementNS(NS, name);
}

function sceneToHost(
  svg: SVGSVGElement,
  host: HTMLElement,
  x: number,
  y: number,
): { x: number; y: number } {
  const ctm = svg.getScreenCTM();
  const hostRect = host.getBoundingClientRect();
  if (!ctm) return { x, y };
  const pt = svg.createSVGPoint();
  pt.x = x;
  pt.y = y;
  const sp = pt.matrixTransform(ctm);
  return { x: sp.x - hostRect.left, y: sp.y - hostRect.top };
}

function mapBox(
  svg: SVGSVGElement,
  host: HTMLElement,
  box: Rect,
): Rect {
  const tl = sceneToHost(svg, host, box.x, box.y);
  const br = sceneToHost(svg, host, box.x + box.width, box.y + box.height);
  return {
    x: tl.x,
    y: tl.y,
    width: Math.max(4, br.x - tl.x),
    height: Math.max(4, br.y - tl.y),
  };
}

function mapPoint(
  svg: SVGSVGElement,
  host: HTMLElement,
  p: { x: number; y: number },
): { x: number; y: number } {
  return sceneToHost(svg, host, p.x, p.y);
}

function interfaceNameOf(note: FlowScene["notes"][0]): string {
  return note.text
    .replace(/^(?:interface|method)\s+/i, "")
    .replace(/\s*·\s*.*$/, "")
    .trim();
}

/** 展开框/锚点在宿主 overlay；伪代码在左栏。保留空实现供 IO 避让查询兼容。 */
export function expandObstaclesInHost(_host: HTMLElement): Rect[] {
  return [];
}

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
 * 不用角标；正文在 Layout 左栏读面。
 */
export function mountInterfaceExpandOverlay(
  host: HTMLElement,
  sceneSvg: SVGSVGElement,
  scene: FlowScene,
): void {
  const overlay = ensureOverlay(host, sceneSvg);
  overlay
    .querySelectorAll(`[data-kind="${EXPAND_ROOT}"]`)
    .forEach((node) => node.remove());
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
    window.dispatchEvent(new CustomEvent("pseudo-diagram-connectors"));
    return;
  }

  const actorMap = new Map(scene.actors.map((a) => [a.id, a]));
  for (const a of scene.actors) {
    if (a.name && !actorMap.has(a.name)) actorMap.set(a.name, a);
  }

  for (const note of scene.notes) {
    if (note.role !== "interface" || !note.expand) continue;
    const actor = note.actorId ? actorMap.get(note.actorId) : null;
    if (!actor || actor.kind !== "module" || !actor.envId) continue;

    const expand = note.expand;
    const color = actor.color || "#9aa4b2";
    const interfaceName = expand.title || interfaceNameOf(note);
    const root = el("g");
    root.setAttribute("data-kind", EXPAND_ROOT);
    root.setAttribute("data-interface", interfaceName);
    root.setAttribute("data-actor", actor.id);
    root.setAttribute("data-env", actor.envId);
    root.setAttribute("data-domain", actor.name);

    const segments = expand.segments?.length ? expand.segments : [note.box];
    for (const segment of segments) {
      const mapped = mapBox(sceneSvg, host, segment);
      let top = mapped.y;
      let bottom = mapped.y + mapped.height;
      const bandBottom = svgBand.y + svgBand.height;
      sceneSvg.querySelectorAll("[data-kind='message']").forEach((node) => {
        const r = node.getBoundingClientRect();
        const y = r.top - hostOrigin.top;
        if (y < mapped.y - 12 || y >= bandBottom - 2) return;
        top = Math.min(top, y - 6);
        bottom = Math.max(bottom, y + r.height + 10);
      });
      const box = {
        x: mapped.x,
        y: top,
        width: mapped.width,
        height: Math.max(36, bottom - top),
      };
      const radius = Math.min(8, box.width / 4, box.height / 4);
      const bracket = el("path");
      bracket.setAttribute("data-kind", "interface-expand-frame");
      bracket.setAttribute(
        "d",
        [
          `M ${box.x} ${box.y + radius}`,
          `Q ${box.x} ${box.y} ${box.x + radius} ${box.y}`,
          `H ${box.x + box.width - radius}`,
          `Q ${box.x + box.width} ${box.y} ${box.x + box.width} ${box.y + radius}`,
          `M ${box.x} ${box.y + box.height - radius}`,
          `Q ${box.x} ${box.y + box.height} ${box.x + radius} ${box.y + box.height}`,
          `H ${box.x + box.width - radius}`,
          `Q ${box.x + box.width} ${box.y + box.height} ${box.x + box.width} ${box.y + box.height - radius}`,
        ].join(" "),
      );
      bracket.setAttribute("fill", "none");
      bracket.setAttribute("stroke", color);
      bracket.setAttribute("stroke-opacity", "0.75");
      bracket.setAttribute("stroke-width", "1.5");
      bracket.setAttribute("stroke-dasharray", "7 5");
      bracket.setAttribute("stroke-linecap", "round");
      bracket.setAttribute("stroke-linejoin", "round");
      root.appendChild(bracket);
    }

    (expand.groups || []).forEach((group, groupIndex) => {
      if (!group.anchor) return;
      const anchor = mapPoint(sceneSvg, host, group.anchor);
      const mark = el("circle");
      mark.setAttribute("data-kind", EXPAND_ANCHOR_KIND);
      mark.setAttribute("data-group", String(groupIndex));
      mark.setAttribute("data-interface", interfaceName);
      mark.setAttribute("data-env", actor.envId);
      mark.setAttribute("data-domain", actor.name);
      mark.setAttribute("data-color", color);
      mark.setAttribute("data-anchor-kind", "activation");
      mark.setAttribute("cx", String(anchor.x));
      mark.setAttribute("cy", String(anchor.y));
      mark.setAttribute("r", "3.5");
      mark.setAttribute("fill", color);
      mark.setAttribute("fill-opacity", "0.9");
      mark.setAttribute("stroke", "#0e1217");
      mark.setAttribute("stroke-width", "1");
      root.appendChild(mark);
    });

    overlay.appendChild(root);
  }

  window.dispatchEvent(new CustomEvent("pseudo-diagram-connectors"));
}
