import type {
  ActorNode,
  ActivationNode,
  EnvNode,
  FrameNode,
  MessageNode,
  NoteNode,
  SceneMeta,
  StageNode,
} from "../../types";
import { isMountBoundaryNote } from "../extract/notes";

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
      if (isMountBoundaryNote(n)) {
        boundaryY = Math.min(boundaryY, n.box.y - 4);
      }
    }
    // 同 Domain 下一条较远消息之后若空洞很大，仍以 boundary 为准
    const yHi = Number.isFinite(boundaryY)
      ? boundaryY
      : open.box.y + open.box.height + 80;

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;

    const includeX = (x0: number, x1: number, y0: number, y1: number) => {
      if (y1 <= yLo - 2 || y0 >= yHi + 2) return;
      let a = Math.min(x0, x1);
      let b = Math.max(x0, x1);
      if (env) {
        a = Math.max(a, env.box.x);
        b = Math.min(b, env.box.x + env.box.width);
      }
      if (b <= a) return;
      minX = Math.min(minX, a);
      maxX = Math.max(maxX, b);
      minY = Math.min(minY, y0);
      maxY = Math.max(maxY, y1);
    };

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
