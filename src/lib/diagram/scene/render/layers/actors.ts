import type { FlowScene } from "../../types";
import type { RenderHandlers } from "../handlers";
import { drawActorBox } from "../primitives";

function isStub(actor: { kind: string } | null | undefined) {
  return !!actor && actor.kind === "env-stub";
}

export function drawActors(
  svg: SVGSVGElement,
  scene: FlowScene,
  handlers: RenderHandlers = {},
): void {
  for (const actor of scene.actors) {
    if (actor.id.startsWith("__env__:")) continue;
    if (isStub(actor)) continue;
    const clickable =
      actor.kind === "module" &&
      !!actor.envId &&
      typeof handlers.onDomainSelect === "function";
    const onClick = clickable
      ? (e: Event) => {
          e.stopPropagation();
          handlers.onDomainSelect?.(
            { envName: actor.envId, domain: actor.name },
            e,
          );
        }
      : undefined;
    drawActorBox(svg, actor.header, actor.name, actor.color, actor.centerX, {
      actorId: actor.id,
      role: "header",
      envId: actor.envId,
      onClick,
    });
    if (actor.footer) {
      drawActorBox(svg, actor.footer, actor.name, actor.color, actor.centerX, {
        actorId: actor.id,
        role: "footer",
        envId: actor.envId,
        onClick,
      });
    }
  }
}
