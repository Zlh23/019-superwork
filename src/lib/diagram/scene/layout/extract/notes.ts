import type { ActorNode, NoteNode, Rect, SceneMeta } from "../../types";
import { nearest } from "./nearest";

export function extractNotes(
  svg: SVGSVGElement,
  actors: ActorNode[],
  meta: SceneMeta,
): NoteNode[] {
  const centers = actors.map((a) => ({ name: a.id, x: a.centerX }));
  const out: NoteNode[] = [];
  let i = 0;
  for (const text of svg.querySelectorAll("text.noteText")) {
    const raw = (text.textContent || "").trim();
    if (!raw || raw === "§z") continue;
    if (meta.stages.includes(raw)) continue;
    if (actors.some((a) => a.name === raw)) continue;
    let box: Rect;
    try {
      const group = text.closest("g");
      const rect = group?.querySelector("rect");
      if (rect) {
        const b = rect.getBBox();
        box = { x: b.x, y: b.y, width: b.width, height: b.height };
      } else {
        const b = (text as SVGGraphicsElement).getBBox();
        box = { x: b.x, y: b.y, width: b.width, height: b.height };
      }
    } catch {
      continue;
    }
    const hit = nearest(centers, box.x + box.width / 2);
    const role = classifyNote(raw, meta);
    const eventName =
      role === "event" ? raw.replace(/^event\s+/i, "").trim() : "";
    const selfKey =
      hit?.name && eventName ? `${hit.name}.${eventName}` : "";
    out.push({
      id: `note-${i++}`,
      text: raw,
      actorId: hit?.name || null,
      box,
      role,
      selfRing: !!(selfKey && meta.selfEvents.has(selfKey)),
    });
  }
  return out;
}

function classifyNote(
  raw: string,
  meta: SceneMeta,
): NoteNode["role"] {
  if (/^async\/open\b/i.test(raw)) return "async-open";
  if (/^async\/close\b/i.test(raw)) return "async-close";
  if (/^await\/open\b/i.test(raw)) return "await-open";
  if (/^await\/close\b/i.test(raw)) return "await-close";
  if (/^(?:mount|unmount)\b/i.test(raw)) return "mount";
  if (/^event\s+/i.test(raw)) return "event";
  if (/^method\s+/i.test(raw)) return "method";
  if (/^sub\/stage\s+/i.test(raw)) return "substage";
  if (/^tabs\/group\s+/i.test(raw)) return "tabs-group";
  const plain = raw.replace(/\(\)\s*$/, "").trim();
  if (
    meta.humanLabels.has(raw) ||
    meta.humanLabels.has(plain) ||
    [...meta.humanLabels].some((h) => h === raw || h === plain)
  ) {
    return "human";
  }
  if (/^(?:start|finish|play|frame|tick)\(\)$/i.test(raw)) return "method";
  return "plain";
}

/** start() 人框下沿：遇到 mount / 带 · mount 的 method / async 开框 / finish */
export function isMountBoundaryNote(n: NoteNode): boolean {
  if (n.role === "mount" || n.role === "async-open" || n.role === "human-close") {
    return true;
  }
  if (n.role === "method" && /·\s*(?:mount|unmount)\b/i.test(n.text)) {
    return true;
  }
  return false;
}
