import type { FlowScene, Rect } from "../types.ts";

export type OverlayObstacle = NonNullable<FlowScene["overlayObstacles"]>[number];

const wireBox = (x1: number, x2: number, y: number): Rect => ({
  x: Math.min(x1, x2),
  y: y - 2,
  width: Math.max(4, Math.abs(x2 - x1)),
  height: 4,
});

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
  ];
}
