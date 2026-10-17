import { sceneIndex } from "./scene/render/sceneIndex";
import { drawSpark } from "./scene/render/primitives";
import { waitForAnimation as wait, animateFrames } from "./animationWait";
import type { ExecutionTreeNode } from "./geometry/flowTypes";

const NS = "http://www.w3.org/2000/svg";
const PX_PER_MS = 0.45;
const MIN_MS = 100;
const MAX_MS = 700;
const PULSE_MS = 90;
const SPOT_HALF = 36;

export type TourStep =
  | { kind: "pulse"; el: Element }
  | { kind: "move"; x0: number; y0: number; x1: number; y1: number; color: string; el?: Element }
  | { kind: "fork"; branches: TourStep[][] };

export type FlowTourHooks = {
  playIntro?: (signal: AbortSignal) => Promise<void>;
  playOutro?: (signal: AbortSignal) => Promise<void>;
  finish?: () => void;
};

type MsgHit = {
  el: Element;
  y: number;
  fromId: string;
  toId: string;
  x1: number;
  x2: number;
  self: boolean;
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
  return head?.getAttribute("stroke") || "#334155";
}

function collectMessages(svg: SVGSVGElement): MsgHit[] {
  const out: MsgHit[] = [];
  for (const el of sceneIndex(svg).byKind.get('message') || []) {
    const pathId = el.getAttribute("data-path-id") || "";
    if (!pathId) continue;
    const fromId = el.getAttribute("data-from") || "";
    const toId = el.getAttribute("data-to") || "";
    const line = el.querySelector("line");
    let x1 = line ? parseFloat(line.getAttribute("x1") || "") : NaN;
    let x2 = line ? parseFloat(line.getAttribute("x2") || "") : NaN;
    let y = line ? parseFloat(line.getAttribute("y1") || "") : NaN;
    const self = el.getAttribute("data-self-loop") === "true";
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
      "#334155";
    out.push({ el, y, fromId, toId, x1, x2, self, pathId, color });
  }
  return out;
}

export function collectLitEdges(svg: SVGSVGElement, pathId?: string): LitEdge[] {
  const out: LitEdge[] = [];
  for (const el of sceneIndex(svg).byKind.get('timeline-lit') || []) {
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

export function compiledExecutionTree(svg: SVGSVGElement): ExecutionTreeNode | null {
  return sceneIndex(svg).tree;
}

const tours = new WeakMap<SVGSVGElement, Map<string, TourStep[]>>();
const geometry = new WeakMap<SVGSVGElement, { edges: Map<string | undefined, LitEdge>; messages: Map<string | null, MsgHit> }>();

export function buildTourSteps(svg: SVGSVGElement, pathId: string): TourStep[] {
  let paths = tours.get(svg);
  if (!paths) { paths = new Map(); tours.set(svg, paths); }
  const cached = paths.get(pathId);
  if (cached) return cached;
  const tree = compiledExecutionTree(svg);
  if (!tree || tree.kind !== "sequence") return [];
  let hits = geometry.get(svg);
  if (!hits) {
    hits = {
      edges: new Map(collectLitEdges(svg).map(e => [e.stayId, e])),
      messages: new Map(collectMessages(svg).map(m => [m.el.getAttribute("data-id"), m])),
    };
    geometry.set(svg, hits);
  }
  const { edges, messages } = hits;
  const elements = sceneIndex(svg).elements;
  let steps: TourStep[] = [];
  const visit = (node: ExecutionTreeNode) => {
    if (node.kind === "sequence") {
      for (const child of node.children) visit(child);
    } else if (node.kind === "choice" || node.kind === "parallel") {
      const parentSteps = steps;
      const children = node.kind === "choice" && node.selectedChildId
        ? node.children.filter((child) => child.id === node.selectedChildId)
        : node.children;
      const branches = children.map((child) => {
        steps = [];
        visit(child);
        return steps;
      });
      steps = parentSteps;
      steps.push({ kind: "fork", branches });
    } else if (node.kind === "stay") {
      const edge = edges.get(node.id);
      if (edge) steps.push({ kind: "move", x0: edge.x, y0: edge.y0, x1: edge.x, y1: edge.y1, color: edge.color, el: edge.el });
    } else if (node.kind === "message") {
      const msg = messages.get(node.id);
      if (!msg) return;
      if (msg.self) { steps.push({ kind: "pulse", el: msg.el }); return; }
      const lines = Array.from(msg.el.querySelectorAll("line"));
      const tip = lines.find((l) => l.hasAttribute("marker-end")) || lines[0];
      if (!tip) return;
      const x0 = actorCenterX(svg, msg.fromId) ?? msg.x1;
      const x1 = Number(tip.getAttribute("x2"));
      steps.push({ kind: "move", x0, y0: msg.y, x1, y1: msg.y, color: msg.color, el: msg.el });
    } else {
      const el = elements.get(node.id);
      if (el) steps.push({ kind: "pulse", el });
    }
  };
  const path = sceneIndex(svg).executionPaths.get(pathId);
  if (path) visit(path);
  paths.set(pathId, steps);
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

const awaitTracks = new WeakMap<SVGSVGElement, AwaitTrack[]>();
function collectAwaitTracks(svg: SVGSVGElement): AwaitTrack[] {
  const cached = awaitTracks.get(svg);
  if (cached) return cached;
  const out: AwaitTrack[] = [];
  for (const g of sceneIndex(svg).byKind.get('await-bar') || []) {
    const rect = g.querySelector("rect");
    if (!rect) continue;
    const y0 = parseFloat(rect.getAttribute("y") || "");
    const fullH = parseFloat(rect.getAttribute("height") || "");
    if (![y0, fullH].every(Number.isFinite) || fullH < 1) continue;
    out.push({ g: g as HTMLElement, rect, y0, fullH });
  }
  awaitTracks.set(svg, out);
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

async function animateMove(
  layer: SVGGElement,
  step: Extract<TourStep, { kind: "move" }>,
  signal: AbortSignal,
  speed = 1,
  onSparkY?: (y: number) => void,
): Promise<void> {
  if (signal.aborted) return;

  const dx = step.x1 - step.x0;
  const dy = step.y1 - step.y0;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;

  const { spot, particle: g, remove } = drawSpark(layer, step.color, "flow-spark-glow");

  const ms = Math.max(70, durationFor(len) * speed);

  try {
    await animateFrames(ms, signal, (u) => {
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
    });
  } finally { remove(); }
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

export async function playFlowRevealTour(
  svg: SVGSVGElement,
  signal: AbortSignal,
  onReveal?: (el: Element) => void,
  onSparkYExtra?: (y: number) => void,
  hooks?: FlowTourHooks | null,
  pathIds?: string[],
): Promise<void> {
  if (prefersReducedMotion() || signal.aborted) {
    hooks?.finish?.();
    return;
  }
  const allPathIds = sceneIndex(svg).paths;
  const targets = pathIds && pathIds.length > 0 ? pathIds : allPathIds;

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
    if (hooks?.playIntro) {
      await hooks.playIntro(signal);
    }
    for (const pathId of targets) {
      if (signal.aborted) break;
      const steps = buildTourSteps(svg, pathId);
      if (steps.length) await playSteps(layer, steps, signal, 0.38, { onReveal, onSparkY });
    }
    if (!signal.aborted) await hooks?.playOutro?.(signal);
  } finally {
    finishAwaitTracks(awaits);
    clearSparks(svg);
    hooks?.finish?.();
  }
}

/**
 * 悬停消息箭头：光点沿该消息的路径游览。
 * 使用 data-kind="message" 和 data-path-id 作为触发器。
 * 监听器直接绑定到每个 message 元素，避免 hit testing 问题。
 */
export function bindPathSparkHover(svg: SVGSVGElement): () => void {
  let ctrl: AbortController | null = null;
  let activePathId = "";
  const listeners: Array<{ el: Element; enter: EventListener; leave: EventListener }> = [];

  const stop = () => {
    ctrl?.abort();
    ctrl = null;
    activePathId = "";
    clearSparks(svg);
  };

  const playForPath = (pathId: string) => {
    if (!pathId || pathId === activePathId) return;
    stop();
    activePathId = pathId;
    ctrl = new AbortController();
    void playFlowRevealTour(svg, ctrl.signal, undefined, undefined, null, [pathId]);
  };

  const bindMessage = (msg: Element) => {
    const pathId = msg.getAttribute("data-path-id") || "";
    if (!pathId) return;

    const enter: EventListener = () => {
      playForPath(pathId);
    };

    const leave: EventListener = () => {
      stop();
    };

    msg.addEventListener("pointerenter", enter, { passive: true });
    msg.addEventListener("pointerleave", leave, { passive: true });

    listeners.push({ el: msg, enter, leave });
  };

  // 绑定到每个 message 元素
  for (const msg of svg.querySelectorAll('[data-kind="message"]')) {
    bindMessage(msg);
  }

  return () => {
    stop();
    for (const { el, enter, leave } of listeners) {
      el.removeEventListener("pointerenter", enter);
      el.removeEventListener("pointerleave", leave);
    }
  };
}