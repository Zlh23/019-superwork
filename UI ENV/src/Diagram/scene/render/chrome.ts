import type { FlowScene, SceneMeta } from "../types";
import type { RenderHandlers } from "./handlers";
import { el, UI_FONT_SIZE } from "./primitives";

/**
 * Stage / Substage / Tab 交互 chrome。
 * 状态图（上层 StageMap）管 stage 切换；流程图上 event 输入/输出由 emit + messages 层标出。
 * 此处只保留 substage。
 */
export function drawChrome(
  svg: SVGSVGElement,
  scene: FlowScene,
  meta: SceneMeta,
  handlers: RenderHandlers,
): void {
    for (const sub of scene.substages || []) {
      const g = el("g");
      g.setAttribute("data-kind", "substage");
      g.setAttribute("data-id", sub.id);
      g.setAttribute("data-element", "1");
      g.setAttribute("data-morph-base", `substage|${sub.id}`);
      const open = meta.activeSubstages?.has(sub.id) ?? true;
      g.style.cursor = "pointer";

      const x = sub.box.x;
      const y = sub.box.y;
      const w = sub.box.width;
      const h = sub.box.height || 24;
      const r = 5;

      const header = el("path");
      header.setAttribute(
        "d",
        `M ${x + r} ${y} H ${x + w - r} Q ${x + w} ${y} ${x + w} ${y + r} V ${y + h - r} Q ${x + w} ${y + h} ${x + w - r} ${y + h} H ${x + r} Q ${x} ${y + h} ${x} ${y + h - r} V ${y + r} Q ${x} ${y} ${x + r} ${y} Z`,
      );
      header.setAttribute("fill", "rgba(176,182,190,0.36)");
      header.setAttribute("stroke", "rgba(198,203,210,0.5)");
      header.setAttribute("stroke-width", "1");
      g.appendChild(header);

      const label = el("text");
      label.setAttribute("x", String(x + w / 2));
      label.setAttribute("y", String(y + h / 2));
      label.setAttribute("text-anchor", "middle");
      label.setAttribute("dominant-baseline", "middle");
      label.setAttribute("fill", "#000");
      label.setAttribute("stroke", "#fff");
      label.setAttribute("stroke-width", "2.5");
      label.setAttribute("paint-order", "stroke");
      label.setAttribute("stroke-linejoin", "round");
      label.setAttribute("font-size", String(UI_FONT_SIZE));
      label.setAttribute("font-weight", "600");
      label.textContent = `${open ? "▾" : "▸"} ${sub.label}`;
      g.appendChild(label);

      g.addEventListener("click", (e) => {
        e.stopPropagation();
        handlers.onSubStageToggle?.(sub.id, e);
      });
      svg.appendChild(g);
    }
}
