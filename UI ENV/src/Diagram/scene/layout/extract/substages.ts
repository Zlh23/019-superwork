import type { NoteNode, SceneMeta, SubStageNode } from "../../types";

export function extractSubStages(
  notes: NoteNode[],
  meta: SceneMeta,
  page: { left: number; width: number },
): SubStageNode[] {
  const out: SubStageNode[] = [];
  // 比 stage 稍窄：左右各缩进
  const inset = 28;
  const x = page.left + inset;
  const width = Math.max(64, page.width - inset * 2);
  const h = 24;
  for (const note of notes) {
    if (note.role !== "substage") continue;
    const key = note.text.replace(/^sub\/stage\s+/i, "").trim();
    if (!key) continue;
    const label =
      meta.substageLabels[key] || key.split("|").slice(1).join("|") || key;
    const y = note.box.y + (note.box.height - h) / 2;
    out.push({
      id: key,
      label,
      actorId: note.actorId,
      box: { x, y, width, height: h },
    });
  }
  return out.sort((a, b) => a.box.y - b.box.y);
}
