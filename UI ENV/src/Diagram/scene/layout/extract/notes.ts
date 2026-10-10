import type { NoteNode, SceneMeta } from "../../types";

export function classifyNote(
  raw: string,
  meta: SceneMeta,
): NoteNode["role"] {
  if (/^async\/open\b/i.test(raw)) return "async-open";
  if (/^async\/close\b/i.test(raw)) return "async-close";
  if (/^await\/open\b/i.test(raw)) return "await-open";
  if (/^await\/close\b/i.test(raw)) return "await-close";
  if (/^(?:mount|unmount)\b/i.test(raw)) return "mount";
  if (/^in-event\s+/i.test(raw)) return "event-in";
  if (/^out-event\s+/i.test(raw)) return "event-out";
  if (/^event\s+/i.test(raw)) return "event";
  if (/^interface-step\s+/i.test(raw)) return "interface-step";
  if (/^interface\s+/i.test(raw)) return "interface";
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
  if (/^(?:start|finish|play|frame|tick)\(\)$/i.test(raw)) return "interface";
  return "plain";
}

/** start() 人框下沿：遇到 mount / 带 · mount 的 interface / async 开框 / finish */
export function isMountBoundaryNote(n: NoteNode): boolean {
  if (n.role === "mount" || n.role === "async-open" || n.role === "human-close") {
    return true;
  }
  if (n.role === "interface" && /·\s*(?:mount|unmount)\b/i.test(n.text)) {
    return true;
  }
  return false;
}
