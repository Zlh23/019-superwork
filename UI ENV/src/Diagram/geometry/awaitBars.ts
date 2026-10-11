import type {
  ActivationNode,
  ActorNode,
  MessageNode,
  SceneMeta,
} from "./types.ts";

/** bar（await）：用 L3 awaitSpans 的 msg-N 对齐消息 Y，不靠 Note / Mermaid activate */
export function buildAwaitActivations(
  messages: MessageNode[],
  actors: ActorNode[],
  meta: Pick<SceneMeta, "awaitSpans">,
): ActivationNode[] {
  const spans = meta.awaitSpans || [];
  if (!spans.length) return [];
  const out: ActivationNode[] = [];
  let i = 0;
  for (const span of spans) {
    const actor = actors.find(
      (a) => a.id === span.waitDomain || a.name === span.waitDomain,
    );
    if (!actor) continue;
    const startMsg = messages.find((m) => m.id === span.startMessageId);
    const endMsg = messages.find((m) => m.id === span.endMessageId);
    if (!startMsg || !endMsg) continue;
    const y0 = startMsg.y;
    const y1 = endMsg.y;
    if (!(y1 >= y0)) continue;
    const w = 12;
    out.push({
      id: span.id || `await-${i++}`,
      actorId: actor.id,
      box: {
        x: actor.centerX - w / 2,
        y: y0,
        width: w,
        height: Math.max(12, y1 - y0),
      },
      kind: "await",
      label: span.inType || undefined,
    });
  }
  return out;
}
