import type { SceneMeta, StageNode } from "../../types";
import { measurePageSpan } from "./page";

export function extractStages(
  svg: SVGSVGElement,
  meta: SceneMeta,
  page?: { left: number; width: number },
): StageNode[] {
  const labels = new Set(meta.stages);
  const stageRects = [...svg.querySelectorAll("rect")].filter((rect) => {
    const fill = (rect.getAttribute("fill") || "").replace(/\s+/g, "").toLowerCase();
    return fill === "rgb(35,35,35)" || fill === "#232323";
  });

  const span = page || measurePageSpan(svg);
  const { left, width } = span;

  const out: StageNode[] = [];
  for (const textEl of svg.querySelectorAll("text.noteText")) {
    const label = (textEl.textContent || "").trim();
    if (!labels.has(label)) continue;
    let noteY = 0;
    try {
      noteY = (textEl as SVGGraphicsElement).getBBox().y;
    } catch {
      continue;
    }
    const stageRect = stageRects.find((rect) => {
      try {
        const box = rect.getBBox();
        return noteY >= box.y - 4 && noteY <= box.y + box.height;
      } catch {
        return false;
      }
    });
    const y = stageRect ? stageRect.getBBox().y : noteY - 4;
    out.push({
      id: label,
      label,
      box: { x: left, y, width, height: 28 },
    });
  }
  return out.sort((a, b) => a.box.y - b.box.y);
}
