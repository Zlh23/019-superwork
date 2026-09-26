import type { ActorNode, EnvNode, Rect, SceneMeta } from "../../types";

function area(b: Rect): number {
  return Math.max(0, b.width) * Math.max(0, b.height);
}

export function extractEnvironments(
  svg: SVGSVGElement,
  actors: ActorNode[],
  meta: SceneMeta,
): EnvNode[] {
  const envNames = new Set(Object.values(meta.moduleToEnv));
  // 也扫 declare environment（meta 可能不全）
  for (const m of meta.source.matchAll(/^declare environment (.+)$/gm)) {
    envNames.add(m[1].trim());
  }

  const byName = new Map<string, EnvNode>();

  for (const text of svg.querySelectorAll("text")) {
    const name = (text.textContent || "").trim();
    if (!envNames.has(name)) continue;
    const group = text.closest("g");
    const rect = group?.querySelector("rect") as SVGRectElement | null;
    let box: Rect;
    try {
      if (rect) {
        const b = rect.getBBox();
        box = { x: b.x, y: b.y, width: b.width, height: b.height };
      } else {
        const b = (text as SVGGraphicsElement).getBBox();
        box = { x: b.x - 8, y: b.y - 4, width: b.width + 16, height: b.height + 8 };
      }
    } catch {
      continue;
    }
    // 折叠 stub 的 actor 标题也叫 env 名：盒很小。必须保留更大的 Mermaid box。
    const prev = byName.get(name);
    if (prev && area(prev.box) >= area(box)) continue;

    const actorIds = actors.filter((a) => a.envId === name).map((a) => a.id);
    const exportIds = actorIds.filter((id) => meta.exportNames.has(id));
    byName.set(name, { id: name, name, box, actorIds, exportIds });
  }

  const found = [...byName.values()];

  // Mermaid 没画出标题时，用 actor 包围盒兜底
  for (const name of envNames) {
    if (byName.has(name)) continue;
    const members = actors.filter((a) => a.envId === name);
    if (!members.length) continue;
    const minX = Math.min(...members.map((a) => a.header.x)) - 8;
    const maxX = Math.max(
      ...members.map((a) => a.header.x + a.header.width),
    ) + 8;
    const minY = Math.min(...members.map((a) => a.header.y)) - 22;
    const maxY = Math.max(...members.map((a) => a.lineY2)) + 10;
    found.push({
      id: name,
      name,
      box: { x: minX, y: minY, width: maxX - minX, height: maxY - minY },
      actorIds: members.map((a) => a.id),
      exportIds: members
        .filter((a) => a.kind === "export" || a.kind === "port")
        .map((a) => a.id),
    });
  }
  return found.sort((a, b) => a.box.x - b.box.x);
}
