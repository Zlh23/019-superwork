import type {
  ActivationNode,
  ActorNode,
  MessageNode,
  NoteNode,
  StageNode,
  DecisionNode,
} from "./types";
import type { StayEdge } from "@backend/Compiler/flow/types";
import { litPathKeyFromMorph } from "../litPathKey.ts";

/**
 * 激活条 = L3 stay 树投影到几何。
 * 条与顺序在 emit 的接口体树上一次生成（stayEdges）；查 msg-N / interface / in-event Note 的 Y。
 * 根边 fromEvent：lit 从 in-tag 起算；光点按 stayEdges.seq / children 走。
 */
export function buildLitTimelineSegments(
  messages: MessageNode[],
  notes: NoteNode[],
  actors: ActorNode[],
  stages: StageNode[] = [],
  _awaitSpans: Array<{
    waitDomain: string;
    startMessageId: string;
    endMessageId: string;
  }> = [],
  stayEdges: StayEdge[] = [],
  decisions: DecisionNode[] = [],
): ActivationNode[] {
  if (stayEdges.length) {
    return projectStayEdges(stayEdges, messages, notes, actors, stages, decisions);
  }
  // 无 stay 树时不点亮（避免再回退到几何启发式）
  return [];
}

function projectStayEdges(
  stayEdges: StayEdge[],
  messages: MessageNode[],
  notes: NoteNode[],
  actors: ActorNode[],
  stages: StageNode[],
  decisions: DecisionNode[],
): ActivationNode[] {
  const actorMap = new Map(actors.map((a) => [a.id, a]));
  for (const a of actors) {
    if (a.name) actorMap.set(a.name, a);
    if (a.envId) actorMap.set(a.envId, a);
  }
  const domainIds = new Set(
    actors
      .filter(
        (a) =>
          a.kind !== "port" &&
          !a.id.startsWith("__env__:"),
      )
      .map((a) => a.id),
  );
  for (const a of actors) {
    if (a.kind !== "env-stub") continue;
    if (a.name) domainIds.add(a.name);
    if (a.envId) domainIds.add(a.envId);
  }

  const msgById = new Map(messages.map((m) => [m.id, m]));
  const noteById = new Map(notes.map((n) => [n.id, n]));
  const decisionById = new Map(decisions.map((d) => [d.id, d]));
  const stageAt = (y: number): number => {
    if (!stages.length) return 0;
    const sorted = [...stages].sort((a, b) => a.box.y - b.box.y);
    let idx = 0;
    for (let i = 0; i < sorted.length; i++) {
      if (y >= sorted[i].box.y - 4) idx = i;
    }
    return idx;
  };

  /** interface 外包围：起点用顶边，终点用底边（不用中心）。 */
  const interfaceEdgeY = (
    note: (typeof notes)[number],
    edge: "from" | "to",
  ): number =>
    edge === "from" ? note.box.y : note.box.y + note.box.height;

  const interfaceY = (actorId: string, nearY: number): number | null => {
    let best: number | null = null;
    let bestD = 120;
    for (const n of notes) {
      if (n.actorId !== actorId) continue;
      if (
        n.role !== "interface" &&
        n.role !== "human" &&
        n.role !== "mount"
      ) {
        continue;
      }
      // 无显式 fromAnchor 时按根段起点：外包围顶边
      const ny = interfaceEdgeY(n, "from");
      const d = Math.abs(n.box.y + n.box.height / 2 - nearY);
      if (d < bestD) {
        bestD = d;
        best = ny;
      }
    }
    return best;
  };

  /** 顶层 in-event Note → lit 起点（在 interface / 首条消息之上） */
  const eventInY = (
    actorId: string,
    eventName: string | null | undefined,
    nearY: number,
  ): number | null => {
    const want = String(eventName || "").trim().toLowerCase();
    let best: number | null = null;
    let bestD = 160;
    for (const n of notes) {
      if (n.actorId !== actorId || n.role !== "event-in") continue;
      const name = n.text.replace(/^in-event\s+/i, "").trim();
      if (want && name.toLowerCase() !== want) continue;
      const ny = n.box.y + n.box.height / 2;
      if (ny > nearY + 24) continue;
      const d = Math.abs(ny - nearY);
      if (d < bestD) {
        bestD = d;
        best = ny;
      }
    }
    return best;
  };

  const out: ActivationNode[] = [];
  const w = 3.5;
  let litIndex = 0;

  const sorted = [...stayEdges].sort((a, b) => a.seq - b.seq);
  for (const edge of sorted) {
    if (!domainIds.has(edge.actorId)) continue;
    const actor = actorMap.get(edge.actorId);
    if (!actor) continue;
    const pointY = (
      point: StayEdge["toAnchor"] | null | undefined,
      asEdge: "from" | "to",
    ): number | null => {
      if (!point) return null;
      if (point.kind === "message") return msgById.get(point.id)?.y ?? null;
      if (point.kind === "interface") {
        const note = noteById.get(point.id);
        return note ? interfaceEdgeY(note, asEdge) : null;
      }
      return decisionById.get(point.id)?.cy ?? null;
    };
    const toAnchor = edge.toAnchor ||
      (edge.toMessageId ? { kind: "message" as const, id: edge.toMessageId } : null);
    const toY = pointY(toAnchor, "to");
    if (toY == null) continue;
    let fromY: number | null = null;
    const fromAnchor = edge.fromAnchor ||
      (edge.fromMessageId ? { kind: "message" as const, id: edge.fromMessageId } : null);
    if (fromAnchor) {
      fromY = pointY(fromAnchor, "from");
    } else {
      fromY =
        eventInY(edge.actorId, edge.fromEvent, toY) ??
        interfaceY(edge.actorId, toY);
    }
    if (fromY == null) continue;
    if (stageAt(fromY) !== stageAt(toY)) continue;
    const h = toY - fromY;
    if (h < 3) continue;
    const id = actor.id;
    out.push({
      id: `lit-${id}-${litIndex++}`,
      actorId: id,
      box: {
        x: actor.centerX - w / 2,
        y: fromY,
        width: w,
        height: h,
      },
      kind: "lit",
      seq: edge.seq,
      pathId:
        edge.pathId ||
        litPathKeyFromMorph(String(
          toAnchor?.kind === "message"
            ? msgById.get(toAnchor.id)?.morphId || ""
            : "",
        )) ||
        undefined,
      stayId: edge.id,
      fromAnchor: fromAnchor || undefined,
      toAnchor: toAnchor || undefined,
      stayParentId: edge.parentId || undefined,
      stayChildren: edge.children?.length ? edge.children.slice() : undefined,
      entryEvent: edge.fromEvent || undefined,
    });
  }

  // 收起 stub 几何 lit：仅当 stay 树没投影到该 stub 时兜底。
  // Human 是正常 stay 节点；有 stay 时按树走 stub↔Human，不再画跨 Human 的假 lit。
  for (const stub of actors) {
    if (stub.kind !== "env-stub") continue;
    if (out.some((a) => a.actorId === stub.id && a.stayId)) continue;
    const ids = new Set(
      [stub.id, stub.name, stub.envId].filter(Boolean) as string[],
    );
    const related = messages
      .filter((m) => ids.has(m.fromId) || ids.has(m.toId))
      .slice()
      .sort((a, b) => a.y - b.y);
    if (related.length < 2) continue;
    const pathId = `stub|${stub.id}`;
    const humanIds = new Set(
      actors
        .filter((a) => a.kind === "human")
        .flatMap((a) => [a.id, a.name].filter(Boolean) as string[]),
    );
    for (let i = 0; i < related.length; i++) {
      const m = related[i];
      const inbound = ids.has(m.toId) && !ids.has(m.fromId);
      if (!inbound) continue;
      const nextOut = related.find(
        (o, j) =>
          j > i &&
          ids.has(o.fromId) &&
          !ids.has(o.toId) &&
          o.fromId !== o.toId &&
          !humanIds.has(o.toId),
      );
      if (!nextOut) continue;
      const h = nextOut.y - m.y;
      if (h < 3) continue;
      out.push({
        id: `lit-${stub.id}-${litIndex++}`,
        actorId: stub.id,
        box: {
          x: stub.centerX - w / 2,
          y: m.y,
          width: w,
          height: h,
        },
        kind: "lit",
        seq: 10000 + litIndex,
        pathId,
      });
    }
  }

  return out;
}
