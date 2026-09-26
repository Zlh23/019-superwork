import type {
  ActorNode,
  ActivationNode,
  EnvNode,
  FrameNode,
  MessageNode,
  NoteNode,
  SceneMeta,
} from "../../types";
import { isMountBoundaryNote } from "../extract/notes";

export function buildAsyncFrames(
  notes: NoteNode[],
  actors: ActorNode[],
  messages: MessageNode[],
  activations: ActivationNode[],
  environments: EnvNode[],
  meta: SceneMeta,
): FrameNode[] {
  const opens = notes.filter((n) => n.role === "async-open");
  const closes = notes.filter((n) => n.role === "async-close");
  const out: FrameNode[] = [];
  let i = 0;
  const used = new Set<string>();

  for (const open of opens) {
    const parsed = parseAsyncOpen(open.text);
    const domain =
      parsed?.domain ||
      open.actorId ||
      open.text.match(/coroutine\s+(\w+)|thread\s+(\w+)/i)?.[1] ||
      "";
    let close: NoteNode | null = null;
    for (const c of closes) {
      if (used.has(c.id)) continue;
      if (c.box.y <= open.box.y) continue;
      const closeDomain =
        c.text.match(/^async\/close\s+(\w+)/i)?.[1] || c.actorId || "";
      const same =
        (domain && (closeDomain === domain || c.actorId === domain)) ||
        (open.actorId && c.actorId === open.actorId);
      if (!same) continue;
      if (!close || c.box.y < close.box.y) close = c;
    }
    if (!close || !domain) continue;
    used.add(close.id);

    const actor = actors.find((a) => a.id === domain || a.id === open.actorId);
    const envName = meta.moduleToEnv[domain] || actor?.envId || "";
    const env = environments.find((e) => e.name === envName);

    // 只包这个 Domain 自己的内容，不把整个 Environment 扩进来
    const yLo = open.box.y + open.box.height;
    const yHi = close.box.y;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;

    const includeX = (x0: number, x1: number, y0: number, y1: number) => {
      if (y1 <= yLo + 2 || y0 >= yHi - 2) return;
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
    const label =
      parsed?.label ||
      open.text.replace(/^async\/open\s+/i, "").replace(/\s+/g, " ").trim() ||
      "async";

    out.push({
      id: `async-${i++}`,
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

function parseAsyncOpen(
  text: string,
): { domain: string; kind: string; label: string } | null {
  const open = String(text || "")
    .trim()
    .match(/^async\/open\s+(coroutine|thread)\s+([A-Za-z_]\w*)\s+(.+)$/i);
  if (!open) return null;
  return {
    kind: open[1],
    domain: open[2],
    label: `${open[1]} ${open[2]} ${open[3].trim()}`,
  };
}
