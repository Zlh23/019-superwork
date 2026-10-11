import type { FrameNode, FlowScene } from "../../types";
import { UI_FONT_SIZE, el, setBox, solidTint } from "../primitives";
import { DOMAIN_PALETTE } from "@/shared/palette";

export function drawFrames(
  svg: SVGSVGElement,
  scene: FlowScene,
): void {
    for (const frame of scene.frames) {
      const morphId = frame.id;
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
        svg.appendChild(g);
        continue;
      }

      const g = el("g", {
        "data-kind": "frame", "data-id": morphId, "data-frame-kind": frame.kind, "data-element": "1"
      });
      const rect = el("rect");
      setBox(rect, frame.box);
      rect.setAttribute("rx", "2");
      rect.setAttribute("fill", "none");
      rect.setAttribute("stroke", "rgba(161,161,170,0.5)");
      rect.setAttribute("stroke-dasharray", "6 4");
      g.appendChild(rect);
      const label = el("text", {
        "x": frame.box.x + 6, "y": frame.box.y + 12, "fill": "#a1a1aa", "font-size": UI_FONT_SIZE,
      });
      label.textContent = frame.label;
      g.appendChild(label);
      svg.appendChild(g);
    }
}

/**
 * Domain switch：菱形在所属 Domain 车道。
 * - 立刻离开（有错误）：文案由 Stage 输出虚线在菱形端绘制（琥珀），此处不画。
 * - 继续（通过）：文案贴菱形下方 Domain 时间线本端。
 */
export function drawDecisions(svg: SVGSVGElement, scene: FlowScene): void {
  for (const d of scene.decisions || []) {
    const actor = scene.actors.find((a) => a.id === d.actorId);
    const color = actor?.color || DOMAIN_PALETTE[0];

    const g = el("g", {
      "data-kind": "decision", "data-id": d.id, "data-element": "1"
    });
    if (d.actorId) g.setAttribute("data-actor", d.actorId);

    const expr = String(d.expression || "switch").trim() || "switch";
    const rx = d.rx;
    const ry = d.ry;

    const diamond = el("polygon", {
      "points": [
        `${d.cx},${d.cy - ry}`,
        `${d.cx + rx},${d.cy}`,
        `${d.cx},${d.cy + ry}`,
        `${d.cx - rx},${d.cy}`,
      ].join(" "),
      "fill": "rgba(28,31,36,0.92)", "stroke": color, "stroke-width": "1.8",
    });
    g.appendChild(diamond);

    const label = el("text", {
      "x": d.cx, "y": d.cy + 4, "text-anchor": "middle", "fill": "#e8eaed", "font-size": UI_FONT_SIZE - 3,
    });
    label.textContent = expr;
    g.appendChild(label);

    const continueCases = (d.cases || []).filter((c) => c.immediate === false);
    continueCases.forEach((c, i) => {
      const lab = String(c.label || "").trim();
      if (!lab) return;
      const t = el("text", {
        "x": d.cx, "y": d.cy + ry + 14 + i * 14, "text-anchor": "middle", "fill": color,
        "font-size": UI_FONT_SIZE - 3, "data-kind": "decision-case", "data-case": "continue",
      });
      t.textContent = lab;
      g.appendChild(t);
    });

    svg.appendChild(g);
  }
}

export function drawTabWraps(svg: SVGSVGElement, scene: FlowScene): void {
    for (const group of scene.tabGroups || []) {
      const { x, y, width: w, height: boxH } = group.box;
      // 无内容框时仍靠文末芯片切换；此处跳过空虚线框
      if (!(w > 0 && boxH > 0) || x < -5) continue;

      const g = el("g");
      g.setAttribute("data-kind", "tabs");
      g.setAttribute("data-id", group.id);
      if (group.stage) g.setAttribute("data-stage", group.stage);

      const wrap = el("rect", {
        "data-kind": "tabs-wrap", "x": x, "y": y, "width": w, "height": boxH, "rx": "6",
        "fill": "rgba(39,39,42,0.22)", "stroke": "rgba(161,161,170,0.45)", "stroke-width": "1.25",
        "stroke-dasharray": "5 4",
      });
      g.appendChild(wrap);

      svg.appendChild(g);
    }
}

function drawFragmentFrame(frame: FrameNode): SVGGElement {
  const g = el("g", {
    "data-kind": "frame", "data-id": frame.id, "data-frame-kind": frame.kind, "data-element": "1"
  }) as SVGGElement;

  const { x, y, width: w } = frame.box;
  const stroke = "rgba(200, 206, 214, 0.75)";

  const rect = el("rect");
  setBox(rect, frame.box);
  rect.setAttribute("fill", "none");
  rect.setAttribute("stroke", stroke);
  rect.setAttribute("stroke-width", "1.5");
  rect.setAttribute("stroke-dasharray", "6 4");
  rect.style.pointerEvents = "none";
  g.appendChild(rect);

  // 左上角 kind 标签底（alt / opt …）
  const kindLabel = frame.kind === "other" ? frame.label.split(/\s+/)[0] : frame.kind;
  const pillW = Math.max(36, kindLabel.length * 8 + 14);
  const pillH = 22;
  const pill = el("rect", {
    "x": x, "y": y, "width": pillW, "height": pillH, "fill": "rgba(63,63,70,0.95)", "stroke": stroke,
    "stroke-width": "1",
  });
  g.appendChild(pill);

  const kindText = el("text", {
    "x": x + pillW / 2, "y": y + pillH / 2 + 1, "text-anchor": "middle", "dominant-baseline": "middle",
    "fill": "#e8eaed", "font-size": UI_FONT_SIZE, "font-weight": "600",
  });
  kindText.textContent = kindLabel;
  g.appendChild(kindText);

  // 条件标签 + else 分割线
  const sections = frame.sections || [];
  for (let i = 0; i < sections.length; i++) {
    const sec = sections[i];
    if (i > 0) {
      const div = el("line", {
        "x1": x, "y1": sec.y, "x2": x + w, "y2": sec.y, "stroke": stroke, "stroke-width": "1.25",
        "stroke-dasharray": "6 4",
      });
      div.style.pointerEvents = "none";
      g.appendChild(div);
    }
    if (!sec.label) continue;
    const label = el("text");
    const lx = i === 0 ? x + pillW + 8 : x + 10;
    const ly = i === 0 ? y + pillH / 2 + 1 : sec.y - 6;
    label.setAttribute("x", String(lx));
    label.setAttribute("y", String(ly));
    if (i === 0) {
      label.setAttribute("dominant-baseline", "middle");
    }
    label.setAttribute("fill", "#c5cad3");
    label.setAttribute("font-size", String(UI_FONT_SIZE));
    label.textContent = sec.label;
    g.appendChild(label);
  }

  return g;
}

function drawPillFrame(opts: {
  kind: string;
  id: string;
  box: { x: number; y: number; width: number; height: number };
  label: string;
  color: string;
  dashed?: boolean;
  frameKind?: string;
}): SVGGElement {
  const g = el("g") as SVGGElement;
  g.setAttribute("data-kind", opts.kind);
  g.setAttribute("data-id", opts.id);
  if (opts.frameKind) g.setAttribute("data-frame-kind", opts.frameKind);
  g.setAttribute("data-element", "1");

  const { x, y, width: w, height: h } = opts.box;
  const c = opts.color;
  const r = 8;
  const pillPadX = 10;
  const pillPadY = 4;
  const fontSize = UI_FONT_SIZE;
  const tw = Math.max(40, opts.label.length * (fontSize * 0.62));
  const th = fontSize + 2;
  const pillW = tw + pillPadX * 2;
  const pillH = th + pillPadY * 2;
  const pillCenterX = Math.min(
    x + w - pillW / 2 - 4,
    Math.max(x + pillW / 2 + 4, x + w / 2),
  );
  const pillX = pillCenterX - pillW / 2;
  const pillY = y - pillH / 2;
  const gapL = pillX - 2;
  const gapR = pillX + pillW + 2;

  // 顶边中间留缺口给 pill（旧 async 框画法）
  const d = [
    `M ${gapR} ${y}`,
    `H ${x + w - r}`,
    `Q ${x + w} ${y} ${x + w} ${y + r}`,
    `V ${y + h - r}`,
    `Q ${x + w} ${y + h} ${x + w - r} ${y + h}`,
    `H ${x + r}`,
    `Q ${x} ${y + h} ${x} ${y + h - r}`,
    `V ${y + r}`,
    `Q ${x} ${y} ${x + r} ${y}`,
    `H ${gapL}`,
  ].join(" ");

  const frame = el("path", {
    "d": d, "fill": "none", "stroke": c, "stroke-width": "1.75",
  });
  if (opts.dashed) frame.setAttribute("stroke-dasharray", "7 5");
  frame.setAttribute("stroke-linecap", "round");
  frame.setAttribute("stroke-linejoin", "round");
  frame.style.pointerEvents = "none";
  g.appendChild(frame);

  const pill = el("rect", {
    "x": pillX, "y": pillY, "width": Math.min(pillW, w - 8), "height": pillH, "rx": "8",
    "fill": solidTint(c), "stroke": c, "stroke-width": "1.25",
  });
  g.appendChild(pill);

  const label = el("text", {
    "x": pillCenterX, "y": pillY + pillH / 2 + 0.5, "text-anchor": "middle",
    "dominant-baseline": "middle", "fill": c, "font-size": fontSize, "font-weight": "600",
  });
  label.textContent = opts.label;
  g.appendChild(label);

  return g;
}
