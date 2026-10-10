import type { FlowScene, Rect } from "../types";

/** 时间线唯一垂直节奏：相邻「行」间距固定为 rowGap */
export function uniformVerticalRhythm(
  scene: FlowScene,
  opts: { rowGap: number; sameRowEps: number; adjacentStageGap?: number },
): void {
  type Band = {
    oldTop: number;
    oldBottom: number;
    height: number;
    apply: (newTop: number) => void;
    stage?: boolean;
  };

  const bands: Band[] = [];

  for (const m of scene.messages) {
    const y = m.y;
    bands.push({
      oldTop: y,
      oldBottom: y,
      height: 0,
      apply: (newTop) => {
        m.y = newTop;
      },
    });
  }
  for (const n of scene.notes) {
    const h = Math.max(4, n.box.height);
    bands.push({
      oldTop: n.box.y,
      oldBottom: n.box.y + h,
      height: h,
      apply: (newTop) => {
        n.box.y = newTop;
        n.box.height = h;
      },
    });
  }
  for (const s of scene.stages) {
    // height=0：仅作 stageAt 边界锚点，不占时序行高
    const h = Math.max(0, s.box.height);
    if (h < 1) {
      bands.push({
        oldTop: s.box.y,
        oldBottom: s.box.y,
        height: 0,
        stage: true,
        apply: (newTop) => {
          s.box.y = newTop;
          s.box.height = 0;
        },
      });
      continue;
    }
    bands.push({
      oldTop: s.box.y,
      oldBottom: s.box.y + h,
      height: h,
      stage: true,
      apply: (newTop) => {
        s.box.y = newTop;
        s.box.height = h;
      },
    });
  }
  // 离开菱形必须占真实时序行；漏掉会停在种子 Y，看起来浮在上方。
  for (const d of scene.decisions || []) {
    const h = Math.max(36, d.ry * 2 + 12);
    const oldTop = d.cy - h / 2;
    bands.push({
      oldTop,
      oldBottom: oldTop + h,
      height: h,
      apply: (newTop) => {
        d.cy = newTop + h / 2;
      },
    });
  }

  bands.sort((a, b) => a.oldTop - b.oldTop || a.oldBottom - b.oldBottom);
  if (!bands.length) return;

  // 近 y 合成同一行（并排 Domain 上的同一步）
  type Row = {
    oldTop: number;
    height: number;
    members: Band[];
    hasStage: boolean;
  };
  const rows: Row[] = [];
  for (const b of bands) {
    const last = rows[rows.length - 1];
    if (last && Math.abs(b.oldTop - last.oldTop) <= opts.sameRowEps) {
      last.members.push(b);
      last.height = Math.max(last.height, b.height);
    } else {
      rows.push({
        oldTop: b.oldTop,
        height: b.height,
        members: [b],
        hasStage: !!b.stage,
      });
    }
    if (last && Math.abs(b.oldTop - last.oldTop) <= opts.sameRowEps && b.stage) {
      last.hasStage = true;
    }
  }

  const controls: Array<{ old: number; neu: number }> = [];
  let cursor = rows[0].oldTop;
  for (let rowIndex = 0; rowIndex < rows.length; rowIndex++) {
    const row = rows[rowIndex];
    const newTop = cursor;
    const newBottom = cursor + row.height;
    for (const m of row.members) {
      // 行内保持相对 oldTop 的微小偏移（通常为 0）
      const dy = m.oldTop - row.oldTop;
      m.apply(newTop + dy);
      controls.push({ old: m.oldTop, neu: newTop + dy });
      if (m.height > 0) {
        controls.push({
          old: m.oldBottom,
          neu: newTop + dy + m.height,
        });
      }
    }
    // 行本身也占控制点，便于跨行插值
    controls.push({ old: row.oldTop, neu: newTop });
    if (row.height > 0) {
      controls.push({ old: row.oldTop + row.height, neu: newBottom });
    }
    const next = rows[rowIndex + 1];
    const gap =
      row.hasStage && next?.hasStage
        ? (opts.adjacentStageGap ?? opts.rowGap)
        : opts.rowGap;
    cursor = newBottom + gap;
  }

  controls.sort((a, b) => a.old - b.old || a.neu - b.neu);
  // 去重：同 old 取最后一次
  const dedup: Array<{ old: number; neu: number }> = [];
  for (const c of controls) {
    const prev = dedup[dedup.length - 1];
    if (prev && Math.abs(prev.old - c.old) < 0.25) prev.neu = c.neu;
    else dedup.push({ ...c });
  }

  const mapY = (y: number): number => {
    if (!Number.isFinite(y) || !dedup.length) return y;
    if (y <= dedup[0].old) return dedup[0].neu + (y - dedup[0].old);
    const last = dedup[dedup.length - 1];
    if (y >= last.old) return last.neu + (y - last.old);
    for (let i = 1; i < dedup.length; i++) {
      const a = dedup[i - 1];
      const b = dedup[i];
      if (y <= b.old + 1e-6) {
        const span = b.old - a.old || 1;
        const t = (y - a.old) / span;
        return a.neu + t * (b.neu - a.neu);
      }
    }
    return y;
  };

  const mapBox = (box: Rect): void => {
    const y0 = mapY(box.y);
    const y1 = mapY(box.y + box.height);
    box.y = y0;
    box.height = Math.max(4, y1 - y0);
  };

  // messages / notes / stages / decisions 已在 apply 里就位；其余几何按连续映射
  for (const a of scene.activations) mapBox(a.box);
  for (const f of scene.frames) mapBox(f.box);
  for (const s of scene.substages) mapBox(s.box);
  for (const t of scene.tabGroups) mapBox(t.box);
  for (const e of scene.environments) mapBox(e.box);
  for (const a of scene.actors) {
    mapBox(a.header);
    if (a.footer) mapBox(a.footer);
    a.lineY1 = mapY(a.lineY1);
    a.lineY2 = mapY(a.lineY2);
  }
  scene.height = Math.max(120, mapY(scene.height));
}
