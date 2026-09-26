import type { FlowScene } from "../../types";
import { el } from "../primitives";

export function drawTabWraps(svg: SVGSVGElement, scene: FlowScene): void {
    for (const group of scene.tabGroups || []) {
      // stage event 芯片已标明展开项，不再画旧 tab 内容虚线框
      if (String(group.id || "").startsWith("ev:")) continue;
      const { x, y, width: w, height: boxH } = group.box;
      // 无内容框时仍靠文末芯片切换；此处跳过空虚线框
      if (!(w > 0 && boxH > 0) || x < -5) continue;

      const g = el("g");
      g.setAttribute("data-kind", "tabs");
      g.setAttribute("data-id", group.id);
      if (group.stage) g.setAttribute("data-stage", group.stage);

      const wrap = el("rect");
      wrap.setAttribute("data-kind", "tabs-wrap");
      wrap.setAttribute("x", String(x));
      wrap.setAttribute("y", String(y));
      wrap.setAttribute("width", String(w));
      wrap.setAttribute("height", String(boxH));
      wrap.setAttribute("rx", "6");
      wrap.setAttribute("fill", "rgba(39,39,42,0.22)");
      wrap.setAttribute("stroke", "rgba(161,161,170,0.45)");
      wrap.setAttribute("stroke-width", "1.25");
      wrap.setAttribute("stroke-dasharray", "5 4");
      g.appendChild(wrap);

      svg.appendChild(g);
    }
}
