import type { ActorNode, FlowScene, Rect } from "../types";
import { fitActorTagBox } from "../render/primitives.ts";
import { displayEnvName } from "../envDisplay.ts";

/** 标签盒与生命线对齐：头底 / 脚顶接上 lineY */
export function applyActorTagGeometry(actors: ActorNode[]): void {
  for (const a of actors) {
    if (a.kind === "env-stub" || a.kind === "human") continue;
    a.header = fitActorTagBox(a.header, a.name, a.centerX, "header");
    a.lineY1 = a.header.y + a.header.height;
    if (a.footer) {
      a.footer = fitActorTagBox(a.footer, a.name, a.centerX, "footer");
      a.lineY2 = a.footer.y;
    }
  }
}

function centerBoxOnX(box: Rect, cx: number): void {
  box.x = cx - box.width / 2;
}

/**
 * 压缩相邻 Domain/时间轴水平间距（及夹在中间的一切 x）。
 * factor&lt;1：间距按比例缩短；Environment 间距一并变紧。
 *
 * 根因备忘：
 * 1) Domain 标签/方法块不能对左右边各自 remapX——盒心会偏离 centerX。
 * 2) Environment 外框同理：框心偏离内部 Domain 后，ENV 标签（绘在框心）整体歪。
 * 车道只动 centerX；轴对称内容 {@link realignLaneAnchors}；ENV 框 {@link refitEnvironmentBoxes}。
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

  const halfWidthAt = (x: number) => {
    const members = scene.actors.filter((a) => a.centerX === x);
    return Math.max(20, ...members.map((a) => a.header.width / 2),
      ...scene.notes.filter((n) => n.role === "interface" && members.some((a) => a.id === n.actorId || a.name === n.actorId)).map((n) => n.box.width / 2));
  };

  const mapped = new Map<number, number>();
  let cursor = lanes[0];
  mapped.set(lanes[0], cursor);
  for (let i = 1; i < lanes.length; i++) {
    cursor += Math.max(
      (lanes[i] - lanes[i - 1]) * factor,
      halfWidthAt(lanes[i - 1]) + halfWidthAt(lanes[i]) + 16,
    );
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
    // 故意不 mapBox(header/footer)：见文件头根因备忘
  }
  // Environment 外框不 mapBox：左右边各自 remap 后框心会偏离内部 Domain，
  // 标签又绘在框心上 → 外框/ENV 标签整体歪。事后 {@link refitEnvironmentBoxes}。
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
  for (const d of scene.decisions || []) {
    d.cx = remapX(d.cx);
  }
  scene.width = Math.max(120, remapX(scene.width));

  realignLaneAnchors(scene);
  refitEnvironmentBoxes(scene);
}

/**
 * 凡挂在 Domain 生命线上的东西，水平中心必须 = actor.centerX。
 * （头/脚标签、方法块、激活条）
 */
export function realignLaneAnchors(scene: FlowScene): void {
  const byId = new Map(scene.actors.map((a) => [a.id, a]));
  for (const a of scene.actors) {
    if (a.name && !byId.has(a.name)) byId.set(a.name, a);
    if (a.kind === "env-stub" && a.envId && !byId.has(a.envId)) {
      byId.set(a.envId, a);
    }
  }

  for (const a of scene.actors) {
    if (a.id.startsWith("__env__:")) continue;
    if (a.kind === "env-stub") continue;
    if (a.kind === "human") {
      centerBoxOnX(a.header, a.centerX);
      if (a.footer) centerBoxOnX(a.footer, a.centerX);
      continue;
    }
    centerBoxOnX(a.header, a.centerX);
    if (a.footer) centerBoxOnX(a.footer, a.centerX);
  }

  for (const n of scene.notes) {
    if (n.role !== "interface") continue;
    const actor = (n.actorId && byId.get(n.actorId)) || null;
    if (!actor || actor.kind === "env-stub") continue;
    centerBoxOnX(n.box, actor.centerX);
  }

  for (const d of scene.decisions || []) {
    const actor = byId.get(d.actorId);
    if (!actor) continue;
    d.cx = actor.centerX;
  }

  // lit / await：Domain 与收起态 stub 都钉到当前时间线中心
  for (const act of scene.activations) {
    const actor = byId.get(act.actorId);
    if (!actor) continue;
    centerBoxOnX(act.box, actor.centerX);
  }
}

/**
 * 按成员 Domain 车道重算 Environment 水平围界；y/height 保留。
 * Interface 实际外缘纳入围界，确保边界端口位于接口外侧。
 */
export function refitEnvironmentBoxes(scene: FlowScene, padX = 6): void {
  for (const env of scene.environments) {
    const members = scene.actors.filter(
      (a) =>
        a.envId === env.name ||
        a.name === env.name ||
        env.actorIds.includes(a.id),
    );
    if (!members.length) continue;

    // 框只包 Domain 头/脚与车道；Interface 可溢出。
    const laneMinX = Math.min(...members.map((a) => a.centerX));
    const laneMaxX = Math.max(...members.map((a) => a.centerX));
    const laneCenterX = (laneMinX + laneMaxX) / 2;

    let minX = Infinity;
    let maxX = -Infinity;

    const absorb = (x: number, w = 0) => {
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x + w);
    };

    for (const a of members) {
      absorb(a.centerX);
      if (a.kind === "env-stub") {
        // 折叠 stub：给标签留最低半宽
        absorb(a.centerX - 60);
        absorb(a.centerX + 60);
        continue;
      }
      absorb(a.header.x, a.header.width);
      if (a.footer) absorb(a.footer.x, a.footer.width);
    }

    if (!Number.isFinite(minX) || !Number.isFinite(maxX) || maxX <= minX) {
      continue;
    }

    for (const note of scene.notes) {
      if (note.role === "interface" && members.some((a) => a.id === note.actorId || a.name === note.actorId)) {
        absorb(note.box.x, note.box.width);
      }
    }

    // ENV 标签本身也要能居中落在框内（略收，避免空边过大）
    const labelW = Math.max(96, displayEnvName(env.name).length * 7.2 + 24);
    const half = Math.max(
      laneCenterX - minX + padX,
      maxX - laneCenterX + padX,
      labelW / 2 + 6,
    );
    env.box.x = laneCenterX - half;
    env.box.width = half * 2;

    // 折叠 stub 钉在新框心
    if (env.collapsed) {
      for (const a of members) {
        if (a.kind === "env-stub") a.centerX = laneCenterX;
      }
    }
  }

  // Environment 以“外框 + 成员 Domain”为刚性组避碰；Interface 可探出框外。
  // 按当前车道顺序从左到右解碰撞，后组整体右移。
  const gap = 12;
  const ordered = [...scene.environments].sort((a, b) => {
    const centerA = a.box.x + a.box.width / 2;
    const centerB = b.box.x + b.box.width / 2;
    return centerA - centerB;
  });

  const shiftEnvironmentGroup = (env: FlowScene["environments"][number], dx: number) => {
    if (dx <= 0) return;
    const members = scene.actors.filter(
      (a) =>
        a.envId === env.name ||
        a.name === env.name ||
        env.actorIds.includes(a.id),
    );
    const memberIds = new Set<string>();
    for (const actor of members) {
      memberIds.add(actor.id);
      memberIds.add(actor.name);
      actor.centerX += dx;
      actor.header.x += dx;
      if (actor.footer) actor.footer.x += dx;
    }

    env.box.x += dx;

    for (const note of scene.notes) {
      if (!note.actorId || !memberIds.has(note.actorId)) continue;
      note.box.x += dx;
      if (note.expand?.segments) {
        for (const segment of note.expand.segments) segment.x += dx;
      }
    }
    for (const activation of scene.activations) {
      if (memberIds.has(activation.actorId)) activation.box.x += dx;
    }
    for (const message of scene.messages) {
      if (memberIds.has(message.fromId)) message.x1 += dx;
      if (memberIds.has(message.toId)) message.x2 += dx;
    }
    for (const frame of scene.frames) {
      if (frame.domainId && memberIds.has(frame.domainId)) frame.box.x += dx;
    }
    for (const substage of scene.substages) {
      if (substage.actorId && memberIds.has(substage.actorId)) substage.box.x += dx;
    }
    for (const tabs of scene.tabGroups) {
      const belongs = tabs.domains.some((id) => memberIds.has(id));
      if (belongs) tabs.box.x += dx;
    }
  };

  for (let index = 1; index < ordered.length; index++) {
    const previous = ordered[index - 1];
    const current = ordered[index];
    const requiredX = previous.box.x + previous.box.width + gap;
    shiftEnvironmentGroup(current, requiredX - current.box.x);
  }

  // 右缘可能外扩，撑开画布（含探出外框的 Interface）
  let maxRight = scene.width;
  for (const e of scene.environments) {
    maxRight = Math.max(maxRight, e.box.x + e.box.width + 12);
  }
  for (const n of scene.notes) {
    if ((n.role === "interface" || n.role === "interface-step")) {
      maxRight = Math.max(maxRight, n.box.x + n.box.width + 12);
    }
  }
  scene.width = Math.max(scene.width, maxRight);
}
