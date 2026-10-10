import type { FlowScene } from "../../types";
import { SEMANTIC } from "../../../palette";
import { el, SCENE_BG, UI_FONT_SIZE } from "../primitives";

function roundedBezierPath(points: Array<{ x: number; y: number }>, radius = 12): string {
  if (points.length < 2) return "";
  const parts = [`M ${points[0].x} ${points[0].y}`];
  for (let i = 1; i < points.length - 1; i += 1) {
    const prev = points[i - 1];
    const cur = points[i];
    const next = points[i + 1];
    const inLen = Math.hypot(cur.x - prev.x, cur.y - prev.y);
    const outLen = Math.hypot(next.x - cur.x, next.y - cur.y);
    const r = Math.min(radius, inLen / 2, outLen / 2);
    const inPoint = {
      x: cur.x + ((prev.x - cur.x) / (inLen || 1)) * r,
      y: cur.y + ((prev.y - cur.y) / (inLen || 1)) * r,
    };
    const outPoint = {
      x: cur.x + ((next.x - cur.x) / (outLen || 1)) * r,
      y: cur.y + ((next.y - cur.y) / (outLen || 1)) * r,
    };
    parts.push(`L ${inPoint.x} ${inPoint.y}`);
    // 二次 Bé塞尔由通道拐点控制：保留避障走廊，同时消除生硬直角。
    parts.push(`Q ${cur.x} ${cur.y} ${outPoint.x} ${outPoint.y}`);
  }
  const last = points[points.length - 1];
  parts.push(`L ${last.x} ${last.y}`);
  return parts.join(" ");
}

/** 宿主右侧 Stage in/out。overlay 模式改由宿主像素层绘制，主 SVG 不再画。 */
export function drawStageRail(svg: SVGSVGElement, scene: FlowScene): void {
  const rail = scene.stageRail;
  if (!rail || rail.overlay) return;

  const g = el("g");
  g.setAttribute("data-kind", "stage-rail");
  g.setAttribute("data-element", "1");
  g.setAttribute("data-morph-base", `stage-rail|${rail.stage}`);

  const panel = el("rect");
  panel.setAttribute("x", String(rail.box.x));
  panel.setAttribute("y", String(rail.box.y));
  panel.setAttribute("width", String(rail.box.width));
  panel.setAttribute("height", String(rail.box.height));
  panel.setAttribute("rx", "8");
  panel.setAttribute("ry", "8");
  panel.setAttribute("fill", SCENE_BG);
  panel.setAttribute("stroke", "rgba(89,98,115,0.45)");
  panel.setAttribute("stroke-width", "1");
  g.appendChild(panel);

  const title = el("text");
  title.setAttribute("x", String(rail.box.x + rail.box.width / 2));
  title.setAttribute("y", String(rail.box.y + 14));
  title.setAttribute("text-anchor", "middle");
  title.setAttribute("fill", "#a1a1aa");
  title.setAttribute("font-size", String(UI_FONT_SIZE - 1));
  title.textContent = rail.stage;
  g.appendChild(title);

  for (const grp of rail.choiceGroups || []) {
    const stroke =
      grp.kind === "out" ? "rgba(251,191,36,0.85)" : "rgba(96,165,250,0.85)";
    const r = el("rect");
    r.setAttribute("x", String(grp.x));
    r.setAttribute("y", String(grp.y));
    r.setAttribute("width", String(grp.w));
    r.setAttribute("height", String(grp.h));
    r.setAttribute("rx", "8");
    r.setAttribute("ry", "8");
    r.setAttribute("fill", "transparent");
    r.setAttribute("stroke", stroke);
    r.setAttribute("stroke-width", "1.25");
    r.setAttribute("stroke-dasharray", "4 3");
    r.setAttribute("data-kind", "stage-rail-choice");
    g.appendChild(r);
    const stem = el("path");
    stem.setAttribute(
      "d",
      `M ${grp.stem.x1} ${grp.stem.y1} L ${grp.stem.x2} ${grp.stem.y2}`,
    );
    stem.setAttribute("fill", "none");
    stem.setAttribute("stroke", stroke);
    stem.setAttribute("stroke-width", "1.5");
    g.appendChild(stem);
  }

  for (const chip of rail.chips || []) {
    const stroke = chip.kind === "out" ? SEMANTIC.stageOut : SEMANTIC.stageIn;
    const r = el("rect");
    r.setAttribute("x", String(chip.x));
    r.setAttribute("y", String(chip.y));
    r.setAttribute("width", String(chip.w));
    r.setAttribute("height", String(chip.h));
    r.setAttribute("rx", "6");
    r.setAttribute("ry", "6");
    r.setAttribute("fill", SCENE_BG);
    r.setAttribute("stroke", stroke);
    r.setAttribute("stroke-width", "1");
    r.setAttribute("data-kind", "stage-rail-chip");
    g.appendChild(r);
  }

  const drawSock = (
    sock: { id: string; label: string; kind: string; x: number; y: number },
    stroke: string,
  ) => {
    const sg = el("g");
    sg.setAttribute("data-kind", `stage-${sock.kind}`);
    sg.setAttribute("data-id", sock.id);
    sg.setAttribute("data-element", "1");
    const t = el("text");
    t.setAttribute("x", String(sock.x - 8));
    t.setAttribute("y", String(sock.y + 4));
    t.setAttribute("text-anchor", "end");
    t.setAttribute("fill", "#e8eaed");
    t.setAttribute("font-size", String(UI_FONT_SIZE));
    t.textContent = sock.label;
    sg.appendChild(t);
    const c = el("circle");
    c.setAttribute("cx", String(sock.x));
    c.setAttribute("cy", String(sock.y));
    c.setAttribute("r", "7");
    c.setAttribute("fill", SCENE_BG);
    c.setAttribute("stroke", stroke);
    c.setAttribute("stroke-width", "1.5");
    sg.appendChild(c);
    g.appendChild(sg);
  };

  for (const s of rail.inputs) drawSock(s, SEMANTIC.stageIn);
  for (const s of rail.outputs) drawSock(s, SEMANTIC.stageOut);

  for (const curve of rail.curves) {
    const cg = el("g");
    cg.setAttribute("data-kind", "stage-rail-curve");
    cg.setAttribute("data-element", "1");
    const path = el("path");
    const points = curve.points || [];
    if (points.length >= 2) {
      path.setAttribute("d", roundedBezierPath(points));
      path.setAttribute("stroke-linejoin", "round");
    } else {
      const mx = (curve.x1 + curve.x2) / 2;
      path.setAttribute(
        "d",
        `M ${curve.x1} ${curve.y1} C ${mx} ${curve.y1}, ${mx} ${curve.y2}, ${curve.x2} ${curve.y2}`,
      );
    }
    path.setAttribute("fill", "none");
    path.setAttribute(
      "stroke",
      curve.kind === "in" ? SEMANTIC.stageIn : SEMANTIC.stageOut,
    );
    path.setAttribute("stroke-opacity", "0.75");
    path.setAttribute("stroke-width", "1.4");
    path.setAttribute("stroke-dasharray", "16 14");
    path.setAttribute(
      "marker-end",
      curve.kind === "in" ? "url(#arrow-hop)" : "url(#arrow-colored)",
    );
    cg.appendChild(path);
    const lab = String(curve.label || "").trim();
    if (lab) {
      const mid = points.length >= 2
        ? points[Math.floor(points.length / 2)]
        : { x: (curve.x1 + curve.x2) / 2, y: (curve.y1 + curve.y2) / 2 };
      const t = el("text");
      t.setAttribute("x", String(mid.x + 4));
      t.setAttribute("y", String(mid.y - 4));
      t.setAttribute("fill", SEMANTIC.stageOut);
      t.setAttribute("font-size", String(UI_FONT_SIZE - 2));
      t.textContent = lab;
      cg.appendChild(t);
    }
    g.appendChild(cg);
  }

  svg.appendChild(g);
}
