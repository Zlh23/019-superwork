import type { FlowScene } from "../../types";
import { el, mutedTimeline } from "../primitives";
import { markElement } from "../element";
import {
  ENV_LABEL_GAP,
  ENV_TAG_H,
} from "../../layout/reserveEnvLabelSpace";

/**
 * 生命线 + 点亮段画在同一 g 内：morph 只动这一组，点亮跟时间轴一起走，不单独跳动。
 * 点亮是装饰（无 data-element），量盒只认 data-timeline-core。
 */
export function drawLifelines(svg: SVGSVGElement, scene: FlowScene): void {
  const layer = el("g");
  layer.setAttribute("data-kind", "lifelines-layer");
  const seenStubEnv = new Set<string>();
  const groupByActor = new Map<string, SVGGElement>();

  for (const actor of scene.actors) {
    if (actor.id.startsWith("__env__:")) continue;
    if (actor.kind === "env-stub") {
      const key = actor.envId || actor.name;
      if (seenStubEnv.has(key)) continue;
      seenStubEnv.add(key);
    }
    const envKey =
      actor.kind === "env-stub" ? actor.envId || actor.name : "";
    const morphId = actor.kind === "env-stub" ? envKey || actor.id : actor.id;
    const g = el("g");
    const kind = actor.kind === "env-stub" ? "env-timeline" : "lifeline";
    markElement(g, kind, morphId, {
      "data-actor": actor.kind === "env-stub" ? morphId : actor.id,
      ...(actor.envId || envKey
        ? { "data-env": actor.envId || envKey }
        : {}),
    });
    g.setAttribute(
      "data-morph-base",
      actor.kind === "env-stub"
        ? `env-timeline|${morphId}`
        : `lifeline|${actor.id}`,
    );

    const env =
      actor.kind === "env-stub"
        ? scene.environments.find(
            (e) => e.name === actor.envId || e.name === actor.name,
          )
        : undefined;
    const band = ENV_TAG_H + ENV_LABEL_GAP;
    const y1 = env && env.collapsed ? env.box.y + band : actor.lineY1;
    const y2 =
      env && env.collapsed
        ? env.box.y + env.box.height - band
        : actor.lineY2;
    const color =
      actor.kind === "env-stub"
        ? "rgba(248,113,113,0.75)"
        : mutedTimeline(actor.color);
    const stroke = actor.kind === "env-stub" ? 3 : 2.5;
    const h = Math.max(8, y2 - y1);
    const rect = el("rect");
    rect.setAttribute("data-timeline-core", "1");
    rect.setAttribute("x", String(actor.centerX - stroke / 2));
    rect.setAttribute("y", String(y1));
    rect.setAttribute("width", String(stroke));
    rect.setAttribute("height", String(h));
    rect.setAttribute("rx", String(stroke / 2));
    rect.setAttribute("fill", color);
    g.appendChild(rect);
    const anchor = el("circle");
    anchor.setAttribute("data-morph-anchor", "1");
    anchor.setAttribute("cx", String(actor.centerX));
    anchor.setAttribute("cy", String(y1 + 4));
    anchor.setAttribute("r", "2");
    anchor.setAttribute("fill", "transparent");
    g.appendChild(anchor);
    layer.appendChild(g);
    groupByActor.set(actor.id, g);
    if (actor.name && actor.name !== actor.id) groupByActor.set(actor.name, g);
    if (actor.kind === "env-stub" && (actor.envId || actor.name)) {
      groupByActor.set(actor.envId || actor.name, g);
    }
  }

  // 点亮段嵌进对应生命线 g，跟轴一起 FLIP / 离场
  for (const act of scene.activations) {
    if (act.kind !== "lit") continue;
    const g = groupByActor.get(act.actorId);
    if (!g) continue;
    const actor = scene.actors.find(
      (a) => a.id === act.actorId || a.name === act.actorId,
    );
    if (!actor || actor.kind === "env-stub") continue;
    const rect = el("rect");
    rect.setAttribute("data-kind", "timeline-lit");
    rect.setAttribute("data-path-seq", String(act.seq ?? ""));
    if (act.pathId) rect.setAttribute("data-path-id", act.pathId);
    rect.setAttribute("x", String(act.box.x));
    rect.setAttribute("y", String(act.box.y));
    rect.setAttribute("width", String(act.box.width));
    rect.setAttribute("height", String(act.box.height));
    rect.setAttribute("rx", String(act.box.width / 2));
    rect.setAttribute("fill", actor.color);
    g.appendChild(rect);
  }

  svg.appendChild(layer);
}
