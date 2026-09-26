import type { ActorNode, MessageNode, SceneMeta } from "../../types";
import { nearest } from "./nearest";

export function extractMessages(
  svg: SVGSVGElement,
  actors: ActorNode[],
  meta: SceneMeta,
): MessageNode[] {
  const centers = actors.map((a) => ({ name: a.id, x: a.centerX }));
  const texts = [...svg.querySelectorAll("text.messageText")].filter(
    (t) => (t as HTMLElement).style.display !== "none",
  ) as SVGTextElement[];
  const shapes = [
    ...svg.querySelectorAll(
      '.messageLine0,.messageLine1,line[class*="messageLine"],path[class*="messageLine"]',
    ),
  ].filter((s) => (s as HTMLElement).style.display !== "none");

  const used = new Set<Element>();
  const out: MessageNode[] = [];

  for (const text of texts) {
    let ty: number;
    let tx = 0;
    try {
      const b = text.getBBox();
      ty = b.y + b.height / 2;
      tx = b.x + b.width / 2;
    } catch {
      continue;
    }
    let best: Element | null = null;
    let bestDist = 40;
    for (const shape of shapes) {
      if (used.has(shape)) continue;
      const geom = messageShapeGeom(shape);
      if (!geom) continue;
      const d = Math.abs(geom.y - ty);
      if (d < bestDist) {
        best = shape;
        bestDist = d;
      }
    }
    if (!best) continue;
    used.add(best);
    const geom = messageShapeGeom(best);
    if (!geom) continue;
    let { x1, x2, y } = geom;
    const label = (text.textContent || "").trim();
    const isEventSelf = /^event\s+/i.test(label);
    const isAsyncSelf = /^(coroutine|thread)\s*$/i.test(label.trim());
    const isSelfTick = isEventSelf || isAsyncSelf;
    // 自指消息：Mermaid 常画成 path；强制落到同一 Domain
    let from = nearest(centers, x1);
    let to = nearest(centers, x2);
    if (isSelfTick || (from && to && from.name === to.name) || Math.abs(x1 - x2) < 8) {
      const hit = nearest(centers, tx) || from || to;
      if (hit) {
        from = hit;
        to = hit;
        x1 = hit.x - 6;
        x2 = hit.x + 6;
      }
    }
    if (!from || !to) continue;
    const cls = best.getAttribute("class") || "";
    const dashed = /messageLine1|dotted/i.test(cls);
    const payloadHead = label
      .replace(/\s*·\s*event\s+.+$/i, "")
      .split(/\s*\/\s*/)[0]
      .trim();
    const isPayload =
      /^«[^»]+»$/.test(payloadHead) ||
      /^\{\{/.test(payloadHead) ||
      /^\$\{/.test(payloadHead);
    const crossEnv =
      meta.moduleToEnv[from.name] &&
      meta.moduleToEnv[to.name] &&
      meta.moduleToEnv[from.name] !== meta.moduleToEnv[to.name];
    const kind =
      isPayload && crossEnv
        ? "hop"
        : dashed
          ? "return"
          : label
            ? "call"
            : "other";
    out.push({
      id: `msg-tmp`,
      fromId: from.name,
      toId: to.name,
      label,
      y: Number.isFinite(y) ? y : ty,
      x1,
      x2,
      kind,
      dashed: kind === "hop" ? true : dashed,
      selfLoop: from.name === to.name && isSelfTick,
    });
  }
  return out
    .sort((a, b) => a.y - b.y)
    .map((m, idx) => ({
      ...m,
      id: `msg-${idx}`,
      // L3 已定身份；layout 只按 y 序对齐，不重造
      morphId: meta.messageMorphKeys?.[idx] || `msg-${idx}`,
    }));
}

/** line 用属性；自环 path 用 bbox */
function messageShapeGeom(
  shape: Element,
): { x1: number; x2: number; y: number } | null {
  const x1a = parseFloat(shape.getAttribute("x1") || "");
  const x2a = parseFloat(shape.getAttribute("x2") || "");
  const y1a = parseFloat(shape.getAttribute("y1") || "");
  const y2a = parseFloat(shape.getAttribute("y2") || "");
  if ([x1a, x2a, y1a].every(Number.isFinite)) {
    return {
      x1: x1a,
      x2: x2a,
      y: Number.isFinite(y2a) ? (y1a + y2a) / 2 : y1a,
    };
  }
  try {
    const b = (shape as SVGGraphicsElement).getBBox();
    if (!(b.width >= 0 && b.height >= 0)) return null;
    return {
      x1: b.x,
      x2: b.x + Math.max(b.width, 1),
      y: b.y + b.height / 2,
    };
  } catch {
    return null;
  }
}
