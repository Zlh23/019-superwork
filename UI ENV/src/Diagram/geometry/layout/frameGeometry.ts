import type { ActorNode, ActivationNode, EnvNode, FrameNode, MessageNode, NoteNode, SceneMeta, StageNode, Rect } from "../types.ts";

/** Geometry only: collect visible bounds within the supplied clipping region. */
function frameBounds(yLo: number, yHi: number, environment?: Rect) {
  const bounds = {
    minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity,
    include(x0: number, x1: number, y0: number, y1: number) {
      if (y1 <= yLo || y0 >= yHi) return;
      const left = Math.max(Math.min(x0, x1), environment?.x ?? -Infinity);
      const right = Math.min(Math.max(x0, x1), environment ? environment.x + environment.width : Infinity);
      if (right <= left) return;
      bounds.minX = Math.min(bounds.minX, left);
      bounds.maxX = Math.max(bounds.maxX, right);
      bounds.minY = Math.min(bounds.minY, y0);
      bounds.maxY = Math.max(bounds.maxY, y1);
    },
  };
  return bounds;
}

export function buildAsyncFrames(
  notes: NoteNode[],
  actors: ActorNode[],
  messages: MessageNode[],
  activations: ActivationNode[],
  environments: EnvNode[],
  meta: SceneMeta,
): FrameNode[] {
  const opens = notes.filter((n) => n.role === "async-open");

  const out: FrameNode[] = [];


  for (const open of opens) {
    const contract = open.asyncFrame;
    const domain = contract?.domain;
    const close = contract?.closeNoteId ? notes.find(note => note.id === contract.closeNoteId) : null;
    if (!close || !domain) continue;

    const actor = actors.find((a) => a.id === domain || a.id === open.actorId);
    const envName = meta.moduleToEnv[domain] || actor?.envId || "";
    const env = environments.find((e) => e.name === envName);

    // 只包这个 Domain 自己的内容，不把整个 Environment 扩进来
    const yLo = open.box.y + open.box.height;
    const yHi = close.box.y;
    const bounds = frameBounds(yLo + 2, yHi - 2, env?.box);
    const includeX = bounds.include;

    for (const msg of messages) {
      if (msg.fromId !== domain && msg.toId !== domain) continue;
      if (msg.kind === "hop") {
        const x =
          msg.fromId === domain
            ? msg.x1
            : msg.toId === domain
              ? msg.x2
              : NaN;
        if (Number.isFinite(x)) includeX(x - 8, x + 8, msg.y - 4, msg.y + 4);
        continue;
      }
      includeX(msg.x1, msg.x2, msg.y - 6, msg.y + 6);
    }
    for (const act of activations) {
      if (act.actorId !== domain) continue;
      includeX(
        act.box.x,
        act.box.x + act.box.width,
        act.box.y,
        act.box.y + act.box.height,
      );
    }
    for (const n of notes) {
      if (n.id === open.id || n.id === close.id) continue;
      if (n.role === "async-open" || n.role === "async-close") continue;
      if (n.actorId !== domain) continue;
      includeX(
        n.box.x,
        n.box.x + n.box.width,
        n.box.y,
        n.box.y + n.box.height,
      );
    }

    if (actor) {
      includeX(actor.centerX - 28, actor.centerX + 28, yLo + 4, yHi - 4);
    }

    let {minX, maxX, minY, maxY} = bounds;

    if (!Number.isFinite(minX) || !Number.isFinite(maxX)) {
      const cx = actor?.centerX ?? open.box.x + open.box.width / 2;
      minX = cx - 40;
      maxX = cx + 40;
      minY = yLo + 4;
      maxY = yHi - 4;
    }

    const padX = 18;
    const padY = 14;
    const top = Math.max(yLo, minY - padY);
    const bottom = Math.min(yHi, maxY + padY);
    const label = contract!.label;

    out.push({
      id: `async:${open.id}`,
      kind: "async",
      label,
      box: {
        x: minX - padX,
        y: top,
        width: Math.max(100, maxX - minX + padX * 2),
        height: Math.max(40, bottom - top),
      },
      domainId: domain,
      color: actor?.color,
    });
  }
  return out;
}


export function buildHumanSpanFrames(
  notes: NoteNode[],
  actors: ActorNode[],
  messages: MessageNode[],
  activations: ActivationNode[],
  environments: EnvNode[],
  stages: StageNode[],
  meta: SceneMeta,
): FrameNode[] {
  const opens = notes.filter((n) => n.role === "human-open");
  const out: FrameNode[] = [];
  let i = 0;

  for (const open of opens) {
    const domain = open.actorId || "";
    if (!domain) continue;

    const actor = actors.find((a) => a.id === domain);
    const envName = meta.moduleToEnv[domain] || actor?.envId || "";
    const env = environments.find((e) => e.name === envName);
    const yLo = open.box.y;

    // 所在 Stage 底：用下一条 stage 横条顶推算
    let stageBottom = Infinity;
    const sorted = [...stages].sort((a, b) => a.box.y - b.box.y);
    for (let si = 0; si < sorted.length; si++) {
      const s = sorted[si];
      const next = sorted[si + 1];
      if (open.box.y >= s.box.y - 8) {
        stageBottom = next ? next.box.y - 8 : actor?.lineY2 || open.box.y + 200;
      }
    }

    // 下一个边界：mount / async-open / finish（同 Domain、在 start 下方）
    // interface 方块上的「· mount coroutine|thread」也算 mount 边界（不再单独 Note）
    let boundaryY = stageBottom;
    for (const n of notes) {
      if (n.actorId !== domain) continue;
      if (n.box.y <= open.box.y + 2) continue;
      if (n.mountBoundary === true) {
        boundaryY = Math.min(boundaryY, n.box.y - 4);
      }
    }
    // 同 Domain 下一条较远消息之后若空洞很大，仍以 boundary 为准
    const yHi = Number.isFinite(boundaryY)
      ? boundaryY
      : open.box.y + open.box.height + 80;

    const bounds = frameBounds(yLo - 2, yHi + 2, env?.box);
    const includeX = bounds.include;

    includeX(
      open.box.x,
      open.box.x + open.box.width,
      open.box.y,
      open.box.y + open.box.height,
    );

    const envExports = new Set(env?.exportIds || []);
    // Domain 在本段里连到的本 env export（如 Client→FrontNet）
    const linkedExports = new Set<string>();
    for (const msg of messages) {
      if (msg.y < yLo - 2 || msg.y > yHi + 2) continue;
      if (msg.fromId === domain && envExports.has(msg.toId)) {
        linkedExports.add(msg.toId);
      }
      if (msg.toId === domain && envExports.has(msg.fromId)) {
        linkedExports.add(msg.fromId);
      }
    }

    for (const msg of messages) {
      const touchesDomain = msg.fromId === domain || msg.toId === domain;
      const touchesLinkedExport =
        linkedExports.has(msg.fromId) || linkedExports.has(msg.toId);
      if (!touchesDomain && !touchesLinkedExport) continue;

      if (msg.kind === "hop") {
        // FrontNet→边界埠：包住本侧 export 生命线到接口的那段
        const side =
          linkedExports.has(msg.fromId) || msg.fromId === domain
            ? "from"
            : linkedExports.has(msg.toId) || msg.toId === domain
              ? "to"
              : null;
        if (!side) continue;
        const endX = side === "from" ? msg.x1 : msg.x2;
        const actorId = side === "from" ? msg.fromId : msg.toId;
        const exp = actors.find((a) => a.id === actorId);
        if (exp) {
          includeX(exp.centerX, endX, msg.y - 6, msg.y + 6);
        } else {
          includeX(endX - 10, endX + 10, msg.y - 6, msg.y + 6);
        }
        continue;
      }
      includeX(msg.x1, msg.x2, msg.y - 6, msg.y + 6);
    }
    for (const act of activations) {
      if (act.actorId !== domain) continue;
      includeX(
        act.box.x,
        act.box.x + act.box.width,
        act.box.y,
        act.box.y + act.box.height,
      );
    }
    for (const n of notes) {
      if (n.id === open.id) continue;
      if (n.actorId !== domain) continue;
      if (n.role === "async-open" || n.role === "async-close") continue;
      if (n.role === "human-close") continue;
      includeX(
        n.box.x,
        n.box.x + n.box.width,
        n.box.y,
        n.box.y + n.box.height,
      );
    }
    if (actor) {
      includeX(actor.centerX - 28, actor.centerX + 28, yLo + 4, Math.min(yHi, yLo + 120));
    }

    let {minX, maxX, minY, maxY} = bounds;

    if (!Number.isFinite(minX) || !Number.isFinite(maxX)) {
      const cx = actor?.centerX ?? open.box.x + open.box.width / 2;
      minX = cx - 40;
      maxX = cx + 40;
      minY = yLo;
      maxY = Math.min(yHi, yLo + 80);
    }

    // 高度以实际内容为准，并夹在 [yLo, yHi]
    const top = Math.max(yLo - 8, Math.min(minY, yLo) - 10);
    const bottom = Math.min(yHi, Math.max(maxY, yLo + open.box.height) + 10);
    const padX = 16;

    out.push({
      id: `human-${i++}`,
      kind: "human",
      label: open.text,
      box: {
        x: minX - padX,
        y: top,
        width: Math.max(90, maxX - minX + padX * 2),
        height: Math.max(36, bottom - top),
      },
      domainId: domain,
      color: actor?.color,
    });
  }
  return out;
}
