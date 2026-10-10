import type { FlowScene } from "../../types";
import type { RenderHandlers } from "../handlers";
import { drawActorBox, drawHumanFigure } from "../primitives";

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

    if (actor.kind === "human") {
      // 只在生命线顶端画人形；底端不要再画一副
      drawHumanFigure(svg, actor.header, actor.name, actor.color, actor.centerX, {
        actorId: actor.id,
        role: "header",
      });
      continue;
    }

    const canSelect =
      actor.kind === "module" &&
      !!actor.envId &&
      typeof handlers.onDomainSelect === "function";
    const target = { envName: actor.envId || "", domain: actor.name };

    const onClick = canSelect
      ? (e: Event) => {
          e.stopPropagation();
          handlers.onDomainSelect?.(target, e);
        }
      : undefined;

    drawActorBox(svg, actor.header, actor.name, actor.color, actor.centerX, {
      actorId: actor.id,
      role: "header",
      envId: actor.envId,
      domain: actor.name,
      onClick,
    });
    // 已有 ENV 底标签时不再画 Domain 脚标，避免底端「UI/UI」「Agent/Agent」叠字
    if (actor.footer && !actor.envId) {
      drawActorBox(svg, actor.footer, actor.name, actor.color, actor.centerX, {
        actorId: actor.id,
        role: "footer",
        envId: actor.envId,
        domain: actor.name,
        onClick,
      });
    }
  }
}
