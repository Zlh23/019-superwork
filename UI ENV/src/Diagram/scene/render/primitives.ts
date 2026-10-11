
export const NS = "http://www.w3.org/2000/svg";
export const LABEL_BG = "#181c21";
/** 与工作台右卡 CONTROL 底同色。 */
export const SCENE_BG = "#181c21";
/** 边界 tag 统一白（不随 Domain 变色） */
export const TAG_STROKE = "#f4f4f5";
export const TAG_FILL = "color-mix(in srgb, #f4f4f5 22%, #15171a)";
export const TAG_TEXT = "#f4f4f5";
/** 跨 ENV hop 线/载荷（如 Question / App） */
export const HOP_STROKE = "#a1a1aa";
export const HOP_PAYLOAD = "#a1a1aa";
/** 跨 ENV 边界埠：圆环外半径 */
/** 与文档 Markdown（--ui-font-size）统一 */
export {UI_FONT_SIZE, estimateLabelWidth, fitActorTagBox} from "../../geometry/metrics.ts";
import {UI_FONT_SIZE, estimateLabelWidth} from "../../geometry/metrics.ts";

export function solidTint(color: string): string {
  return `color-mix(in srgb, ${color} 30%, #000)`;
}

export function mutedTimeline(color: string): string {
  return `color-mix(in srgb, ${color} 28%, #15171a)`;
}

export function isBlankArrowLabel(label: string): boolean {
  const t = String(label || "").trim();
  return !t || t === "·" || t === "-" || t === "." || t === "•";
}

/** 入口 event 自环：本 Domain 自己检测到（无人/无数据入站调用） */
export function eventSelfRing(cx: number, cy: number, color: string): SVGElement {
  const g = el("g");
  g.setAttribute("data-kind", "event-self-ring");
  const bulge = 12;
  const path = el("path", {
    "d": `M ${cx + 1} ${cy - 6} C ${cx + bulge + 8} ${cy - 8}, ${cx + bulge + 8} ${cy + 8}, ${cx + 1} ${cy + 6}`,
    "fill": "none", "stroke": color, "stroke-width": "1.75",
  });
  g.appendChild(path);
  const tip = el("polygon");
  tip.setAttribute(
    "points",
    `${cx + 1},${cy + 6} ${cx + 7},${cy + 2} ${cx + 7},${cy + 10}`,
  );
  tip.setAttribute("fill", color);
  g.appendChild(tip);
  return g;
}

/** 估算标签文字宽（与方法方块同量级） */
/**
 * 输入 event tag：六边形长条（两端尖，像领形）。白色，不随 Domain。
 * 文案居中；返回整组，调用方挂 data-element。
 */
export function eventInTag(
  cx: number,
  cy: number,
  text: string,
  _color: string,
  opts?: { fontSize?: number },
): SVGElement {
  const baseFs = opts?.fontSize ?? UI_FONT_SIZE;
  const label = String(text || "").trim();
  let fs = baseFs;
  const padX = 10;
  const h = Math.max(fs + 8, 20);
  const tip = Math.max(8, h * 0.45);
  let textW = estimateLabelWidth(label, fs);
  const innerW = textW + padX * 2;
  fs = fitTagFontSize(label, innerW, baseFs);
  textW = estimateLabelWidth(label, fs);
  const w = textW + padX * 2 + tip * 2;
  const left = cx - w / 2;
  const right = cx + w / 2;
  const top = cy - h / 2;
  const bot = cy + h / 2;
  // 左尖 → 上左 → 上右 → 右尖 → 下右 → 下左
  const d = [
    `M ${left} ${cy}`,
    `L ${left + tip} ${top}`,
    `L ${right - tip} ${top}`,
    `L ${right} ${cy}`,
    `L ${right - tip} ${bot}`,
    `L ${left + tip} ${bot}`,
    "Z",
  ].join(" ");

  return boundaryTag("in", cx, cy, label, fs, d);
}

function fitTagFontSize(
  label: string,
  maxInnerW: number,
  base = UI_FONT_SIZE,
): number {
  let fs = base;
  while (fs > 11 && estimateLabelWidth(label, fs) > maxInnerW * 0.9) {
    fs -= 1;
  }
  return fs;
}

/**
 * 浅沙漏 path（腰内收约 5% 宽）— 与 out-tag / 展开图 OUT 共用。
 */
export function hourglassPathD(
  cx: number,
  cy: number,
  w: number,
  h: number,
): string {
  const pinch = Math.max(3, w * 0.05);
  const left = cx - w / 2;
  const right = cx + w / 2;
  const top = cy - h / 2;
  const bot = cy + h / 2;
  return [
    `M ${left} ${top}`,
    `L ${right} ${top}`,
    `L ${right - pinch} ${cy}`,
    `L ${right} ${bot}`,
    `L ${left} ${bot}`,
    `L ${left + pinch} ${cy}`,
    "Z",
  ].join(" ");
}

/**
 * 输出边界 tag：浅沙漏（腰只略收）。白色，不随 Domain。
 */
export function eventOutTag(
  cx: number,
  cy: number,
  text: string,
  _color: string,
  opts?: { fontSize?: number },
): SVGElement {
  const baseFs = opts?.fontSize ?? UI_FONT_SIZE;
  const label = String(text || "").trim();
  let fs = baseFs;
  const padX = 10;
  let textW = estimateLabelWidth(label, fs);
  const h = Math.max(fs + 8, 20);
  const pinch = Math.max(3, (textW + padX * 2) * 0.05);
  let w = textW + padX * 2;
  fs = fitTagFontSize(label, w - pinch * 2, baseFs);
  textW = estimateLabelWidth(label, fs);
  w = textW + padX * 2;

  const d = hourglassPathD(cx, cy, w, h);

  return boundaryTag("out", cx, cy, label, fs, d);
}

function boundaryTag(io: "in" | "out", cx: number, cy: number, label: string, fontSize: number, d: string) {
  const group = el("g", { "data-kind": `event-${io}-tag`, "data-io": io });
  group.appendChild(el("path", { d, fill: TAG_FILL, stroke: TAG_STROKE, "stroke-width": "1.25" }));
  if (label) {
    const text = el("text", {
      x: cx, y: cy, "text-anchor": "middle", "dominant-baseline": "middle",
      fill: TAG_TEXT, "font-size": fontSize, "font-weight": "600",
    });
    text.textContent = label;
    group.appendChild(text);
  }
  return group;
}

/** Domain 标签几何（略小于 Mermaid 默认，底边/顶边对齐以便接生命线） */
/** 画出独立可 morph 的 Domain 标签（头/脚分离，避免整列高盒当原点） */
export function drawActorBox(
  parent: SVGElement,
  box: { x: number; y: number; width: number; height: number },
  name: string,
  color: string,
  centerX: number,
  opts: {
    actorId: string;
    role: "header" | "footer";
    envId?: string;
    domain?: string;
    onClick?: (e: Event) => void;
    onDblClick?: (e: Event) => void;
  },
) {
  const g = el("g");
  const kind = opts.role === "footer" ? "actor-footer" : "actor-header";
  g.setAttribute("data-element", "1");
  g.setAttribute("data-kind", kind);
  g.setAttribute("data-id", opts.actorId);
  g.setAttribute("data-actor", opts.actorId);
  if (opts.envId) g.setAttribute("data-env", opts.envId);
  if (opts.domain) g.setAttribute("data-domain", opts.domain);
  if (opts.onClick || opts.onDblClick) {
    g.style.cursor = "pointer";
  }
  if (opts.onClick) {
    g.addEventListener("click", opts.onClick);
  }
  if (opts.onDblClick) {
    g.addEventListener("dblclick", opts.onDblClick);
  }

  // box 已由 applyActorTagGeometry 收紧并对齐生命线
  const fontSize = UI_FONT_SIZE;

  const head = el("rect");
  setBox(head, box);
  head.setAttribute("rx", "3");
  head.setAttribute("fill", "#0c0d0f");
  head.setAttribute("stroke", color);
  head.setAttribute("stroke-width", "1.5");
  g.appendChild(head);

  const text = el("text", {
    "x": centerX, "y": box.y + box.height / 2 + 1, "text-anchor": "middle",
    "dominant-baseline": "middle", "fill": color, "font-size": fontSize, "font-weight": "600",
  });
  text.textContent = name;
  g.appendChild(text);
  parent.appendChild(g);
}

/** 内置 Human：名字与人形都位于第一条 Stage 之上，接生命线 */
export function drawHumanFigure(
  parent: SVGElement,
  box: { x: number; y: number; width: number; height: number },
  name: string,
  color: string,
  centerX: number,
  opts: { actorId: string; role: "header" | "footer" },
) {
  const g = el("g");
  const kind = opts.role === "footer" ? "actor-footer" : "actor-header";
  g.setAttribute("data-element", "1");
  g.setAttribute("data-kind", kind);
  g.setAttribute("data-id", opts.actorId);
  g.setAttribute("data-actor", opts.actorId);
  g.setAttribute("data-actor-type", "human");

  const cx = centerX;
  const stroke = color || "#e8eaed";
  // 固定尺寸：名字在人物上方，避免人物下方的文字落入第一条 Stage。
  const r = 8;
  const headCy = box.y + r + 2;
  const neckY = headCy + r;
  const hipY = neckY + 16;
  const footY = hipY + 12;

  const head = el("circle", {
    "cx": cx, "cy": headCy, "r": r, "fill": "none", "stroke": stroke, "stroke-width": "1.5",
  });
  g.appendChild(head);

  const torso = el("line", {
    "x1": cx, "y1": neckY, "x2": cx, "y2": hipY, "stroke": stroke, "stroke-width": "1.5",
    "stroke-linecap": "round",
  });
  g.appendChild(torso);

  const armY = neckY + 5;
  const arms = el("line", {
    "x1": cx - 11, "y1": armY, "x2": cx + 11, "y2": armY, "stroke": stroke, "stroke-width": "1.5",
    "stroke-linecap": "round",
  });
  g.appendChild(arms);

  const leg = (dx: number) => {
    const ln = el("line", {
      "x1": cx, "y1": hipY, "x2": cx + dx, "y2": footY, "stroke": stroke, "stroke-width": "1.5",
      "stroke-linecap": "round",
    });
    g.appendChild(ln);
  };
  leg(-9);
  leg(9);

  const text = el("text", {
    "x": cx, "y": box.y - 4, "text-anchor": "middle", "dominant-baseline": "auto", "fill": stroke,
    "font-size": UI_FONT_SIZE - 1, "font-weight": "600",
  });
  text.textContent = name;
  g.appendChild(text);
  parent.appendChild(g);
}

export function el(name: string, attributes: Record<string, string | number | boolean> = {}): SVGElement {
  const node = document.createElementNS(NS, name);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, String(value));
  return node;
}

export function setBox(
  node: SVGElement,
  box: { x: number; y: number; width: number; height: number },
) {
  node.setAttribute("x", String(box.x));
  node.setAttribute("y", String(box.y));
  node.setAttribute("width", String(box.width));
  node.setAttribute("height", String(box.height));
}

export function arrowMarker(id: string, color: string): SVGMarkerElement {
  const marker = el("marker", {
    "id": id, "viewBox": "0 0 10 10", "refX": "9", "refY": "5", "markerWidth": "7", "markerHeight": "7",
    "orient": "auto-start-reverse",
  }) as SVGMarkerElement;
  const tip = el("path");
  tip.setAttribute("d", "M 0 0 L 10 5 L 0 10 z");
  tip.setAttribute("fill", color);
  marker.appendChild(tip);
  return marker;
}

export function splitHopLabel(
  label: string,
): { payload: string; port: string; event?: string } | null {
  const raw = String(label || "").trim();
  // "{{Snapshot}} / Http · event Http.In" 或 "{{Snapshot}} / Http"
  const ev = raw.match(/\s*·\s*event\s+(.+)$/i);
  const head = ev ? raw.slice(0, ev.index).trim() : raw;
  const eventName = ev ? ev[1].trim() : "";
  const m = head.match(/^(.+?)\s*\/\s*([A-Za-z_]\w*)\s*$/);
  if (!m) return null;
  const payload = m[1].trim();
  if (
    !/^\{\{/.test(payload) &&
    !/^«/.test(payload) &&
    !/^\$\{/.test(payload) &&
    !/^[A-Z]/.test(payload)
  ) {
    return null;
  }
  return { payload, port: m[2], event: eventName || undefined };
}

/** Domain 生命线 ↔ 埠外侧；直线。入站可带箭头（指向真实 Domain，不指 port） */
export function stub(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  opts?: { arrow?: boolean },
): SVGElement {
  const g = el("g");
  g.setAttribute("data-kind", "hop-stub");
  const dx = x2 - x1;
  if (Math.abs(dx) < 2) return g;
  const line = el("line", {
    "x1": x1, "y1": y1, "x2": x2, "y2": y2, "stroke": HOP_STROKE, "stroke-width": "3",
    "stroke-linecap": "round",
  });
  if (opts?.arrow) {
    line.setAttribute("marker-end", "url(#arrow-hop)");
  }
  line.style.pointerEvents = "none";
  g.appendChild(line);
  return g;
}

/** stub 旁短标签：出站 send / 入站 event */

/** Shared light particle for straight calls and curved Stage IO edges. */
export function drawSpark(layer: SVGElement, color: string, glowClass = "") {
  const spot = el("line", {
    "class": "flow-spark-spot", "stroke": color, "stroke-width": "3.5", "stroke-linecap": "round",
    "opacity": "0.85",
  });
  spot.style.filter = `drop-shadow(0 0 3px ${color})`;
  const particle = el("g");
  particle.setAttribute("class", "flow-spark");
  const glow = el("circle");
  if (glowClass) glow.setAttribute("class", glowClass);
  glow.setAttribute("r", String(4.5 * 1.6));
  glow.setAttribute("cx", "0");
  glow.setAttribute("cy", "0");
  glow.setAttribute("fill", color);
  glow.setAttribute("opacity", "0.28");
  const core = el("circle", {
    "r": "4.5", "cx": "0", "cy": "0", "fill": "#f4f4f5", "stroke": color, "stroke-width": "1.2",
  });
  particle.append(glow, core);
  layer.append(spot, particle);
  return { spot, particle, remove: () => { spot.remove(); particle.remove(); } };
}
