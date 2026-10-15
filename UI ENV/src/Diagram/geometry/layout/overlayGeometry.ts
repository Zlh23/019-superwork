import type { FlowScene, MessageNode, Rect } from "../types.ts";
import { estimateLabelWidth, UI_FONT_SIZE } from "../metrics.ts";

export type OverlayObstacle = NonNullable<FlowScene["overlayObstacles"]>[number];

const wireBox = (x1: number, x2: number, y: number): Rect => ({
  x: Math.min(x1, x2),
  y: y - 2,
  width: Math.max(4, Math.abs(x2 - x1)),
  height: 4,
});

const labelBox = (x: number, y: number, text: string, fontSize: number): Rect => {
  const w = estimateLabelWidth(text, fontSize);
  const h = fontSize + 8;
  return { x: x - w / 2, y: y - h / 2, width: w, height: h };
};

/** Self-loop 标签使用 start-anchored 几何：x = actor.centerX + 22, y = msg.y + 1 (middle baseline) */
const selfLoopLabelBox = (actorX: number, msgY: number, text: string, fontSize: number): Rect => {
  const w = estimateLabelWidth(text, fontSize);
  const h = fontSize + 8;
  return { x: actorX + 22, y: msgY + 1 - h / 2, width: w, height: h };
};

const curveBox = (
  x1: number, y1: number, x2: number, y2: number,
  points?: Array<{ x: number; y: number }>,
): Rect => {
  let minX = Math.min(x1, x2);
  let maxX = Math.max(x1, x2);
  let minY = Math.min(y1, y2);
  let maxY = Math.max(y1, y2);
  if (points) {
    for (const p of points) {
      minX = Math.min(minX, p.x);
      maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y);
      maxY = Math.max(maxY, p.y);
    }
  }
  return { x: minX, y: minY, width: Math.max(4, maxX - minX), height: Math.max(4, maxY - minY) };
};

/** 从最终 labelPlacement 提取标签障碍；处理 selfLoop、call/return 与 hop payload/port 标签。 */
const messageLabelObstacles = (scene: FlowScene): OverlayObstacle[] => {
  const out: OverlayObstacle[] = [];
  const actorMap = new Map(scene.actors.map(a => [a.id, a]));
  for (const message of scene.messages) {
    if (!message.label) continue;
    // Self-loop：renderer 使用 start-anchored 几何，不使用 labelPlacement
    if (message.selfLoop) {
      const fromActor = actorMap.get(message.fromId);
      if (!fromActor || fromActor.kind === "env-stub") continue;
      const raw = String(message.label || "").trim();
      const shown = /^event\s+/i.test(raw)
        ? "event " + raw.replace(/^event\s+/i, "").trim()
        : raw;
      if (!shown) continue;
      out.push({
        id: `label:${message.id}`,
        kind: "label",
        box: selfLoopLabelBox(fromActor.centerX, message.y, shown, UI_FONT_SIZE),
      });
      continue;
    }
    const place = message.labelPlacement;
    if (!place) continue;
    // 常规标签（call/return 及非 hop 类型）
    if (message.kind !== "hop") {
      out.push({
        id: `label:${message.id}`,
        kind: "label",
        box: labelBox(place.midX, place.aboveY, message.label, UI_FONT_SIZE),
      });
    } else {
      // hop：payload 在上方、port 在下方
      out.push({
        id: `label:${message.id}:payload`,
        kind: "label",
        box: labelBox(place.midX, place.aboveY, message.label, UI_FONT_SIZE),
      });
      out.push({
        id: `label:${message.id}:port`,
        kind: "label",
        box: labelBox(place.midX, place.belowY, message.label, UI_FONT_SIZE),
      });
    }
  }
  return out;
};

/** 在 Control Flow 所有几何稳定后保存 overlay 路由所需的唯一占位快照。 */
export function retainOverlayGeometry(scene: FlowScene): void {
  scene.overlayObstacles = [
    ...scene.actors.flatMap((actor) => [
      { id: `${actor.id}:head`, kind: "node" as const, box: { ...actor.header } },
      ...(actor.footer
        ? [{ id: `${actor.id}:foot`, kind: "node" as const, box: { ...actor.footer } }]
        : []),
    ]),
    ...scene.notes.map((note) => ({
      id: note.id,
      kind: "node" as const,
      box: { ...note.box },
    })),
    ...(scene.decisions || []).map((decision) => ({
      id: decision.id,
      kind: "node" as const,
      box: {
        x: decision.cx - decision.rx,
        y: decision.cy - decision.ry,
        width: decision.rx * 2,
        height: decision.ry * 2,
      },
    })),
    ...(scene.activations || []).map((activation, index) => ({
      id: `activation:${index}`,
      kind: "activation" as const,
      box: { ...activation.box },
    })),
    ...scene.messages.map((message) => ({
      id: message.id,
      kind: "wire" as const,
      box: wireBox(message.x1, message.x2, message.y),
    })),
    ...messageLabelObstacles(scene),
    ...(scene.stageRail?.curves || []).map((curve) => ({
      id: `stagerail:${curve.id}`,
      kind: "wire" as const,
      box: curveBox(curve.x1, curve.y1, curve.x2, curve.y2, curve.points),
    })),
  ];
}
