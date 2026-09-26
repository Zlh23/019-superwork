import type { ActorNode, FlowScene, Rect } from "../types";
import { fitActorTagBox } from "../render/primitives";

/** 标签盒与生命线对齐：头底 / 脚顶接上 lineY */
export function applyActorTagGeometry(actors: ActorNode[]): void {
  for (const a of actors) {
    if (a.kind === "env-stub") continue;
    a.header = fitActorTagBox(a.header, a.name, a.centerX, "header");
    a.lineY1 = a.header.y + a.header.height;
    if (a.footer) {
      a.footer = fitActorTagBox(a.footer, a.name, a.centerX, "footer");
      a.lineY2 = a.footer.y;
    }
  }
}

/**
 * 压缩相邻 Domain/时间轴水平间距（及夹在中间的一切 x）。
 * factor&lt;1：间距按比例缩短；Environment 间距一并变紧。
 */
export function compressHorizontalGaps(
  scene: FlowScene,
  factor = 0.82,
): void {
  const lanes = [
    ...new Set(
      scene.actors
        .filter((a) => !a.id.startsWith("__env__:"))
        .map((a) => a.centerX),
    ),
  ].sort((a, b) => a - b);
  if (lanes.length < 2 || factor >= 0.999) return;

  const mapped = new Map<number, number>();
  let cursor = lanes[0];
  mapped.set(lanes[0], cursor);
  for (let i = 1; i < lanes.length; i++) {
    cursor += (lanes[i] - lanes[i - 1]) * factor;
    mapped.set(lanes[i], cursor);
  }

  const remapX = (x: number): number => {
    if (mapped.has(x)) return mapped.get(x)!;
    if (x <= lanes[0]) return x - lanes[0] + mapped.get(lanes[0])!;
    const last = lanes[lanes.length - 1];
    if (x >= last) return x - last + mapped.get(last)!;
    for (let i = 1; i < lanes.length; i++) {
      const a = lanes[i - 1];
      const b = lanes[i];
      if (x <= b) {
        const t = (x - a) / (b - a || 1);
        return mapped.get(a)! + t * (mapped.get(b)! - mapped.get(a)!);
      }
    }
    return x;
  };

  const mapBox = (box: Rect) => {
    const x1 = remapX(box.x);
    const x2 = remapX(box.x + box.width);
    box.x = x1;
    box.width = Math.max(4, x2 - x1);
  };

  for (const a of scene.actors) {
    a.centerX = remapX(a.centerX);
    mapBox(a.header);
    if (a.footer) mapBox(a.footer);
  }
  for (const e of scene.environments) mapBox(e.box);
  for (const m of scene.messages) {
    m.x1 = remapX(m.x1);
    m.x2 = remapX(m.x2);
  }
  for (const n of scene.notes) mapBox(n.box);
  for (const s of scene.stages) mapBox(s.box);
  for (const s of scene.substages) mapBox(s.box);
  for (const t of scene.tabGroups) mapBox(t.box);
  for (const f of scene.frames) mapBox(f.box);
  for (const act of scene.activations) mapBox(act.box);
  scene.width = Math.max(120, remapX(scene.width));
}
