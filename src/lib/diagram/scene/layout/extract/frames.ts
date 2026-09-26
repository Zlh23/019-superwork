import type { ActorNode, FrameNode } from "../../types";

export function extractFrames(svg: SVGSVGElement, actors: ActorNode[]): FrameNode[] {
  const out: FrameNode[] = [];
  let i = 0;
  // Mermaid sequence：alt/opt/loop/par 由 line.loopLine 围成框，不是 rect
  for (const text of svg.querySelectorAll("text.labelText")) {
    const kindRaw = (text.textContent || "").trim().toLowerCase();
    if (!/^(alt|opt|loop|par|critical|break)$/.test(kindRaw)) continue;
    const group = text.closest("g");
    if (!group) continue;

    const lines = [...group.querySelectorAll("line.loopLine")];
    if (!lines.length) continue;

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    const horizYs: number[] = [];
    for (const line of lines) {
      const x1 = parseFloat(line.getAttribute("x1") || "");
      const y1 = parseFloat(line.getAttribute("y1") || "");
      const x2 = parseFloat(line.getAttribute("x2") || "");
      const y2 = parseFloat(line.getAttribute("y2") || "");
      if (![x1, y1, x2, y2].every(Number.isFinite)) continue;
      minX = Math.min(minX, x1, x2);
      maxX = Math.max(maxX, x1, x2);
      minY = Math.min(minY, y1, y2);
      maxY = Math.max(maxY, y1, y2);
      if (Math.abs(y1 - y2) < 1.5 && Math.abs(x2 - x1) > 20) {
        horizYs.push(y1);
      }
    }
    if (!Number.isFinite(minX) || maxY - minY < 16) continue;

    const kind = (
      kindRaw === "critical" || kindRaw === "break" ? "other" : kindRaw
    ) as FrameNode["kind"];

    // loopText / sectionTitle：条件标签；中间水平线 = else/and 分割
    const condLabels = [...group.querySelectorAll("text.loopText, text.sectionTitle")]
      .map((t) => (t.textContent || "").trim())
      .filter(Boolean);

    const uniqHoriz = [...new Set(horizYs.map((y) => Math.round(y * 10) / 10))]
      .sort((a, b) => a - b);
    // 顶边/底边之外的中间横线才是分隔
    const dividers = uniqHoriz.filter(
      (y) => y > minY + 8 && y < maxY - 8,
    );

    const sections: Array<{ label: string; y: number }> = [];
    // 第一条件贴顶；其余贴分隔线
    if (condLabels[0]) {
      sections.push({ label: condLabels[0], y: minY });
    }
    for (let si = 0; si < dividers.length; si++) {
      sections.push({
        label: condLabels[si + 1] || "",
        y: dividers[si],
      });
    }

    const title =
      kindRaw + (condLabels[0] ? ` ${condLabels[0]}` : "");

    out.push({
      id: `frame-${i++}`,
      kind,
      label: title,
      box: {
        x: minX,
        y: minY,
        width: maxX - minX,
        height: maxY - minY,
      },
      domainId: null, // 跨多 Domain，折叠 env 时不跟着某个 Domain 消失
      sections,
    });
  }
  return out;
}
