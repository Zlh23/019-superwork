/**
 * 悬停 event 芯片：光点沿**激活条（lit）**游览。
 * Backend executionTree 确定完整顺序与调用嵌套；
 * 这里只按语义 ID 读取最终几何，不另推走法。
 * 亮斑只在光点附近的短线段上（局部 mask），不点亮文字标签。
 */

import type { ExecutionTreeNode } from "@backend/Compiler/flow/types";
import { litPathKeyFromMorph } from "./litPathKey.ts";

const NS = "http://www.w3.org/2000/svg";
const PX_PER_MS = 0.45;
const MIN_MS = 100;
const MAX_MS = 700;
const PULSE_MS = 90;
const SPARK_R = 4.5;
/** 光点附近线段发亮的半窗长（px）；像跟着光点走的 mask */
const SPOT_HALF = 36;

export type TourStep =
  | { kind: "pulse"; el: Element }
  | {
      kind: "move";
      x0: number;
      y0: number;
      x1: number;
      y1: number;
      color: string;
      el?: Element;
    }
  | { kind: "fork"; branches: TourStep[][] };

type MsgHit = {
  el: Element;
  y: number;
  fromId: string;
  toId: string;
  x1: number;
  x2: number;
  self: boolean;
  isReturn: boolean;
  pathId: string;
  color: string;
};

export type LitEdge = {
  el: Element;
  key: string;
  pathId: string;
  seq: number;
  actorId: string;
  x: number;
  y0: number;
  y1: number;
  color: string;
  stayId?: string;
  stayParentId?: string;
  stayChildren?: string[];
  fromAnchor?: string;
  toAnchor?: string;
};

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function actorCenterX(svg: SVGSVGElement, actorId: string): number | null {
  const core = svg.querySelector(
    `[data-kind="lifeline"][data-actor="${CSS.escape(actorId)}"] [data-timeline-core="1"],` +
      `[data-kind="env-timeline"][data-actor="${CSS.escape(actorId)}"] [data-timeline-core="1"]`,
  ) as SVGRectElement | null;
  if (core) {
    const x = parseFloat(core.getAttribute("x") || "");
    const w = parseFloat(core.getAttribute("width") || "");
    if (Number.isFinite(x) && Number.isFinite(w)) return x + w / 2;
  }
  const head = svg.querySelector(
    `[data-kind="actor-header"][data-actor="${CSS.escape(actorId)}"]`,
  );
  if (head) {
    const r = head.querySelector("rect");
    if (r) {
      const x = parseFloat(r.getAttribute("x") || "");
      const w = parseFloat(r.getAttribute("width") || "");
      if (Number.isFinite(x) && Number.isFinite(w)) return x + w / 2;
    }
  }
  return null;
}

function actorColor(svg: SVGSVGElement, actorId: string): string {
  const lit = svg.querySelector(
    `[data-kind="lifeline"][data-actor="${CSS.escape(actorId)}"] [data-kind="timeline-lit"],` +
      `[data-kind="env-timeline"][data-actor="${CSS.escape(actorId)}"] [data-kind="timeline-lit"]`,
  );
  const fill = lit?.getAttribute("fill");
  if (fill) return fill;
  const head = svg.querySelector(
    `[data-kind="actor-header"][data-actor="${CSS.escape(actorId)}"] rect`,
  );
  return head?.getAttribute("stroke") || "#e8eaed";
}

function collectMessages(svg: SVGSVGElement): MsgHit[] {
  const out: MsgHit[] = [];
  for (const el of svg.querySelectorAll<SVGGElement>('[data-kind="message"]')) {
    const morph = el.getAttribute("data-morph-base") || "";
    const pathId =
      el.getAttribute("data-path-id") || litPathKeyFromMorph(morph) || "";
    if (!pathId) continue;
    const fromId = el.getAttribute("data-from") || "";
    const toId = el.getAttribute("data-to") || "";
    const line = el.querySelector("line");
    let x1 = line ? parseFloat(line.getAttribute("x1") || "") : NaN;
    let x2 = line ? parseFloat(line.getAttribute("x2") || "") : NaN;
    let y = line ? parseFloat(line.getAttribute("y1") || "") : NaN;
    const kind = el.getAttribute("data-message-kind") || "";
    const self = fromId === toId || !!el.querySelector("path");
    const isReturn =
      !self &&
      (kind === "return" ||
        (!!line &&
          line.getAttribute("stroke-dasharray") === "4 3" &&
          kind !== "hop"));
    if (self || !Number.isFinite(y)) {
      const ring = el.querySelector("path, circle");
      try {
        const b = ((ring || el) as SVGGraphicsElement).getBBox();
        y = b.y + b.height / 2;
        const cx = actorCenterX(svg, fromId);
        if (cx != null) {
          x1 = cx;
          x2 = cx;
        }
      } catch {
        continue;
      }
    }
    if (![x1, x2, y].every(Number.isFinite)) continue;
    const color =
      line?.getAttribute("stroke") ||
      actorColor(svg, fromId) ||
      "#e8eaed";
    out.push({
      el,
      y,
      fromId,
      toId,
      x1,
      x2,
      self,
      isReturn: kind === "return" || isReturn,
      pathId,
      color,
    });
  }
  return out;
}

/** 从 DOM 读 lit（与 litTimeline / stay 树一致） */
export function collectLitEdges(
  svg: SVGSVGElement,
  pathId?: string,
): LitEdge[] {
  const out: LitEdge[] = [];
  for (const el of svg.querySelectorAll<SVGRectElement>(
    '[data-kind="timeline-lit"]',
  )) {
    const pid = el.getAttribute("data-path-id") || "";
    if (pathId != null && pid !== pathId) continue;
    if (!pid) continue;
    const host = el.closest("[data-actor]") as Element | null;
    const actorId = host?.getAttribute("data-actor") || "";
    if (!actorId) continue;
    const y = parseFloat(el.getAttribute("y") || "");
    const h = parseFloat(el.getAttribute("height") || "");
    const x = parseFloat(el.getAttribute("x") || "");
    const w = parseFloat(el.getAttribute("width") || "");
    const seq = parseInt(el.getAttribute("data-path-seq") || "0", 10) || 0;
    if (![y, h].every(Number.isFinite) || h < 2) continue;
    const stayId = el.getAttribute("data-stay-id") || "";
    const stayParent = el.getAttribute("data-stay-parent") || "";
    const stayChildren = (el.getAttribute("data-stay-children") || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    out.push({
      el,
      key: stayId || `${pid}|${actorId}|${seq}|${y}`,
      pathId: pid,
      seq,
      actorId,
      x: Number.isFinite(x) && Number.isFinite(w) ? x + w / 2 : 0,
      y0: y,
      y1: y + h,
      color: el.getAttribute("fill") || actorColor(svg, actorId),
      stayId: stayId || undefined,
      fromAnchor: el.getAttribute("data-from-anchor") || undefined,
      toAnchor: el.getAttribute("data-to-anchor") || undefined,
      stayParentId: stayParent || undefined,
      stayChildren: stayChildren.length ? stayChildren : undefined,
    });
  }
  return out;
}

/** 芯片 → 种子路径（本 event）；pathId 已是顶层入口 event */
export function pathIdsForEventChip(
  chip: Element,
  allPathIds: string[],
): string[] {
  const stage = chip.getAttribute("data-stage") || "";
  const label = chip.getAttribute("data-event-label") || "";
  const domain = chip.getAttribute("data-anchor-domain") || "";
  const seed = chip.getAttribute("data-id") || "";
  return allPathIds.filter((pid) => {
    const [st, ek = ""] = pid.split("\x1f");
    if (stage && st !== stage) return false;
    if (seed && (ek === seed || ek.endsWith(seed) || seed.endsWith(ek))) {
      return true;
    }
    if (domain && label && ek.includes(`${domain}.${label}`)) return true;
    if (label && (ek.endsWith(`.${label}`) || ek.includes(`.${label}`))) {
      return true;
    }
    return false;
  });
}

/** 从 hop 标签抽出 Type：{{Connect}} / «Connect» */
/** Backend supplies every child and its order; DOM only supplies geometry. */
export function compiledExecutionTree(svg: SVGSVGElement): ExecutionTreeNode | null {
  const raw = svg.getAttribute("data-execution-tree");
  if (!raw) return null;
  try { return JSON.parse(raw) as ExecutionTreeNode; } catch { return null; }
}

export function buildTourSteps(svg: SVGSVGElement, pathId: string): TourStep[] {
  const tree = compiledExecutionTree(svg);
  if (!tree || tree.kind !== "sequence") return [];
  const edges = new Map(collectLitEdges(svg).map((e) => [e.stayId, e]));
  const messages = new Map(collectMessages(svg).map((m) => [m.el.getAttribute("data-id"), m]));
  const elements = new Map(Array.from(svg.querySelectorAll('[data-id]')).map((el) => [el.getAttribute("data-id"), el]));
  let steps: TourStep[] = [];
  const visit = (node: ExecutionTreeNode) => {
    if (node.kind === "sequence") {
      for (const child of node.children) visit(child);
    } else if (node.kind === "choice" || node.kind === "parallel") {
      const parentSteps = steps;
      const children = node.kind === "choice" && node.selectedChildId
        ? node.children.filter((child) => child.id === node.selectedChildId) : node.children;
      const branches = children.map((child) => {
        steps = [];
        visit(child);
        return steps;
      });
      steps = parentSteps;
      steps.push({kind:"fork",branches});
    } else if (node.kind === "stay") {
      const edge = edges.get(node.id);
      if (edge) steps.push({kind:"move",x0:edge.x,y0:edge.y0,x1:edge.x,y1:edge.y1,color:edge.color,el:edge.el});
    } else if (node.kind === "message") {
      const msg = messages.get(node.id);
      if (!msg) return;
      if (msg.self) { steps.push({kind:"pulse",el:msg.el}); return; }
      const lines = Array.from(msg.el.querySelectorAll("line"));
      const tip = lines.find((l) => l.hasAttribute("marker-end")) || lines[0];
      if (!tip) return;
      const x0 = actorCenterX(svg,msg.fromId) ?? msg.x1;
      const x1 = Number(tip.getAttribute("x2"));
      steps.push({kind:"move",x0,y0:msg.y,x1,y1:msg.y,color:msg.color,el:msg.el});
    } else {
      const el = elements.get(node.id);
      if (el) steps.push({kind:"pulse",el});
    }
  };
  for (const child of tree.children) {
    if (child.kind === "sequence" && child.pathId === pathId) visit(child);
  }
  return steps;
}

function ensureSparkLayer(svg: SVGSVGElement): SVGGElement {
  let layer = svg.querySelector<SVGGElement>("g.flow-spark-layer");
  if (!layer) {
    layer = document.createElementNS(NS, "g");
    layer.setAttribute("class", "flow-spark-layer");
    layer.setAttribute("pointer-events", "none");
    svg.appendChild(layer);
  }
  return layer;
}

function clearSparks(svg: SVGSVGElement): void {
  svg.querySelector("g.flow-spark-layer")?.replaceChildren();
  for (const el of svg.querySelectorAll(".flow-mark-pulse")) {
    el.classList.remove("flow-mark-pulse");
  }
}

function durationFor(dist: number): number {
  return Math.min(MAX_MS, Math.max(MIN_MS, Math.abs(dist) / PX_PER_MS));
}

function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    const t = window.setTimeout(resolve, ms);
    signal.addEventListener(
      "abort",
      () => {
        window.clearTimeout(t);
        resolve();
      },
      { once: true },
    );
  });
}

async function pulseMark(el: Element, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return;
  el.classList.remove("flow-mark-pulse");
  void (el as HTMLElement).getBoundingClientRect?.();
  el.classList.add("flow-mark-pulse");
  await wait(PULSE_MS, signal);
  el.classList.remove("flow-mark-pulse");
}

type TourDrive = {
  onReveal?: (el: Element) => void;
  onSparkY?: (y: number) => void;
};

type AwaitTrack = {
  g: HTMLElement;
  rect: SVGRectElement;
  y0: number;
  fullH: number;
};

/** await 条跟光点 Y：从起点被「拉」到光点当前位置，不整段弹出。 */
function collectAwaitTracks(svg: SVGSVGElement): AwaitTrack[] {
  const out: AwaitTrack[] = [];
  for (const g of svg.querySelectorAll<HTMLElement>('[data-kind="await-bar"]')) {
    const rect = g.querySelector("rect");
    if (!rect) continue;
    const y0 = parseFloat(rect.getAttribute("y") || "");
    const fullH = parseFloat(rect.getAttribute("height") || "");
    if (![y0, fullH].every(Number.isFinite) || fullH < 1) continue;
    out.push({ g, rect, y0, fullH });
  }
  return out;
}

function applyAwaitToY(tracks: AwaitTrack[], sparkY: number): void {
  for (const t of tracks) {
    const h = Math.max(0, Math.min(t.fullH, sparkY - t.y0));
    t.rect.setAttribute("height", String(h < 0.5 ? 0 : h));
    t.g.style.opacity = h > 0.5 ? "1" : "0";
    t.g.style.visibility = "";
  }
}

function finishAwaitTracks(tracks: AwaitTrack[]): void {
  for (const t of tracks) {
    t.rect.setAttribute("height", String(t.fullH));
    t.g.style.opacity = "1";
    t.g.style.visibility = "";
  }
}

function elementCenterY(el: Element): number | null {
  const box = (el as SVGGraphicsElement).getBBox?.();
  if (box && Number.isFinite(box.y) && Number.isFinite(box.height)) {
    return box.y + box.height / 2;
  }
  const y = parseFloat(el.getAttribute("y") || "");
  return Number.isFinite(y) ? y : null;
}

function animateMove(
  layer: SVGGElement,
  step: Extract<TourStep, { kind: "move" }>,
  signal: AbortSignal,
  speed = 1,
  onSparkY?: (y: number) => void,
): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }

    const dx = step.x1 - step.x0;
    const dy = step.y1 - step.y0;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;

    const spot = document.createElementNS(NS, "line");
    spot.setAttribute("class", "flow-spark-spot");
    spot.setAttribute("stroke", step.color);
    spot.setAttribute("stroke-width", "3.5");
    spot.setAttribute("stroke-linecap", "round");
    spot.setAttribute("opacity", "0.85");
    spot.style.filter = `drop-shadow(0 0 3px ${step.color})`;
    layer.appendChild(spot);

    const g = document.createElementNS(NS, "g");
    g.setAttribute("class", "flow-spark");
    const glow = document.createElementNS(NS, "circle");
    glow.setAttribute("class", "flow-spark-glow");
    glow.setAttribute("r", String(SPARK_R * 1.6));
    glow.setAttribute("cx", "0");
    glow.setAttribute("cy", "0");
    glow.setAttribute("fill", step.color);
    glow.setAttribute("opacity", "0.28");
    const core = document.createElementNS(NS, "circle");
    core.setAttribute("r", String(SPARK_R));
    core.setAttribute("cx", "0");
    core.setAttribute("cy", "0");
    core.setAttribute("fill", "#f4f4f5");
    core.setAttribute("stroke", step.color);
    core.setAttribute("stroke-width", "1.2");
    g.appendChild(glow);
    g.appendChild(core);
    layer.appendChild(g);

    const ms = Math.max(70, durationFor(len) * speed);
    const t0 = performance.now();

    const place = (u: number) => {
      const along = u * len;
      const x = step.x0 + dx * u;
      const y = step.y0 + dy * u;
      const a = Math.max(0, along - SPOT_HALF);
      const b = Math.min(len, along + SPOT_HALF);
      spot.setAttribute("x1", String(step.x0 + ux * a));
      spot.setAttribute("y1", String(step.y0 + uy * a));
      spot.setAttribute("x2", String(step.x0 + ux * b));
      spot.setAttribute("y2", String(step.y0 + uy * b));
      g.setAttribute("transform", `translate(${x} ${y})`);
      g.setAttribute("opacity", u < 0.04 || u > 0.96 ? "0.4" : "1");
      spot.setAttribute("opacity", u < 0.04 || u > 0.96 ? "0.35" : "0.85");
      if (step.el?.getAttribute("data-kind") === "timeline-lit") {
        const lit = step.el as HTMLElement;
        lit.style.opacity = "1";
        lit.style.visibility = "";
        lit.style.clipPath = `inset(0 0 ${Math.max(0, (1 - u) * 100)}% 0)`;
      }
      onSparkY?.(y);
    };
    place(0);

    let raf = 0;
    const finish = () => {
      if (raf) cancelAnimationFrame(raf);
      spot.remove();
      g.remove();
      resolve();
    };
    signal.addEventListener("abort", finish, { once: true });

    const tick = (now: number) => {
      if (signal.aborted) return;
      const u = Math.min(1, (now - t0) / ms);
      place(u);
      if (u < 1) raf = requestAnimationFrame(tick);
      else finish();
    };
    raf = requestAnimationFrame(tick);
  });
}

async function playSteps(
  layer: SVGGElement,
  steps: TourStep[],
  signal: AbortSignal,
  speed = 1,
  drive?: TourDrive,
): Promise<void> {
  for (const step of steps) {
    if (signal.aborted) return;
    if (step.kind === "pulse") {
      drive?.onReveal?.(step.el);
      const py = elementCenterY(step.el);
      if (py != null) drive?.onSparkY?.(py);
      await pulseMark(step.el, signal);
    }
    else if (step.kind === "fork") {
      await Promise.all(
        step.branches.map((br) => playSteps(layer, br, signal, speed, drive)),
      );
    } else {
      if (step.el) drive?.onReveal?.(step.el);
      await animateMove(layer, step, signal, speed, drive?.onSparkY);
    }
  }
}

export type StageIoTourHooks = {
  /** 粒子树前缀：先播右侧 input 孔与入边，再进入主图 lit/消息 */
  playIntro?: (signal: AbortSignal) => Promise<void>;
  /** 主图光点 Y 推进时同步揭示对应高度的 output */
  playOutro?: (signal: AbortSignal) => Promise<void>;
  /** 结束时保证 IO 全部可见 */
  finish?: () => void;
};

/**
 * 阶段展开时播放一次因果路径。顺序复用 hover tour，并把 Stage IO 编入同一棵动画树：
 * input intro → 主图粒子脊 → 随 Y 揭示 output（不是粒子结束后另开一轮）。
 */
export async function playStageRevealTour(
  svg: SVGSVGElement,
  signal: AbortSignal,
  onReveal?: (el: Element) => void,
  onSparkYExtra?: (y: number) => void,
  stageIo?: StageIoTourHooks | null,
): Promise<void> {
  if (prefersReducedMotion() || signal.aborted) {
    stageIo?.finish?.();
    return;
  }
  const tree = compiledExecutionTree(svg);
  const allPathIds = tree?.kind === "sequence"
    ? tree.children.flatMap((child) => child.kind === "sequence" && child.pathId ? [child.pathId] : [])
    : [];

  const awaits = collectAwaitTracks(svg);
  let maxSparkY = -Infinity;
  const onSparkY = (y: number) => {
    if (y > maxSparkY) {
      maxSparkY = y;
      applyAwaitToY(awaits, maxSparkY);
    }
    onSparkYExtra?.(y);

  };
  applyAwaitToY(awaits, maxSparkY);

  const layer = ensureSparkLayer(svg);
  clearSparks(svg);
  try {
    // 动画树根：从 Stage input 开始
    if (stageIo?.playIntro) {
      await stageIo.playIntro(signal);
    }
    for (const pathId of allPathIds) {
      if (signal.aborted) break;
      const steps = buildTourSteps(svg, pathId);
      if (steps.length) await playSteps(layer, steps, signal, 0.38, { onReveal, onSparkY });
    }
    if (!signal.aborted) await stageIo?.playOutro?.(signal);
  } finally {
    finishAwaitTracks(awaits);
    clearSparks(svg);
    stageIo?.finish?.();
  }
}

export async function playEventTour(
  svg: SVGSVGElement,
  pathIds: string[],
  signal: AbortSignal,
): Promise<void> {
  if (prefersReducedMotion() || !pathIds.length) return;
  const layer = ensureSparkLayer(svg);
  // 悬停期间只编一次步骤；每圈重放同一份，避免第二圈重算时像「从下一节点起」
  const tours = pathIds
    .map((pathId) => buildTourSteps(svg, pathId))
    .filter((steps) => steps.length > 0);
  if (!tours.length) return;

  while (!signal.aborted) {
    clearSparks(svg);
    for (const steps of tours) {
      if (signal.aborted) break;
      await playSteps(layer, steps, signal);
    }
    if (signal.aborted) break;
    await wait(300, signal);
  }
  clearSparks(svg);
}

/** 绑定 event 芯片悬停 → 光点沿 lit 游览 */
export function bindPathSparkHover(svg: SVGSVGElement): () => void {
  let ctrl: AbortController | null = null;
  let activeKey = "";

  const stop = () => {
    ctrl?.abort();
    ctrl = null;
    activeKey = "";
    clearSparks(svg);
  };

  const onEnter = (ev: Event) => {
    const t = ev.target as Element | null;
    const chip = t?.closest?.('[data-kind="event-chip"]') as Element | null;
    if (!chip) return;
    const key =
      chip.getAttribute("data-id") ||
      chip.getAttribute("data-event-label") ||
      "";
    if (!key || key === activeKey) return;

    const tree = compiledExecutionTree(svg);
    const allPathIds = tree?.kind === "sequence"
      ? tree.children.flatMap((child) => child.kind === "sequence" && child.pathId ? [child.pathId] : [])
      : [];
    const seeds = pathIdsForEventChip(chip, allPathIds);
    const pathIds = seeds;
    if (!pathIds.length) return;

    stop();
    activeKey = key;
    ctrl = new AbortController();
    void playEventTour(svg, pathIds, ctrl.signal);
  };

  const onLeave = (ev: Event) => {
    const t = ev.target as Element | null;
    const chip = t?.closest?.('[data-kind="event-chip"]');
    if (!chip) return;
    const related = (ev as PointerEvent).relatedTarget as Element | null;
    if (related && chip.contains(related)) return;
    stop();
  };

  svg.addEventListener("pointerover", onEnter);
  svg.addEventListener("pointerout", onLeave);

  return () => {
    stop();
    svg.removeEventListener("pointerover", onEnter);
    svg.removeEventListener("pointerout", onLeave);
  };
}
