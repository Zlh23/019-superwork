import type { FrameNode } from "../types";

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
export const UI_FONT_SIZE = 15;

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
  const path = el("path");
  path.setAttribute(
    "d",
    `M ${cx + 1} ${cy - 6} C ${cx + bulge + 8} ${cy - 8}, ${cx + bulge + 8} ${cy + 8}, ${cx + 1} ${cy + 6}`,
  );
  path.setAttribute("fill", "none");
  path.setAttribute("stroke", color);
  path.setAttribute("stroke-width", "1.75");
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
export function estimateLabelWidth(text: string, fontSize = UI_FONT_SIZE): number {
  return Math.max(String(text || "").length * (fontSize * 0.58), fontSize * 1.6);
}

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
  let innerW = textW + padX * 2;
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

  const g = el("g");
  g.setAttribute("data-kind", "event-in-tag");
  g.setAttribute("data-io", "in");
  const path = el("path");
  path.setAttribute("d", d);
  path.setAttribute("fill", TAG_FILL);
  path.setAttribute("stroke", TAG_STROKE);
  path.setAttribute("stroke-width", "1.25");
  g.appendChild(path);
  if (label) {
    const t = el("text");
    t.setAttribute("x", String(cx));
    t.setAttribute("y", String(cy));
    t.setAttribute("text-anchor", "middle");
    t.setAttribute("dominant-baseline", "middle");
    t.setAttribute("fill", TAG_TEXT);
    t.setAttribute("font-size", String(fs));
    t.setAttribute("font-weight", "600");
    t.textContent = label;
    g.appendChild(t);
  }
  return g;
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
  let pinch = Math.max(3, (textW + padX * 2) * 0.05);
  let w = textW + padX * 2;
  fs = fitTagFontSize(label, w - pinch * 2, baseFs);
  textW = estimateLabelWidth(label, fs);
  w = textW + padX * 2;

  const d = hourglassPathD(cx, cy, w, h);

  const g = el("g");
  g.setAttribute("data-kind", "event-out-tag");
  g.setAttribute("data-io", "out");
  const path = el("path");
  path.setAttribute("d", d);
  path.setAttribute("fill", TAG_FILL);
  path.setAttribute("stroke", TAG_STROKE);
  path.setAttribute("stroke-width", "1.25");
  g.appendChild(path);

  if (label) {
    const t = el("text");
    t.setAttribute("x", String(cx));
    t.setAttribute("y", String(cy));
    t.setAttribute("text-anchor", "middle");
    t.setAttribute("dominant-baseline", "middle");
    t.setAttribute("fill", TAG_TEXT);
    t.setAttribute("font-size", String(fs));
    t.setAttribute("font-weight", "600");
    t.textContent = label;
    g.appendChild(t);
  }
  return g;
}

export function drawFragmentFrame(frame: FrameNode): SVGGElement {
  const g = el("g") as SVGGElement;
  g.setAttribute("data-kind", "frame");
  g.setAttribute("data-id", frame.id);
  g.setAttribute("data-frame-kind", frame.kind);
  g.setAttribute("data-element", "1");
  g.setAttribute("data-morph-base", `frame|${frame.id}`);

  const { x, y, width: w, height: h } = frame.box;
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
  const pill = el("rect");
  pill.setAttribute("x", String(x));
  pill.setAttribute("y", String(y));
  pill.setAttribute("width", String(pillW));
  pill.setAttribute("height", String(pillH));
  pill.setAttribute("fill", "rgba(63,63,70,0.95)");
  pill.setAttribute("stroke", stroke);
  pill.setAttribute("stroke-width", "1");
  g.appendChild(pill);

  const kindText = el("text");
  kindText.setAttribute("x", String(x + pillW / 2));
  kindText.setAttribute("y", String(y + pillH / 2 + 1));
  kindText.setAttribute("text-anchor", "middle");
  kindText.setAttribute("dominant-baseline", "middle");
  kindText.setAttribute("fill", "#e8eaed");
  kindText.setAttribute("font-size", String(UI_FONT_SIZE));
  kindText.setAttribute("font-weight", "600");
  kindText.textContent = kindLabel;
  g.appendChild(kindText);

  // 条件标签 + else 分割线
  const sections = frame.sections || [];
  for (let i = 0; i < sections.length; i++) {
    const sec = sections[i];
    if (i > 0) {
      const div = el("line");
      div.setAttribute("x1", String(x));
      div.setAttribute("y1", String(sec.y));
      div.setAttribute("x2", String(x + w));
      div.setAttribute("y2", String(sec.y));
      div.setAttribute("stroke", stroke);
      div.setAttribute("stroke-width", "1.25");
      div.setAttribute("stroke-dasharray", "6 4");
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

export function drawPillFrame(opts: {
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
  g.setAttribute("data-morph-base", `${opts.kind}|${opts.id}`);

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

  const frame = el("path");
  frame.setAttribute("d", d);
  frame.setAttribute("fill", "none");
  frame.setAttribute("stroke", c);
  frame.setAttribute("stroke-width", "1.75");
  if (opts.dashed) frame.setAttribute("stroke-dasharray", "7 5");
  frame.setAttribute("stroke-linecap", "round");
  frame.setAttribute("stroke-linejoin", "round");
  frame.style.pointerEvents = "none";
  g.appendChild(frame);

  const pill = el("rect");
  pill.setAttribute("x", String(pillX));
  pill.setAttribute("y", String(pillY));
  pill.setAttribute("width", String(Math.min(pillW, w - 8)));
  pill.setAttribute("height", String(pillH));
  pill.setAttribute("rx", "8");
  pill.setAttribute("fill", solidTint(c));
  pill.setAttribute("stroke", c);
  pill.setAttribute("stroke-width", "1.25");
  g.appendChild(pill);

  const label = el("text");
  label.setAttribute("x", String(pillCenterX));
  label.setAttribute("y", String(pillY + pillH / 2 + 0.5));
  label.setAttribute("text-anchor", "middle");
  label.setAttribute("dominant-baseline", "middle");
  label.setAttribute("fill", c);
  label.setAttribute("font-size", String(fontSize));
  label.setAttribute("font-weight", "600");
  label.textContent = opts.label;
  g.appendChild(label);

  return g;
}

/** Domain 标签几何（略小于 Mermaid 默认，底边/顶边对齐以便接生命线） */
export function fitActorTagBox(
  box: { x: number; y: number; width: number; height: number },
  name: string,
  centerX: number,
  role: "header" | "footer",
): { x: number; y: number; width: number; height: number } {
  const tagH = 26;
  const tagW = Math.max(52, Math.min(box.width, name.length * 8.6 + 20));
  if (role === "header") {
    // 底边贴原盒底 → 与 lineY1 相接
    return {
      x: centerX - tagW / 2,
      y: box.y + Math.max(0, box.height - tagH),
      width: tagW,
      height: tagH,
    };
  }
  // footer：顶边贴原盒顶 → 与 lineY2 相接
  return {
    x: centerX - tagW / 2,
    y: box.y,
    width: tagW,
    height: tagH,
  };
}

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
  g.setAttribute("data-morph-base", `${kind}|${opts.actorId}`);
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

  const text = el("text");
  text.setAttribute("x", String(centerX));
  text.setAttribute("y", String(box.y + box.height / 2 + 1));
  text.setAttribute("text-anchor", "middle");
  text.setAttribute("dominant-baseline", "middle");
  text.setAttribute("fill", color);
  text.setAttribute("font-size", String(fontSize));
  text.setAttribute("font-weight", "600");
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
  g.setAttribute("data-morph-base", `${kind}|${opts.actorId}`);

  const cx = centerX;
  const stroke = color || "#e8eaed";
  // 固定尺寸：名字在人物上方，避免人物下方的文字落入第一条 Stage。
  const r = 8;
  const headCy = box.y + r + 2;
  const neckY = headCy + r;
  const hipY = neckY + 16;
  const footY = hipY + 12;

  const head = el("circle");
  head.setAttribute("cx", String(cx));
  head.setAttribute("cy", String(headCy));
  head.setAttribute("r", String(r));
  head.setAttribute("fill", "none");
  head.setAttribute("stroke", stroke);
  head.setAttribute("stroke-width", "1.5");
  g.appendChild(head);

  const torso = el("line");
  torso.setAttribute("x1", String(cx));
  torso.setAttribute("y1", String(neckY));
  torso.setAttribute("x2", String(cx));
  torso.setAttribute("y2", String(hipY));
  torso.setAttribute("stroke", stroke);
  torso.setAttribute("stroke-width", "1.5");
  torso.setAttribute("stroke-linecap", "round");
  g.appendChild(torso);

  const armY = neckY + 5;
  const arms = el("line");
  arms.setAttribute("x1", String(cx - 11));
  arms.setAttribute("y1", String(armY));
  arms.setAttribute("x2", String(cx + 11));
  arms.setAttribute("y2", String(armY));
  arms.setAttribute("stroke", stroke);
  arms.setAttribute("stroke-width", "1.5");
  arms.setAttribute("stroke-linecap", "round");
  g.appendChild(arms);

  const leg = (dx: number) => {
    const ln = el("line");
    ln.setAttribute("x1", String(cx));
    ln.setAttribute("y1", String(hipY));
    ln.setAttribute("x2", String(cx + dx));
    ln.setAttribute("y2", String(footY));
    ln.setAttribute("stroke", stroke);
    ln.setAttribute("stroke-width", "1.5");
    ln.setAttribute("stroke-linecap", "round");
    g.appendChild(ln);
  };
  leg(-9);
  leg(9);

  const text = el("text");
  text.setAttribute("x", String(cx));
  text.setAttribute("y", String(box.y - 4));
  text.setAttribute("text-anchor", "middle");
  text.setAttribute("dominant-baseline", "auto");
  text.setAttribute("fill", stroke);
  text.setAttribute("font-size", String(UI_FONT_SIZE - 1));
  text.setAttribute("font-weight", "600");
  text.textContent = name;
  g.appendChild(text);
  parent.appendChild(g);
}

export function el(name: string): SVGElement {
  return document.createElementNS(NS, name);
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
  const marker = el("marker") as SVGMarkerElement;
  marker.setAttribute("id", id);
  marker.setAttribute("viewBox", "0 0 10 10");
  marker.setAttribute("refX", "9");
  marker.setAttribute("refY", "5");
  marker.setAttribute("markerWidth", "7");
  marker.setAttribute("markerHeight", "7");
  marker.setAttribute("orient", "auto-start-reverse");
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

/** 跨 env 标签单行文案：`Http: «Snapshot»`（Port 正体、载荷斜体由渲染层分 tspan） */
export function formatHopLine(
  split: { payload: string; port: string },
): { portPart: string; payloadPart: string; line: string } {
  const portPart = split.payload ? `${split.port}: ` : split.port;
  const payloadPart = split.payload || "";
  return { portPart, payloadPart, line: portPart + payloadPart };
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
  const line = el("line");
  line.setAttribute("x1", String(x1));
  line.setAttribute("y1", String(y1));
  line.setAttribute("x2", String(x2));
  line.setAttribute("y2", String(y2));
  line.setAttribute("stroke", HOP_STROKE);
  line.setAttribute("stroke-width", "3");
  line.setAttribute("stroke-linecap", "round");
  if (opts?.arrow) {
    line.setAttribute("marker-end", "url(#arrow-hop)");
  }
  line.style.pointerEvents = "none";
  g.appendChild(line);
  return g;
}

/** stub 旁短标签：出站 send / 入站 event */
export function stubCaption(
  parent: SVGElement,
  x: number,
  y: number,
  text: string,
  color: string,
): void {
  const t = el("text");
  t.setAttribute("data-kind", "hop-stub-caption");
  t.setAttribute("x", String(x));
  t.setAttribute("y", String(y));
  t.setAttribute("text-anchor", "middle");
  t.setAttribute("dominant-baseline", "auto");
  t.setAttribute("fill", color);
  t.setAttribute("font-size", String(UI_FONT_SIZE));
  t.textContent = text;
  t.style.pointerEvents = "none";
  parent.appendChild(t);
}
