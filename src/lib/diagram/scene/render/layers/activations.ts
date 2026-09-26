import type { ActorNode, FlowScene } from "../../types";
import { markElement } from "../element";
import { el, setBox, solidTint } from "../primitives";

function isStub(actor: { kind: string } | null | undefined) {
  return !!actor && actor.kind === "env-stub";
}

export function drawActivations(
  svg: SVGSVGElement,
  scene: FlowScene,
  actorMap: Map<string, ActorNode>,
): void {
  const actSeq = new Map<string, number>();
  for (const act of scene.activations) {
    // lit 已嵌在 lifeline g 内，跟时间轴一起 morph
    if (act.kind === "lit") continue;
    const actor = actorMap.get(act.actorId);
    if (!actor || actor.id.startsWith("__env__:")) continue;
    if (isStub(actor)) continue;

    const kind = act.kind === "await" ? "await-bar" : "activation";
    const seq = actSeq.get(`${kind}:${act.actorId}`) || 0;
    actSeq.set(`${kind}:${act.actorId}`, seq + 1);
    const id =
      kind === "await-bar"
        ? `${act.actorId}|${act.label || "await"}`
        : `${act.actorId}|${seq}`;

    const g = el("g");
    markElement(g, kind, id, {
      "data-actor": act.actorId,
      ...(actor.envId ? { "data-env": actor.envId } : {}),
      ...(act.label ? { "data-await-type": act.label } : {}),
    });

    const rect = el("rect");
    setBox(rect, act.box);
    rect.setAttribute("fill", solidTint(actor.color));
    rect.setAttribute("stroke", actor.color);
    rect.setAttribute("stroke-width", "1");
    if (act.kind === "await") rect.setAttribute("rx", "2");
    g.appendChild(rect);
    svg.appendChild(g);
  }
}
