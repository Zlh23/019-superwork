import type { FlowScene, SceneMeta } from "../types";

/** Stage 标题下 event 芯片行高（历史常量；HTML 标签页后不再用于切口） */
export const EVENT_CHIP_H = 22;
export const EVENT_CHIP_PAD = 8;
export const EVENT_CHIP_ROW = EVENT_CHIP_H + EVENT_CHIP_PAD;

/**
 * 原为打开的 Stage 预留 event 芯片行占位。
 * event 已改到 HTML 标签页，不再插入切口。
 */
export function reserveEventChipSpace(
  _scene: FlowScene,
  _meta: SceneMeta,
): void {
  /* no-op */
}
