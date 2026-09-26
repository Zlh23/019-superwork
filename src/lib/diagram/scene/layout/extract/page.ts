export function measurePageSpan(svg: SVGSVGElement): { left: number; width: number } {
  let left = Infinity;
  let right = -Infinity;
  for (const node of svg.querySelectorAll("rect,line,text")) {
    try {
      const b = (node as SVGGraphicsElement).getBBox();
      if (!b.width && !b.height) continue;
      left = Math.min(left, b.x);
      right = Math.max(right, b.x + b.width);
    } catch {
      /* ignore */
    }
  }
  if (!Number.isFinite(left)) {
    left = 0;
    right = 800;
  }
  left -= 24;
  right += 24;
  return { left, width: Math.max(80, right - left) };
}
