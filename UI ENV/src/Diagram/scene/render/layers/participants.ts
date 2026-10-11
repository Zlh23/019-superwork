import type { FlowScene } from "../../types";
import type { RenderHandlers } from "../handlers";
import { UI_FONT_SIZE, drawActorBox, drawHumanFigure, el, mutedTimeline, setBox } from "../primitives";
import { markElement } from "../element";
import { ENV_LABEL_GAP, ENV_TAG_H } from "@/Diagram/geometry/metrics";
import { displayEnvName } from "../../../../shared/environmentDisplay";
import { sampleEnvTextColors } from "@/shared/envLabelStyle";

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

const TAG_H = ENV_TAG_H;
const TAG_R = 5;

export { displayEnvName };

function paintEnvTitle(
  title: SVGElement,
  label: string,
  colors: string[],
): void {
  while (title.firstChild) title.removeChild(title.firstChild);
  title.removeAttribute("fill");
  const chars = Array.from(label);
  if (!chars.length) return;
  const fills = sampleEnvTextColors(colors, chars.length);
  if (fills.length === 1 || new Set(fills).size === 1) {
    title.setAttribute("fill", fills[0] || "#e8eaed");
    title.textContent = label;
    return;
  }
  // 逐字实色：SVG 被 fit 缩小时 url(#gradient) 会掉回默认色
  for (let i = 0; i < chars.length; i++) {
    const span = el("tspan");
    span.setAttribute("fill", fills[i] || "#e8eaed");
    span.textContent = chars[i];
    title.appendChild(span);
  }
}

/** 多面标签外形：顶标签底边收尖，底标签顶边收尖 */
function facetTagPath(
  x: number,
  y: number,
  w: number,
  h: number,
  tip: "down" | "up",
): string {
  const r = TAG_R;
  const notch = 7;
  if (tip === "down") {
    return [
      `M ${x + r} ${y}`,
      `H ${x + w - r}`,
      `Q ${x + w} ${y} ${x + w} ${y + r}`,
      `V ${y + h - notch}`,
      `L ${x + w / 2} ${y + h}`,
      `L ${x} ${y + h - notch}`,
      `V ${y + r}`,
      `Q ${x} ${y} ${x + r} ${y}`,
      `Z`,
    ].join(" ");
  }
  return [
    `M ${x} ${y + notch}`,
    `L ${x + w / 2} ${y}`,
    `L ${x + w} ${y + notch}`,
    `V ${y + h - r}`,
    `Q ${x + w} ${y + h} ${x + w - r} ${y + h}`,
    `H ${x + r}`,
    `Q ${x} ${y + h} ${x} ${y + h - r}`,
    `Z`,
  ].join(" ");
}

function drawEnvLabel(
  parent: SVGSVGElement,
  opts: {
    envId: string;
    name: string;
    cx: number;
    y: number;
    role: "top" | "bottom";
    collapsed: boolean;
    colors: string[];
    onClick: (e: Event) => void;
  },
): void {
  const kind = opts.role === "top" ? "env-label-top" : "env-label-bottom";
  const label = opts.name;
  const tagW = Math.max(88, label.length * 8.2 + 24);
  const x = opts.cx - tagW / 2;
  const y = opts.y;
  const colors = opts.colors.filter(Boolean);

  const g = el("g");
  markElement(g, kind, opts.envId, {
    "data-env": opts.envId,
    "data-collapsed": opts.collapsed ? "1" : "0",
  });
  g.style.cursor = "pointer";

  const path = el("path", {
    "data-kind": "env-tag", "d": facetTagPath(x, y, tagW, TAG_H, opts.role === "top" ? "down" : "up"),
    "fill": "rgba(63,63,70,0.95)", "stroke": "rgba(248,113,113,0.85)", "stroke-width": "1.5",
  });
  g.appendChild(path);

  const title = el("text", {
    "data-kind": "env-title", "x": opts.cx,
    "y": opts.role === "top" ? y + TAG_H / 2 - 1 : y + TAG_H / 2 + 2, "text-anchor": "middle",
    "dominant-baseline": "middle", "font-size": UI_FONT_SIZE, "font-weight": "600",
  });
  paintEnvTitle(title, label, colors);
  g.appendChild(title);

  g.addEventListener("click", (e) => {
    e.stopPropagation();
    opts.onClick(e);
  });
  parent.appendChild(g);
}

/**
 * Environment 卡片底：必须画在生命线 / 消息之下（否则半透明黑也会挡住内容）。
 * 标签另见 drawEnvironmentLabels。
 */
export function drawEnvironmentCards(
  svg: SVGSVGElement,
  scene: FlowScene,
): void {
  for (const env of scene.environments) {
    if (env.collapsed) continue;
    if (scene.actors.some((a) => a.kind === "human" && a.name === env.name)) {
      continue;
    }
    const envId = env.id || env.name;
    const frame = el("g");
    markElement(frame, "env-frame", envId, {
      "data-env": envId,
    });
    const rect = el("rect");
    rect.setAttribute("data-kind", "env-box");
    setBox(rect, env.box);
    rect.setAttribute("rx", "8");
    rect.setAttribute("fill", "rgba(0,0,0,0.1)");
    rect.setAttribute("stroke", "rgba(255,255,255,0.1)");
    rect.setAttribute("stroke-width", "1.5");
    frame.appendChild(rect);
    svg.appendChild(frame);
  }
}

/** Environment 上下标签：画在内容之上，可点折叠（不画 ▸▾） */
export function drawEnvironmentLabels(
  svg: SVGSVGElement,
  scene: FlowScene,
  handlers: RenderHandlers,
): void {
  for (const env of scene.environments) {
    if (scene.actors.some((a) => a.kind === "human" && a.name === env.name)) {
      continue;
    }
    const collapsed = !!env.collapsed;
    const envId = env.id || env.name;
    const cx = env.box.x + env.box.width / 2;
    const onClick = (e: Event) => handlers.onEnvToggle?.(env.name, e);
    const colors = env.colors || [];

    const topY = env.box.y + 4;
    drawEnvLabel(svg, {
      envId,
      name: displayEnvName(env.name),
      cx,
      y: topY,
      role: "top",
      collapsed,
      colors,
      onClick,
    });

    const botY = env.box.y + env.box.height - TAG_H - 4;
    drawEnvLabel(svg, {
      envId,
      name: displayEnvName(env.name),
      cx,
      y: botY,
      role: "bottom",
      collapsed,
      colors,
      onClick,
    });
  }
}

export { ENV_TAG_H };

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
    const rect = el("rect", {
      "data-timeline-core": "1", "x": actor.centerX - stroke / 2, "y": y1, "width": stroke, "height": h,
      "rx": stroke / 2, "fill": mutedTimeline(baseColor),
    });
    g.appendChild(rect);
    const anchor = el("circle", {
      "data-morph-anchor": "1", "cx": actor.centerX, "cy": y1 + 4, "r": "2", "fill": "transparent",
    });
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
    rect.setAttribute("data-id", act.id);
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
