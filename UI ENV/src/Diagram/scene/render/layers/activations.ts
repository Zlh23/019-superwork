import type { ActorNode, FlowScene } from "../../types";
import { markElement } from "../element";
import { el, setBox, solidTint } from "../primitives";

export function drawActivations(
  svg: SVGSVGElement,
  scene: FlowScene,
  actorMap: Map<string, ActorNode>,
  tabScope = "_",
): void {
  const actSeq = new Map<string, number>();
  for (const act of scene.activations) {
    // lit（激活条）已嵌在 lifeline 内；这里只画 bar（await）
    if (act.kind === "lit") continue;
    const actor = actorMap.get(act.actorId);
    if (!actor || actor.id.startsWith("__env__:")) continue;
    // 收起态 ENV：bar 也画在 stub 时间线上

    const kind = act.kind === "await" ? "await-bar" : "activation";
    const seq = actSeq.get(`${kind}:${act.actorId}`) || 0;
    actSeq.set(`${kind}:${act.actorId}`, seq + 1);
    const id =
      kind === "await-bar"
        ? `${tabScope}|${act.actorId}|${act.label || "await"}`
        : `${tabScope}|${act.actorId}|${seq}`;

    const g = el("g");
    markElement(g, kind, id, {
      "data-actor": act.actorId,
      ...(actor.envId ? { "data-env": actor.envId } : {}),
      ...(actor.name ? { "data-domain": actor.name } : {}),
      ...(actor.kind === "env-stub" ? { "data-env-stub": "1" } : {}),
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
