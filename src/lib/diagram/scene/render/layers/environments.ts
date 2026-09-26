import type { FlowScene } from "../../types";
import type { RenderHandlers } from "../handlers";
import { markElement } from "../element";
import { el, setBox, UI_FONT_SIZE } from "../primitives";
import {
  ENV_TAG_H,
} from "../../layout/reserveEnvLabelSpace";

const TAG_H = ENV_TAG_H;
const TAG_R = 5;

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
    // 顶边圆角，底边中间下折一点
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
  parent: SVGElement,
  opts: {
    envId: string;
    name: string;
    cx: number;
    y: number;
    role: "top" | "bottom";
    collapsed: boolean;
    onClick: (e: Event) => void;
  },
): void {
  const kind = opts.role === "top" ? "env-label-top" : "env-label-bottom";
  const prefix = opts.collapsed ? "▸" : "▾";
  const label = `${prefix} ${opts.name}`;
  const tagW = Math.max(100, label.length * 8.2 + 28);
  const x = opts.cx - tagW / 2;
  const y = opts.y;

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
  path.setAttribute("fill", "rgba(63,63,70,0.95)");
  path.setAttribute("stroke", "rgba(248,113,113,0.85)");
  path.setAttribute("stroke-width", "1.5");
  g.appendChild(path);

  const title = el("text");
  title.setAttribute("data-kind", "env-title");
  title.setAttribute("x", String(opts.cx));
  title.setAttribute(
    "y",
    String(
      opts.role === "top" ? y + TAG_H / 2 - 1 : y + TAG_H / 2 + 2,
    ),
  );
  title.setAttribute("text-anchor", "middle");
  title.setAttribute("dominant-baseline", "middle");
  title.setAttribute("fill", "#e8eaed");
  title.setAttribute("font-size", String(UI_FONT_SIZE));
  title.setAttribute("font-weight", "600");
  title.textContent = label;
  g.appendChild(title);

  g.addEventListener("click", (e) => {
    e.stopPropagation();
    opts.onClick(e);
  });
  parent.appendChild(g);
}

/**
 * Environment：外边框与上下标签分开成独立 Element。
 * - 框只负责围界，折叠时自行消失（不跟标签 FLIP 成一团）
 * - 上下标签各自往中线收；折叠态上下各一块多面标签
 */
export function drawEnvironments(
  svg: SVGSVGElement,
  scene: FlowScene,
  handlers: RenderHandlers,
): void {
  for (const env of scene.environments) {
    const collapsed = !!env.collapsed;
    const envId = env.id || env.name;
    const cx = env.box.x + env.box.width / 2;
    const onClick = (e: Event) => handlers.onEnvToggle?.(env.name, e);

    if (!collapsed) {
      const frame = el("g");
      markElement(frame, "env-frame", envId, {
        "data-env": envId,
      });
      frame.setAttribute("data-morph-base", `env-frame|${envId}`);
      frame.style.cursor = "pointer";
      const rect = el("rect");
      rect.setAttribute("data-kind", "env-box");
      setBox(rect, env.box);
      rect.setAttribute("fill", "none");
      rect.setAttribute("stroke", "rgba(232,236,240,0.32)");
      rect.setAttribute("stroke-width", "1.5");
      frame.appendChild(rect);
      frame.addEventListener("click", (e) => {
        e.stopPropagation();
        onClick(e);
      });
      svg.appendChild(frame);
    }

    // 上标签：贴顶边内侧；下标签：贴底边内侧（盒高已为标签带留白）
    const topY = env.box.y + 4;
    drawEnvLabel(svg, {
      envId,
      name: env.name,
      cx,
      y: topY,
      role: "top",
      collapsed,
      onClick,
    });

    const botY = env.box.y + env.box.height - TAG_H - 4;
    drawEnvLabel(svg, {
      envId,
      name: env.name,
      cx,
      y: botY,
      role: "bottom",
      collapsed,
      onClick,
    });
  }
}

export { ENV_TAG_H };
