type NoteLike = {
  id: string;
  role?: string;
  box: { x: number; y: number; width: number; height: number };
};

type SceneLike = { notes: NoteLike[] };

/** 贴 interface 框时：字抬到框顶之上/框底之下，X 偏向开阔段，避免压进框内 */
export function labelPlacementForMessage(
  scene: SceneLike,
  msg: {
    y: number;
    targetInterfaceNoteId?: string;
    interfaceEndX?: number;
  },
  openX1: number,
  openX2: number,
  fontSize: number,
  textChars: number,
): { midX: number; aboveY: number; belowY: number } {
  const gap = 8;
  let midX = (openX1 + openX2) / 2;
  let aboveY = msg.y - gap;
  let belowY = msg.y + gap;
  const note = msg.targetInterfaceNoteId
    ? scene.notes.find((n) => n.id === msg.targetInterfaceNoteId)
    : null;
  if (!note || note.role !== "interface") {
    return { midX, aboveY, belowY };
  }
  aboveY = note.box.y - 5;
  belowY = note.box.y + note.box.height + 5;
  const tip =
    msg.interfaceEndX != null ? msg.interfaceEndX : (openX1 + openX2) / 2;
  const other =
    Math.abs(openX1 - tip) >= Math.abs(openX2 - tip) ? openX1 : openX2;
  const toward = other >= tip ? 1 : -1;
  const half = Math.max(textChars, 1) * fontSize * 0.32;
  const span = Math.abs(other - tip);
  midX = tip + toward * Math.max(half + 12, span * 0.55);
  const lo = Math.min(tip, other) + 4;
  const hi = Math.max(tip, other) - 4;
  if (hi > lo) midX = Math.min(hi, Math.max(lo, midX));
  return { midX, aboveY, belowY };
}
