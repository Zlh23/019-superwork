/** 把 SVG 放进容器：可缩小、不可放大（≤100%）；有空位则居中 */

export function fitSvgToHostWidth(
  svg: SVGSVGElement,
  host: HTMLElement,
): void {
  if (!svg || !host) return;
  const size = measureNaturalSize(svg);
  if (!size) {
    svg.style.width = "auto";
    svg.style.height = "auto";
    svg.style.maxWidth = "100%";
    svg.style.maxHeight = "100%";
    return;
  }

  const maxW = Math.max(host.clientWidth || 0, 1);
  const maxH = Math.max(host.clientHeight || 0, 1);

  // 只缩不放：contain 且封顶 1
  let scale: number;
  if (maxH >= 80) {
    scale = Math.min(1, maxW / size.w, maxH / size.h);
  } else {
    scale = Math.min(1, maxW / size.w);
  }
  if (!(scale > 0) || !Number.isFinite(scale)) scale = 1;

  const w = Math.max(1, size.w * scale);
  const h = Math.max(1, size.h * scale);

  svg.removeAttribute("width");
  svg.removeAttribute("height");
  svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
  svg.style.width = `${w}px`;
  svg.style.height = `${h}px`;
  svg.style.maxWidth = "100%";
  svg.style.maxHeight = maxH >= 80 ? "100%" : "none";
  svg.style.display = "block";
  svg.style.flexShrink = "0";
  svg.style.margin = "0";

  // 空位居中；过大时仍可滚动
  host.style.display = "flex";
  host.style.alignItems = "center";
  host.style.justifyContent = "center";
}

function measureNaturalSize(
  svg: SVGSVGElement,
): { w: number; h: number } | null {
  const vb = svg.viewBox?.baseVal;
  let w = 0;
  let h = 0;
  if (vb && vb.width > 0 && vb.height > 0) {
    w = vb.width;
    h = vb.height;
  } else {
    w = Number.parseFloat(svg.getAttribute("width") || "") || 0;
    h = Number.parseFloat(svg.getAttribute("height") || "") || 0;
  }
  if (!w || !h) {
    try {
      const box = svg.getBBox();
      if (box.width > 0 && box.height > 0) {
        w = Math.max(w, box.width);
        h = Math.max(h, box.height);
      }
    } catch {
      /* ignore */
    }
  }
  if (!w || !h) return null;
  return { w, h };
}
