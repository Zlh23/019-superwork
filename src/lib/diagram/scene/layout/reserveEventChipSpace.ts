import type { FlowScene, SceneMeta } from "../types";

/** Stage 标题下 event 芯片行高（含与下方内容的间隙） */
export const EVENT_CHIP_H = 22;
export const EVENT_CHIP_PAD = 8;
export const EVENT_CHIP_ROW = EVENT_CHIP_H + EVENT_CHIP_PAD;

function stageHasEventChips(scene: FlowScene, stageLabel: string): boolean {
  return (scene.tabGroups || []).some(
    (tg) => tg.stage === stageLabel && (tg.tabs?.length || 0) > 0,
  );
}

/** 把 y >= y0 的几何整体下移 dy */
function shiftSceneBelow(scene: FlowScene, y0: number, dy: number): void {
  if (!(dy > 0)) return;
  const hit = (y: number) => y >= y0 - 0.5;

  for (const m of scene.messages) {
    if (hit(m.y)) m.y += dy;
  }
  for (const n of scene.notes) {
    if (hit(n.box.y)) n.box.y += dy;
  }
  for (const a of scene.activations) {
    if (hit(a.box.y)) a.box.y += dy;
  }
  for (const f of scene.frames) {
    if (hit(f.box.y)) f.box.y += dy;
    if (f.sections) {
      for (const sec of f.sections) {
        if (hit(sec.y)) sec.y += dy;
      }
    }
  }
  for (const e of scene.environments) {
    // 顶边在切割线之上：只拉高底边；整盒在下方则整体下移
    if (hit(e.box.y)) {
      e.box.y += dy;
    } else if (e.box.y + e.box.height >= y0 - 0.5) {
      e.box.height += dy;
    }
  }
  for (const act of scene.actors) {
    if (hit(act.header.y)) act.header.y += dy;
    if (act.footer && hit(act.footer.y)) act.footer.y += dy;
    if (hit(act.lineY1)) act.lineY1 += dy;
    if (hit(act.lineY2)) act.lineY2 += dy;
  }
  for (const s of scene.stages) {
    if (s.box.y > y0 + 0.5) s.box.y += dy;
  }
  for (const sub of scene.substages || []) {
    if (hit(sub.box.y)) sub.box.y += dy;
  }
  for (const tg of scene.tabGroups || []) {
    if (hit(tg.box.y)) tg.box.y += dy;
  }
  scene.height += dy;
}

/**
 * 为打开的 Stage 预留 event 芯片行占位，避免芯片叠在下方消息/方法块上。
 * 须在 rhythm + materialize 之后调用（依赖最终 Y 与 tabGroups）。
 */
export function reserveEventChipSpace(
  scene: FlowScene,
  meta: SceneMeta,
): void {
  const cuts: number[] = [];
  for (const stage of scene.stages) {
    if (!meta.active.has(stage.label)) continue;
    if (!stageHasEventChips(scene, stage.label)) continue;
    cuts.push(stage.box.y + stage.box.height);
  }
  // 自下而上插入，避免先插上面的切口偏移下面的 y0
  cuts.sort((a, b) => b - a);
  for (const y0 of cuts) {
    shiftSceneBelow(scene, y0, EVENT_CHIP_ROW);
  }
}
