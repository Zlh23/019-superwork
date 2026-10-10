import type { FlowScene, SceneMeta } from "../../types";
import type { RenderHandlers } from "../handlers";
import { markElement } from "../element";
import { el, setBox, UI_FONT_SIZE } from "../primitives";
import {
  ENV_TAG_H,
} from "../../layout/reserveEnvLabelSpace";
import { displayEnvName } from "../../envDisplay";
import { sampleEnvTextColors } from "../../../envLabelStyle";
import { domainColorsForEnvName } from "../../layout/extract/colors";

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

/** 多面标签外形：顶标签底边收尖，底标签顶边收尖（与 event-chip 同系） */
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
  g.setAttribute("data-morph-base", `${kind}|${opts.envId}`);
  g.style.cursor = "pointer";

  const path = el("path");
  path.setAttribute("data-kind", "env-tag");
  path.setAttribute(
    "d",
    facetTagPath(x, y, tagW, TAG_H, opts.role === "top" ? "down" : "up"),
  );
  // 底板保持中性；Domain 色只上文字
  path.setAttribute("fill", "rgba(63,63,70,0.95)");
  path.setAttribute("stroke", "rgba(248,113,113,0.85)");
  path.setAttribute("stroke-width", "1.5");
  g.appendChild(path);

  const title = el("text");
  title.setAttribute("data-kind", "env-title");
  title.setAttribute("x", String(opts.cx));
  title.setAttribute(
    "y",
    String(opts.role === "top" ? y + TAG_H / 2 - 1 : y + TAG_H / 2 + 2),
  );
  title.setAttribute("text-anchor", "middle");
  title.setAttribute("dominant-baseline", "middle");
  title.setAttribute("font-size", String(UI_FONT_SIZE));
  title.setAttribute("font-weight", "600");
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
    frame.setAttribute("data-morph-base", `env-frame|${envId}`);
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
  meta?: SceneMeta,
): void {
  for (const env of scene.environments) {
    if (scene.actors.some((a) => a.kind === "human" && a.name === env.name)) {
      continue;
    }
    const collapsed = !!env.collapsed;
    const envId = env.id || env.name;
    const cx = env.box.x + env.box.width / 2;
    const onClick = (e: Event) => handlers.onEnvToggle?.(env.name, e);
    const colors = domainColorsForEnvName(
      env.name,
      meta?.moduleToEnv,
      meta?.collapsedStubs,
    );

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
