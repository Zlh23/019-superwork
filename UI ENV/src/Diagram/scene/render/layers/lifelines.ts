import type { FlowScene } from "../../types";
import { el, mutedTimeline } from "../primitives";
import { markElement } from "../element";
import {
  ENV_LABEL_GAP,
  ENV_TAG_H,
} from "../../layout/reserveEnvLabelSpace";

/**
 * 生命线 + 点亮段画在同一 g 内：morph 只动这一组，点亮跟时间轴一起走，不单独跳动。
 * 底轴半透明；点亮段用不透明本色盖住「激活」区间（Domain 与收起态 ENV 同一套）。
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
    const g = el("g") as SVGGElement;
    const kind = actor.kind === "env-stub" ? "env-timeline" : "lifeline";
    markElement(g, kind, morphId, {
      "data-actor": actor.id,
      ...(actor.envId || envKey
        ? { "data-env": actor.envId || envKey }
        : {}),
      ...(actor.kind !== "env-stub" && actor.name
        ? { "data-domain": actor.name }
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
    const baseColor = actor.color || "#9aa4b2";
    const stroke = actor.kind === "env-stub" ? 3 : 2.5;
    const h = Math.max(8, y2 - y1);
    const rect = el("rect");
    rect.setAttribute("data-timeline-core", "1");
    rect.setAttribute("x", String(actor.centerX - stroke / 2));
    rect.setAttribute("y", String(y1));
    rect.setAttribute("width", String(stroke));
    rect.setAttribute("height", String(h));
    rect.setAttribute("rx", String(stroke / 2));
    // 未激活：半透明暗底
    rect.setAttribute("fill", mutedTimeline(baseColor));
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

  const resolveGroup = (actorId: string) => {
    const direct = groupByActor.get(actorId);
    if (direct) return direct;
    // 先认 Domain id/name，再认 envId（避免 Env 与 Domain 曾同名时串台）
    const actor =
      scene.actors.find((a) => a.id === actorId || a.name === actorId) ||
      scene.actors.find((a) => a.envId === actorId) ||
      null;
    if (!actor) return null;
    return (
      groupByActor.get(actor.id) ||
      (actor.name ? groupByActor.get(actor.name) : null) ||
      (actor.envId ? groupByActor.get(actor.envId) : null)
    );
  };

  const resolveActor = (actorId: string) =>
    scene.actors.find((a) => a.id === actorId || a.name === actorId) ||
    scene.actors.find((a) => a.envId === actorId) ||
    null;

  // 点亮段：激活条（细），盖在半透明底轴上（含收起态 env-timeline）
  for (const act of scene.activations) {
    if (act.kind !== "lit") continue;
    const actor = resolveActor(act.actorId);
    if (!actor) continue;
    const g = resolveGroup(act.actorId);
    if (!g) continue;
    const stroke = actor.kind === "env-stub" ? 3 : 2.5;
    // 比底轴略宽，避免被半透明底「吃掉」观感
    const litW = stroke + 1;
    // 与同组芯线共轴：禁止用可能漂移的 act.box.x / 另一份 actor 引用
    const core = g.querySelector("[data-timeline-core='1']");
    const coreX = core ? Number(core.getAttribute("x")) : NaN;
    const coreW = core ? Number(core.getAttribute("width")) : NaN;
    const cx =
      Number.isFinite(coreX) && Number.isFinite(coreW)
        ? coreX + coreW / 2
        : actor.centerX;
    const rect = el("rect");
    rect.setAttribute("data-kind", "timeline-lit");
    rect.setAttribute("data-path-seq", String(act.seq ?? ""));
    if (act.pathId) rect.setAttribute("data-path-id", act.pathId);
    if (act.stayId) rect.setAttribute("data-stay-id", act.stayId);
    for (const [name, anchor] of [["from", act.fromAnchor], ["to", act.toAnchor]] as const) {
      if (anchor) rect.setAttribute(`data-${name}-anchor`, `${anchor.kind}:${anchor.id}`);
    }
    if (act.stayParentId)
      rect.setAttribute("data-stay-parent", act.stayParentId);
    if (act.stayChildren?.length)
      rect.setAttribute("data-stay-children", act.stayChildren.join(","));
    if (act.entryEvent)
      rect.setAttribute("data-entry-event", act.entryEvent);
    rect.setAttribute("x", String(cx - litW / 2));
    rect.setAttribute("y", String(act.box.y));
    rect.setAttribute("width", String(litW));
    rect.setAttribute("height", String(Math.max(4, act.box.height)));
    rect.setAttribute("rx", String(litW / 2));
    rect.setAttribute("fill", actor.color || "#e8eaed");
    rect.setAttribute("opacity", "1");
    g.appendChild(rect);
  }

  svg.appendChild(layer);
}
