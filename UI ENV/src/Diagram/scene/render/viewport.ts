import { SCENE_BG } from "./primitives";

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
