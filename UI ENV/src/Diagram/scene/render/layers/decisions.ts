import type { FlowScene } from "../../types";
import { DOMAIN_PALETTE } from "../../../palette";
import { UI_FONT_SIZE, el } from "../primitives";

/**
 * Domain switch：菱形在所属 Domain 车道。
 * - 立刻离开（有错误）：文案由 Stage 输出虚线在菱形端绘制（琥珀），此处不画。
 * - 继续（通过）：文案贴菱形下方 Domain 时间线本端。
 */
export function drawDecisions(svg: SVGSVGElement, scene: FlowScene): void {
  for (const d of scene.decisions || []) {
    const actor = scene.actors.find((a) => a.id === d.actorId);
    const color = actor?.color || DOMAIN_PALETTE[0];

    const g = el("g");
    g.setAttribute("data-kind", "decision");
    g.setAttribute("data-id", d.id);
    g.setAttribute("data-element", "1");
    g.setAttribute("data-morph-base", `decision|${d.id}`);
    if (d.actorId) g.setAttribute("data-actor", d.actorId);

    const expr = String(d.expression || "switch").trim() || "switch";
    const rx = d.rx;
    const ry = d.ry;

    const diamond = el("polygon");
    diamond.setAttribute(
      "points",
      [
        `${d.cx},${d.cy - ry}`,
        `${d.cx + rx},${d.cy}`,
        `${d.cx},${d.cy + ry}`,
        `${d.cx - rx},${d.cy}`,
      ].join(" "),
    );
    diamond.setAttribute("fill", "rgba(28,31,36,0.92)");
    diamond.setAttribute("stroke", color);
    diamond.setAttribute("stroke-width", "1.8");
    g.appendChild(diamond);

    const label = el("text");
    label.setAttribute("x", String(d.cx));
    label.setAttribute("y", String(d.cy + 4));
    label.setAttribute("text-anchor", "middle");
    label.setAttribute("fill", "#e8eaed");
    label.setAttribute("font-size", String(UI_FONT_SIZE - 3));
    label.textContent = expr;
    g.appendChild(label);

    const continueCases = (d.cases || []).filter((c) => c.immediate === false);
    continueCases.forEach((c, i) => {
      const lab = String(c.label || "").trim();
      if (!lab) return;
      const t = el("text");
      t.setAttribute("x", String(d.cx));
      t.setAttribute("y", String(d.cy + ry + 14 + i * 14));
      t.setAttribute("text-anchor", "middle");
      t.setAttribute("fill", color);
      t.setAttribute("font-size", String(UI_FONT_SIZE - 3));
      t.setAttribute("data-kind", "decision-case");
      t.setAttribute("data-case", "continue");
      t.textContent = lab;
      g.appendChild(t);
    });

    svg.appendChild(g);
  }
}
