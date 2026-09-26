import type { FrameNode } from "../types";

export const NS = "http://www.w3.org/2000/svg";
export const LABEL_BG = "#15171a";
export const PORT_W = 18;
export const PORT_H = 12;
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
    onClick?: (e: Event) => void;
  },
) {
  const g = el("g");
  const kind = opts.role === "footer" ? "actor-footer" : "actor-header";
  g.setAttribute("data-element", "1");
  g.setAttribute("data-kind", kind);
  g.setAttribute("data-id", opts.actorId);
  g.setAttribute("data-actor", opts.actorId);
  if (opts.envId) g.setAttribute("data-env", opts.envId);
  g.setAttribute("data-morph-base", `${kind}|${opts.actorId}`);
  if (opts.onClick) {
    g.style.cursor = "pointer";
    g.addEventListener("click", opts.onClick);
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

export function port(x: number, y: number): SVGElement {
  // 边界埠：中心贴 Environment 外边框；白色填充
  const g = el("g");
  g.setAttribute("data-kind", "port");
  const rect = el("rect");
  rect.setAttribute("x", String(x - PORT_W / 2));
  rect.setAttribute("y", String(y - PORT_H / 2));
  rect.setAttribute("width", String(PORT_W));
  rect.setAttribute("height", String(PORT_H));
  rect.setAttribute("rx", "2");
  rect.setAttribute("fill", "#ffffff");
  rect.setAttribute("stroke", "#e4e4e7");
  rect.setAttribute("stroke-width", "1.5");
  g.appendChild(rect);
  return g;
}

/** Domain 生命线 ↔ 埠内侧边缘；带箭头标方向 */
export function stub(x1: number, y1: number, x2: number, y2: number): SVGElement {
  const g = el("g");
  g.setAttribute("data-kind", "hop-stub");
  const dx = x2 - x1;
  if (Math.abs(dx) < 2) return g;
  // 箭头略缩进，尖端停在边缘内侧一点
  const tip = Math.min(4, Math.abs(dx) * 0.25);
  const sx2 = x2 - Math.sign(dx) * tip;
  const line = el("line");
  line.setAttribute("x1", String(x1));
  line.setAttribute("y1", String(y1));
  line.setAttribute("x2", String(sx2));
  line.setAttribute("y2", String(y2));
  line.setAttribute("stroke", "#e8eaed");
  line.setAttribute("stroke-width", "2");
  line.setAttribute("stroke-linecap", "round");
  line.setAttribute("marker-end", "url(#arrow-stub)");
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
