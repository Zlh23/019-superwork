import type { ActorNode, Rect, SceneMeta } from "../../types";

export function extractActors(
  svg: SVGSVGElement,
  meta: SceneMeta,
  colors: Record<string, string>,
): ActorNode[] {
  const byName = new Map<
    string,
    { headers: Rect[]; line: { y1: number; y2: number } | null }
  >();

  for (const text of svg.querySelectorAll("text.actor-box")) {
    const name = (text.textContent || "").trim();
    if (!name) continue;
    let box: Rect;
    try {
      const b = (text as SVGGraphicsElement).getBBox();
      // 取外层 rect 若有
      const group = text.closest("g");
      const rect = group?.querySelector("rect");
      if (rect) {
        const rb = rect.getBBox();
        box = { x: rb.x, y: rb.y, width: rb.width, height: rb.height };
      } else {
        box = { x: b.x, y: b.y, width: b.width, height: b.height };
      }
    } catch {
      continue;
    }
    const slot = byName.get(name) || { headers: [], line: null };
    slot.headers.push(box);
    byName.set(name, slot);
  }

  for (const line of svg.querySelectorAll("line.actor-line")) {
    const name =
      line.getAttribute("data-id") || line.getAttribute("name") || "";
    if (!name) continue;
    const y1 = parseFloat(line.getAttribute("y1") || "");
    const y2 = parseFloat(line.getAttribute("y2") || "");
    const x = parseFloat(line.getAttribute("x1") || "");
    if (![y1, y2, x].every(Number.isFinite)) continue;
    const slot = byName.get(name) || { headers: [], line: null };
    slot.line = { y1, y2 };
    if (!slot.headers.length) {
      slot.headers.push({ x: x - 20, y: y1 - 40, width: 40, height: 28 });
    }
    byName.set(name, slot);
  }

  const actors: ActorNode[] = [];
  for (const [name, slot] of byName) {
    const headers = slot.headers.slice().sort((a, b) => a.y - b.y);
    const header = headers[0];
    const footer = headers.length > 1 ? headers[headers.length - 1] : null;
    const centerX = header.x + header.width / 2;
    const envId = meta.moduleToEnv[name] || "";
    const kind = meta.exportNames.has(name)
      ? name.includes("__")
        ? "port"
        : "export"
      : envId
        ? "module"
        : "unknown";
    actors.push({
      id: name,
      name,
      envId,
      kind,
      color: colors[name] || "#9aa4b2",
      centerX,
      header,
      footer,
      lineY1: slot.line?.y1 ?? header.y + header.height,
      lineY2: slot.line?.y2 ?? (footer ? footer.y : header.y + 200),
    });
  }
  return actors.sort((a, b) => a.centerX - b.centerX);
}
