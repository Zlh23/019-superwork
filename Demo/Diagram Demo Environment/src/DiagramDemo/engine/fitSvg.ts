/**
 * 把 SVG 放进宿主：默认 contain（宽高都不超出，最大 100% 视口）。
 * leftPad/rightPad 为主图两侧预留。
 */

export function fitSvgToHost(
  svg: SVGSVGElement,
  host: HTMLElement,
  options: {
    fill?: boolean;
    contain?: boolean;
    leftPad?: number;
    rightPad?: number;
  } = {},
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

  const leftPad = Math.max(0, options.leftPad || 0);
  const rightPad = Math.max(0, options.rightPad || 0);
  const hostW = host.clientWidth || 0;
  const hostH = host.clientHeight || 0;
  const maxW = Math.max(hostW - leftPad - rightPad, 1);
  // If host has no height yet, fall back to natural SVG height to avoid squashing
  const maxH = Math.max(hostH, size.h, 1);

  const contain = options.contain !== false;
  let scale: number;
  if (contain) {
    // Scale up to fill ~70% of viewport while maintaining aspect ratio
    const targetW = maxW * 0.7;
    const targetH = maxH * 0.7;
    scale = Math.min(targetW / size.w, targetH / size.h);
  } else if (options.fill) {
    scale = maxW / size.w;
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
  svg.style.maxHeight = "100%";
  svg.style.display = "block";
  svg.style.flexShrink = "0";
  svg.style.margin = "0";

  host.style.display = "flex";
  host.style.alignItems = "center";
  host.style.justifyContent = "center";
  host.style.paddingLeft = leftPad ? `${leftPad}px` : "";
  host.style.paddingRight = rightPad ? `${rightPad}px` : "";
  host.style.boxSizing = "border-box";
  host.style.overflow = contain ? "hidden" : "auto";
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