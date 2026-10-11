import { SCENE_BG } from "./primitives.ts";

/** 用内容包围盒设 viewBox，四周留白；宽高属性与之对齐供 fit。可在挂载后重调。 */
export function finalizeSvgViewport(svg: SVGSVGElement, pad = 24): void {
  let box: DOMRect;
  try {
    box = svg.getBBox();
  } catch {
    return;
  }
  if (!(box.width > 0 && box.height > 0) || !Number.isFinite(box.x)) return;
  const x = box.x - pad;
  const y = box.y - pad;
  const w = box.width + pad * 2;
  const h = box.height + pad * 2;
  svg.setAttribute("viewBox", `${x} ${y} ${w} ${h}`);
  svg.setAttribute("width", String(Math.ceil(w)));
  svg.setAttribute("height", String(Math.ceil(h)));
  svg.style.background = SCENE_BG;
  svg.style.display = "block";
}

export type SceneMapper = (x: number, y: number) => { x: number; y: number };

/** One screen snapshot for a complete Overlay layout pass. */
export function captureSceneMapper(svg: SVGSVGElement, host: HTMLElement): SceneMapper {
  const ctm = svg.getScreenCTM();
  const hostRect = host.getBoundingClientRect();
  return (x, y) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return { x: 0, y: 0 };
    if (!ctm || !Number.isFinite(hostRect.left) || !Number.isFinite(hostRect.top)) return { x, y };
    const pt = svg.createSVGPoint();
    pt.x = x;
    pt.y = y;
    const sp = pt.matrixTransform(ctm);
    return { x: sp.x - hostRect.left, y: sp.y - hostRect.top };
  };
}

export function sceneToHost(svg: SVGSVGElement, host: HTMLElement, x: number, y: number) {
  return captureSceneMapper(svg, host)(x, y);
}
