import type {
  ActivationNode,
  ActorNode,
  MessageNode,
  NoteNode,
  StageNode,
} from "./types";

type Root = { y: number; actorId: string };
type OutMsg = {
  y: number;
  fromId: string;
  toId: string;
  self: boolean;
  isReturn: boolean;
  isHop: boolean;
  toPort: boolean;
};

/**
 * 点亮 = 消息停留路径上的竖线段（带序号，供光点沿线走）。
 *
 * 树状分叉（不是单线 stay）：
 * - 方法/事件根的每一步出边都点亮：onConnect → connect 与 onConnect → send 两边都亮
 * - 调用方出发↔回程不亮；被调方 call→return 亮
 * - 发到 port/export 仍是合法出边（亮到出发点），但不在 port 上续亮
 * - 按 stage|event 分路径；跨 stage 不连
 */
export function buildLitTimelineSegments(
  messages: MessageNode[],
  notes: NoteNode[],
  actors: ActorNode[],
  stages: StageNode[] = [],
): ActivationNode[] {
  const actorMap = new Map(actors.map((a) => [a.id, a]));
  const domainIds = new Set(
    actors
      .filter(
        (a) =>
          a.kind !== "env-stub" &&
          a.kind !== "port" &&
          !a.id.startsWith("__env__:"),
      )
      .map((a) => a.id),
  );

  const isPort = (id: string) => {
    const a = actorMap.get(id);
    // port 小埠；export 网侧 Domain 仍可点亮，但「发到另一 export」算出界
    return !!a && (a.kind === "port" || a.kind === "export");
  };

  const stageAt = (y: number): number => {
    if (!stages.length) return 0;
    const sorted = [...stages].sort((a, b) => a.box.y - b.box.y);
    let idx = 0;
    for (let i = 0; i < sorted.length; i++) {
      if (y >= sorted[i].box.y - 4) idx = i;
    }
    return idx;
  };

  const pathKeyOf = (m: MessageNode): string => {
    const parts = String(m.morphId || "").split("\x1f");
    if (parts[0] === "m" && parts.length >= 3) {
      return `${parts[1]}\x1f${parts[2]}`;
    }
    return `_\x1f${m.id}`;
  };

  const byPath = new Map<string, MessageNode[]>();
  for (const m of messages) {
    const key = pathKeyOf(m);
    const list = byPath.get(key) || [];
    list.push(m);
    byPath.set(key, list);
  }

  const out: ActivationNode[] = [];
  const w = 2;
  let litIndex = 0;
  let seqCounter = 0;

  const emitLit = (
    actorId: string,
    fromY: number,
    toY: number,
    pathId: string,
  ) => {
    if (!domainIds.has(actorId)) return;
    if (stageAt(fromY) !== stageAt(toY)) return;
    const h = toY - fromY;
    if (h < 3) return;
    const actor = actorMap.get(actorId);
    if (!actor) return;
    out.push({
      id: `lit-${actorId}-${litIndex++}`,
      actorId,
      box: {
        x: actor.centerX - w / 2,
        y: fromY,
        width: w,
        height: h,
      },
      kind: "lit",
      seq: ++seqCounter,
      pathId,
    });
  };

  for (const [pathId, pathMsgs] of byPath) {
    const sortedMsgs = [...pathMsgs].sort((a, b) => a.y - b.y);
    if (!sortedMsgs.length) continue;
    const y0 = sortedMsgs[0].y;
    const y1 = sortedMsgs[sortedMsgs.length - 1].y;
    const pathActors = new Set<string>();
    for (const m of sortedMsgs) {
      pathActors.add(m.fromId);
      pathActors.add(m.toId);
    }

    const roots: Root[] = [];
    for (const n of notes) {
      if (!n.actorId || !domainIds.has(n.actorId)) continue;
      if (!pathActors.has(n.actorId)) continue;
      if (
        n.role !== "method" &&
        n.role !== "human" &&
        n.role !== "human-open" &&
        n.role !== "human-close" &&
        n.role !== "mount"
      ) {
        continue;
      }
      const ny = n.box.y + n.box.height / 2;
      if (ny < y0 - 80 || ny > y1 + 24) continue;
      roots.push({ y: ny, actorId: n.actorId });
    }

    const outs: OutMsg[] = [];
    for (const m of sortedMsgs) {
      const self = m.fromId === m.toId || !!m.selfLoop;
      const isReturn =
        !self && (m.kind === "return" || (m.dashed && m.kind !== "hop"));
      const isHop = !self && m.kind === "hop";
      if (self) {
        // event / 自环：也是路径根
        if (domainIds.has(m.fromId)) {
          roots.push({ y: m.y, actorId: m.fromId });
        }
      }
      outs.push({
        y: m.y,
        fromId: m.fromId,
        toId: m.toId,
        self,
        isReturn,
        isHop,
        toPort: !self && isPort(m.toId),
      });
    }

    roots.sort((a, b) => a.y - b.y);
    outs.sort((a, b) => a.y - b.y);

    // 同 Domain 相邻根（event→method）连上
    const rootsByActor = new Map<string, Root[]>();
    for (const r of roots) {
      const list = rootsByActor.get(r.actorId) || [];
      list.push(r);
      rootsByActor.set(r.actorId, list);
    }
    for (const [actorId, list] of rootsByActor) {
      for (let i = 0; i < list.length - 1; i++) {
        emitLit(actorId, list[i].y, list[i + 1].y, pathId);
      }
    }

    // 每个根 → 方法体内每一条出边（分叉：两边都亮）
    for (const r of roots) {
      const nextRootY =
        roots
          .filter((x) => x.actorId === r.actorId && x.y > r.y + 0.5)
          .sort((a, b) => a.y - b.y)[0]?.y ?? Infinity;

      for (const m of outs) {
        if (m.y <= r.y + 0.5 || m.y >= nextRootY) continue;
        if (m.fromId !== r.actorId) continue;
        if (m.self || m.isReturn) continue;
        emitLit(r.actorId, r.y, m.y, pathId);
      }
    }

    // 被调方：Domain→Domain 的 call→return 点亮
    const stack: OutMsg[] = [];
    for (const m of outs) {
      if (m.self) continue;
      if (m.isReturn) {
        const call = stack.length ? stack.pop()! : null;
        if (
          call &&
          call.toId === m.fromId &&
          call.fromId === m.toId &&
          domainIds.has(m.fromId) &&
          !call.toPort
        ) {
          emitLit(m.fromId, call.y, m.y, pathId);
        }
        continue;
      }
      if (!m.toPort && domainIds.has(m.toId)) {
        stack.push(m);
      }
    }

    // hop 到达网侧 Domain 后 → 其下一条出边（如 FrontNet 交付 Profile）之间点亮
    for (const m of outs) {
      if (!m.isHop || m.self) continue;
      if (!domainIds.has(m.toId)) continue;
      const next = outs.find(
        (o) =>
          o.y > m.y + 0.5 &&
          o.fromId === m.toId &&
          !o.self,
      );
      if (next) emitLit(m.toId, m.y, next.y, pathId);
    }
  }

  return out;
}
