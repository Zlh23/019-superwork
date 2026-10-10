import type { FlowScene } from "../../types";
import { drawFragmentFrame, drawPillFrame, el, setBox, UI_FONT_SIZE } from "../primitives";

export function drawFrames(
  svg: SVGSVGElement,
  scene: FlowScene,
  tabScope = "_",
): void {
    for (const frame of scene.frames) {
      const morphId = `${tabScope}|${frame.id}`;
      if (frame.kind === "async" || frame.kind === "human") {
        const g = drawPillFrame({
          kind: "frame",
          id: morphId,
          box: frame.box,
          label: frame.label,
          color: frame.color || "#f87171",
          dashed: true,
          frameKind: frame.kind,
        });
        svg.appendChild(g);
        continue;
      }

      if (
        frame.kind === "alt" ||
        frame.kind === "opt" ||
        frame.kind === "loop" ||
        frame.kind === "par" ||
        frame.kind === "other"
      ) {
        const g = drawFragmentFrame(frame);
        g.setAttribute("data-id", morphId);
        g.setAttribute("data-morph-base", `frame|${morphId}`);
        svg.appendChild(g);
        continue;
      }

      const g = el("g");
      g.setAttribute("data-kind", "frame");
      g.setAttribute("data-id", morphId);
      g.setAttribute("data-frame-kind", frame.kind);
      g.setAttribute("data-element", "1");
      g.setAttribute("data-morph-base", `frame|${morphId}`);
      const rect = el("rect");
      setBox(rect, frame.box);
      rect.setAttribute("rx", "2");
      rect.setAttribute("fill", "none");
      rect.setAttribute("stroke", "rgba(161,161,170,0.5)");
      rect.setAttribute("stroke-dasharray", "6 4");
      g.appendChild(rect);
      const label = el("text");
      label.setAttribute("x", String(frame.box.x + 6));
      label.setAttribute("y", String(frame.box.y + 12));
      label.setAttribute("fill", "#a1a1aa");
      label.setAttribute("font-size", String(UI_FONT_SIZE));
      label.textContent = frame.label;
      g.appendChild(label);
      svg.appendChild(g);
    }
}
