import { updateOverlay } from "./overlayNodes";
import { captureSceneMapper, type SceneMapper } from "./viewport";
import { animateFrames, settleAnimation } from "../../animationWait";
import type { FlowScene } from "../types";
import type { StageRail } from "@/Diagram/geometry/layout/stageRailGeometry";
import { SEMANTIC } from "@/shared/palette";
import { SCENE_BG, UI_FONT_SIZE, arrowMarker, drawSpark, el } from "./primitives";
import { routeOverlayCurvePlan, pathToSegmentObstacles, type OverlayRect } from "../../overlayRouter";

/** 主图与侧栏间距（收紧基线 ×1.5） */
const CHANNEL = 3;
const CHANNEL_GAP = 9;
/** 侧栏底（主图之下，避免挡住左上角 frame kind 标签） */
const CHROME_CLASS = "flow-stage-rail-chrome";
/** 曲线 + 光点（主图之上） */
const OVERLAY_CLASS = "flow-stage-rail-overlay";
const SOCK_R = 7;
/** 段更长、空隙更大；线宽不变 */
const IO_DASH = "16 14";
const ARROW_IN = "stage-io-arrow-in";
const ARROW_OUT = "stage-io-arrow-out";
const SPOT_HALF = 28;

function setHidden(node: Element, hidden: boolean) {
  const eln = node as SVGElement;
  eln.style.opacity = hidden ? "0" : "1";
  eln.style.visibility = hidden ? "hidden" : "visible";
}

function prefersReduced(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function easeOutCubic(u: number): number {
  return 1 - (1 - u) ** 3;
}

/** 侧栏/标签淡入滑入（与边同一拍时可共用 progress）。 */
async function appearNode(node: Element, signal: AbortSignal, ms = 220, fromX = 0): Promise<void> {
  const target = node as SVGElement;
  setHidden(target, false);
  if (signal.aborted || prefersReduced()) { target.style.transform = ""; return; }
  target.style.transformBox = "fill-box";
  target.style.transformOrigin = "center center";
  try {
    await settleAnimation(target.animate([
      { opacity: 0, transform: `translate(${fromX}px, 0) scale(0.94)` },
      { opacity: 1, transform: "translate(0px, 0) scale(1)" },
    ], {duration: ms, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "forwards"}), signal);
  } finally {
    setHidden(target, false);
    target.style.transform = "";
  }
}

/**
 * 一条 IO 边：描边生长 + 光点 + 附属标签，同一 progress 推进（不是两套并行）。
 */
async function playIoEdge(
  overlay: SVGSVGElement,
  path: SVGPathElement,
  color: string,
  signal: AbortSignal,
  opts?: { ms?: number; label?: Element | null; extras?: Element[] },
): Promise<void> {
  if (signal.aborted) return;
  const ms = Math.max(140, opts?.ms ?? 300);
  const extras = [...(opts?.extras || [])];
  if (opts?.label) extras.push(opts.label);
  for (const n of extras) setHidden(n, false);

  const len = path.getTotalLength?.() || 0;
  if (!len || prefersReduced()) {
    setHidden(path, false);
    path.style.strokeDasharray = IO_DASH;
    path.style.strokeDashoffset = "";
    for (const n of extras) {
      (n as SVGElement).style.opacity = "1";
      (n as SVGElement).style.visibility = "visible";
    }
    return;
  }

  setHidden(path, false);
  path.style.strokeDasharray = String(len);
  path.style.strokeDashoffset = String(len);

  const { spot, particle: g, remove } = drawSpark(overlay, color);

  for (const n of extras) {
    const e = n as SVGElement;
    e.style.opacity = "0";
    e.style.visibility = "visible";
  }

  const place = (rawU: number) => {
    const u = easeOutCubic(Math.min(1, Math.max(0, rawU)));
    const along = u * len;
    path.style.strokeDashoffset = String(len - along);
    const pt = path.getPointAtLength(along);
    const a = Math.max(0, along - SPOT_HALF);
    const b = Math.min(len, along + SPOT_HALF);
    const pa = path.getPointAtLength(a);
    const pb = path.getPointAtLength(b);
    spot.setAttribute("x1", String(pa.x));
    spot.setAttribute("y1", String(pa.y));
    spot.setAttribute("x2", String(pb.x));
    spot.setAttribute("y2", String(pb.y));
    spot.setAttribute("opacity", u < 0.04 || u > 0.96 ? "0.35" : "0.85");
    g.setAttribute("transform", `translate(${pt.x} ${pt.y})`);
    g.setAttribute("opacity", u < 0.04 || u > 0.96 ? "0.4" : "1");
    for (const n of extras) {
      (n as SVGElement).style.opacity = String(Math.min(1, u * 1.2));
    }
  };
  try { await animateFrames(ms, signal, place); }
  finally {
    remove();
    path.style.strokeDasharray = IO_DASH;
    path.style.strokeDashoffset = "";
    path.style.opacity = "1";
    path.style.visibility = "visible";
    for (const n of extras) {
      const e = n as SVGElement;
      e.style.opacity = "1";
      e.style.visibility = "visible";
    }
  }
}

/** 右侧 IO 栏：点左字右；in/out 可同栏，颜色按 sock.kind。 */
function paintEdgePanel(
  overlay: SVGElement,
  opts: {
    x: number;
    y: number;
    w: number;
    h: number;
    title: string;
    side: "in" | "out" | "io";
    socks: Array<{ id: string; label: string; x: number; y: number; kind: "in" | "out" }>;
    chips: Array<{ id: string; x: number; y: number; w: number; h: number; kind: "in" | "out" }>;
    mapY: (sceneY: number) => number;
  },
): { panel: SVGElement; nodes: SVGElement[] } {
  const nodes: SVGElement[] = [];
  const panel = el("g", {
    "data-kind": "stage-io-panel", "data-side": opts.side, "class": "flow-stage-io-panel",
  });

  const bg = el("rect", {
    "x": opts.x, "y": opts.y, "width": opts.w, "height": opts.h, "rx": "0", "fill": SCENE_BG,
    "stroke": "none",
  });
  const edge = el("line", {
    "x1": opts.x, "x2": opts.x, "y1": opts.y, "y2": opts.y + opts.h, "stroke": SEMANTIC.stageOut,
    "stroke-opacity": "0.55", "stroke-width": "1.5",
  });
  panel.appendChild(bg);
  panel.appendChild(edge);

  const title = el("text", {
    "x": opts.x + opts.w / 2, "y": opts.y + 14, "text-anchor": "middle", "fill": "#a1a1aa",
    "font-size": UI_FONT_SIZE - 1,
  });
  title.textContent =
    opts.side === "io"
      ? `${opts.title} · io`
      : opts.side === "in"
        ? `${opts.title} · in`
        : `${opts.title} · out`;
  panel.appendChild(title);

  for (const chip of opts.chips) {
    const y = opts.mapY(chip.y + chip.h / 2) - chip.h / 2;
    const r = el("rect", {
      "data-kind": "stage-io-chip", "data-side": chip.kind, "data-id": chip.id,
      "data-scene-y": chip.y + chip.h / 2, "x": opts.x + chip.x, "y": y, "width": chip.w, "height": chip.h,
      "rx": "6", "ry": "6", "fill": SCENE_BG,
      "stroke": chip.kind === "out" ? SEMANTIC.stageOut : SEMANTIC.stageIn, "stroke-width": "1",
    });
    panel.appendChild(r);
    nodes.push(r);
  }

  for (const sock of opts.socks) {
    const cy = opts.mapY(sock.y);
    const cx = opts.x + sock.x;
    const group = el("g", {
      "data-kind": "stage-io-sock", "data-side": sock.kind, "data-id": sock.id, "data-scene-y": sock.y,
    });

    const t = el("text", {
      "x": cx + SOCK_R + 6, "text-anchor": "start", "y": cy + 4, "fill": "#e8eaed",
      "font-size": UI_FONT_SIZE,
    });
    t.textContent = sock.label;
    group.appendChild(t);

    const c = el("circle", {
      "cx": cx, "cy": cy, "r": SOCK_R, "fill": SCENE_BG,
      "stroke": sock.kind === "out" ? SEMANTIC.stageOut : SEMANTIC.stageIn, "stroke-width": "1.5",
    });
    group.appendChild(c);
    panel.appendChild(group);
    nodes.push(group);
  }

  overlay.appendChild(panel);
  return { panel, nodes };
}

export type StageIoRevealHandle = {
  playIntro: (signal: AbortSignal) => Promise<void>;
  playOutro: (signal: AbortSignal) => Promise<void>;
  finish: () => void;
};

type CurveEntry = {
  path: SVGPathElement;
  label?: SVGElement;
  extras: SVGElement[];
  side: "in" | "out";
};

type IoMeta = {
  panel: SVGElement;
  nodes: SVGElement[];
  curves: CurveEntry[];
  overlay: SVGSVGElement;
};
type IoOverlay = SVGSVGElement & {__ioMeta?: IoMeta};

function hostLayer(
  className: string,
  hostW: number,
  hostH: number,
  zIndex: string,
): SVGSVGElement {
  const svg = el("svg") as SVGSVGElement;
  svg.setAttribute("class", className);
  svg.style.position = "absolute";
  svg.style.left = "0";
  svg.style.top = "0";
  svg.style.width = "100%";
  svg.style.height = "100%";
  svg.style.pointerEvents = "none";
  svg.style.zIndex = zIndex;
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("viewBox", `0 0 ${hostW} ${hostH}`);
  svg.setAttribute("width", String(hostW));
  svg.setAttribute("height", String(hostH));
  return svg;
}

/**
 * Stage IO：输入与输出均贴宿主最右。
 * 伪代码在左栏（Layout 阅读界面）；主图经 rightPad（右侧 Stage IO）居中。
 * 侧栏底在主图之下、曲线/光点在主图之上。
 */
export function mountStageRailOverlay(
  host: HTMLElement,
  sceneSvg: SVGSVGElement,
  scene: FlowScene,
  opts?: { map?: SceneMapper; obstacles?: Array<{ x: number; y: number; width: number; height: number }> },
): void {
  const rail = scene.stageRail;
  if (!rail || !rail.overlay) {
    host.querySelectorAll(`.${CHROME_CLASS}, .${OVERLAY_CLASS}`).forEach(node => node.remove());
    return;
  }
  const explicitObstacles = opts?.obstacles || [];

  sceneSvg.style.position = "relative";
  sceneSvg.style.zIndex = "2";

  const hostW = Math.max(host.clientWidth, 1);
  const hostH = Math.max(host.clientHeight, 1);
  const chrome = hostLayer(CHROME_CLASS, hostW, hostH, "1");
  const overlay = hostLayer(OVERLAY_CLASS, hostW, hostH, "3");

  const defs = el("defs");
  defs.appendChild(arrowMarker(ARROW_IN, SEMANTIC.stageIn));
  defs.appendChild(arrowMarker(ARROW_OUT, SEMANTIC.stageOut));
  overlay.appendChild(defs);

  const mapScene = opts?.map ?? captureSceneMapper(sceneSvg, host);
  const mapY = (sceneY: number) => mapScene(0, sceneY).y;
  const finitePoint = (point: { x: number; y: number }) =>
    Number.isFinite(point.x) && Number.isFinite(point.y);
  const finiteCurve = (curve: NonNullable<typeof rail.curves>[number]) =>
    Boolean(
      curve.sceneEnd &&
        [curve.x1, curve.y1, curve.sceneEnd.x, curve.sceneEnd.y].every(Number.isFinite),
    );
  const retainedObstacles: OverlayRect[] = (scene.overlayObstacles || []).map(({ box }) => {
    const topLeft = mapScene(box.x, box.y);
    const bottomRight = mapScene(box.x + box.width, box.y + box.height);
    return {
      x: topLeft.x,
      y: topLeft.y,
      width: Math.max(1, bottomRight.x - topLeft.x),
      height: Math.max(1, bottomRight.y - topLeft.y),
    };
  });
  const obstacles = [...retainedObstacles, ...explicitObstacles];

  const railW = Math.max(rail.box.width, rail.outWidth || 0);
  const rightX = Math.max(0, hostW - railW);

  const sockYs = [...rail.inputs, ...rail.outputs]
    .map((s) => mapY(s.y))
    .filter(Number.isFinite);
  for (const c of rail.chips || []) {
    const y = mapY(c.y + c.h / 2);
    if (Number.isFinite(y)) sockYs.push(y);
  }
  const contentTop = sockYs.length ? Math.min(...sockYs) : hostH * 0.2;
  const contentBot = sockYs.length ? Math.max(...sockYs) : hostH * 0.8;
  const boxTop = Math.max(8, contentTop - 36);
  const boxH = Math.max(64, Math.min(hostH - 8, contentBot + 24) - boxTop);

  // 全高内侧描边：贴边融框
  const edge = el("line", {
    "x1": rightX, "x2": rightX, "y1": "0", "y2": hostH, "stroke": SEMANTIC.stageOut,
    "stroke-opacity": "0.35", "stroke-width": "2",
  });
  chrome.appendChild(edge);

  const allSocks = [...rail.inputs, ...rail.outputs];
  const allChips = rail.chips || [];

  const right = paintEdgePanel(chrome, {
    x: rightX,
    y: boxTop,
    w: railW,
    h: boxH,
    title: rail.stage,
    side: "io",
    socks: allSocks,
    chips: allChips,
    mapY,
  });
  // reveal 仍按 in/out 拆节点
  const nodesBySocket = new Map<string, SVGElement[]>();
  for (const node of right.nodes) {
    const id = node.getAttribute("data-id") || "";
    const group = nodesBySocket.get(id) || [];
    group.push(node); nodesBySocket.set(id, group);
  }

  const inCurves = (rail.curves || []).filter((c) => c.kind === "in" && finiteCurve(c));
  const outCurves = (rail.curves || []).filter((c) => c.kind === "out" && finiteCurve(c));
  const curveEntries: CurveEntry[] = [];

  const dodgeChannelX = (preferred: number) => {
    let x = preferred;
    for (const box of obstacles) {
      const left = box.x - 6;
      const right = box.x + box.width + 6;
      if (x < left || x > right) continue;
      x = left;
    }
    return x;
  };

  // Route all curves first, adding each as an obstacle for subsequent curves
  const allCurveConfigs = [];
  for (const side of ["in", "out"] as const) {
    const curves = side === "in" ? inCurves : outCurves;
    for (let i = 0; i < curves.length; i++) {
      const curve = curves[i];
      if (!finiteCurve(curve)) continue;
      const sock = {x: rightX + curve.x1, y: mapY(curve.y1)};
      const end = mapScene(curve.sceneEnd!.x, curve.sceneEnd!.y);
      if (!finitePoint(sock) || !finitePoint(end)) continue;
      allCurveConfigs.push({curve, sock, end, side});
    }
  }
  allCurveConfigs.sort((a, b) => a.end.y - b.end.y);

  const routedCurves = [];
  const activeObstacles = [...obstacles];
  for (let idx = 0; idx < allCurveConfigs.length; idx++) {
    const {curve, sock, end, side} = allCurveConfigs[idx];
    const channelX = dodgeChannelX(rightX - 3 - idx * CHANNEL_GAP);
    const socket = {x: sock.x - SOCK_R, y: sock.y};
    const plan = routeOverlayCurvePlan(side === "in" ? socket : end, side === "in" ? end : socket, activeObstacles, {
      prefer: "horizontal",
      clearance: Math.max(18, rightX - channelX),
      bounds: {x: 4, y: 4, width: hostW - 8, height: hostH - 8},
      fromDirection: side === "in" ? "left" : "right",
    });
    // Sample the routed curve path and add segment obstacles for subsequent curves
    const segmentObstacles = pathToSegmentObstacles(plan.path, 10);
    activeObstacles.push(...segmentObstacles);
    // Compute label layout once, use for both obstacle and rendering
    const text = String(curve.label || "").trim();
    let labelLayout = null;
    if (text) {
      const anchor = side === "in" ? "end" : "start";
      const labelX = side === "in" ? channelX - 4 : end.x + 10;
      const labelY = side === "in" ? (socket.y + end.y) / 2 - 4 : end.y - 6;
      const estimatedWidth = text.length * (UI_FONT_SIZE - 2) * 0.65;
      const obstacleX = side === "in" ? labelX - estimatedWidth : labelX;
      activeObstacles.push({
        x: obstacleX,
        y: labelY - 8,
        width: estimatedWidth,
        height: UI_FONT_SIZE - 2 + 16,
      });
      labelLayout = { anchor, labelX, labelY, fontSize: UI_FONT_SIZE - 2 };
    }
    routedCurves.push({curve, sock, end, side, plan, channelX, socket, labelLayout});
  }

  // Draw curves after routing all of them
  for (const {curve, end, side, plan, channelX, socket, labelLayout} of routedCurves) {
    const color = side === "in" ? SEMANTIC.stageIn : SEMANTIC.stageOut;
    const path = el("path", {
      "d": plan.path,
      "fill": "none", "stroke": color, "stroke-opacity": side === "in" ? "0.85" : "0.9", "stroke-width": "1.5",
      "stroke-dasharray": IO_DASH, "stroke-linecap": "round", "marker-end": `url(#${side === "in" ? ARROW_IN : ARROW_OUT})`,
      "data-kind": "stage-io-curve", "data-side": side, "data-id": curve.id,
      "data-scene-y": curve.sceneEnd!.y,
    }) as SVGPathElement;
    overlay.appendChild(path);
    let label: SVGElement | undefined;
    if (labelLayout) {
      label = el("text", {
        "x": labelLayout.labelX,
        "y": labelLayout.labelY,
        "text-anchor": labelLayout.anchor, "fill": color,
        "font-size": labelLayout.fontSize, "data-side": side,
        "data-kind": side === "in" ? "stage-io-curve-label" : "decision-case",
        ...(side === "out" ? {"data-case": "leave"} : {}),
      });
      label.textContent = String(curve.label || "").trim();
      overlay.appendChild(label);
    }
    curveEntries.push({path, label, side, extras: nodesBySocket.get(curve.socketId) || []});
  }

  const meta: IoMeta = {panel: right.panel, nodes: right.nodes, curves: curveEntries, overlay};
  (overlay as IoOverlay).__ioMeta = meta;

  if (getComputedStyle(host).position === "static") {
    host.style.position = "relative";
  }
  const previousChrome = host.querySelector(`.${CHROME_CLASS}`);
  const previousOverlay = host.querySelector(`.${OVERLAY_CLASS}`);
  const chromeNodes = previousChrome ? updateOverlay(previousChrome, chrome) : new Map<Element, Element>();
  if (!previousChrome) host.appendChild(chrome);
  if (previousOverlay) {
    const expanded = Array.from(previousOverlay.querySelectorAll('[data-kind="interface-expand-overlay"]'));
    expanded.forEach(node => node.remove());
    const nodes = updateOverlay(previousOverlay, overlay, chromeNodes);
    expanded.forEach(node => previousOverlay.appendChild(node));
    const retained = <T extends Element>(node: T) => (nodes.get(node) || node) as T;
    (previousOverlay as IoOverlay).__ioMeta = {
      panel: retained(meta.panel), nodes: meta.nodes.map(retained), overlay: previousOverlay as SVGSVGElement,
      curves: meta.curves.map(curve => ({...curve, path: retained(curve.path),
        label: curve.label ? retained(curve.label) : undefined, extras: curve.extras.map(retained)})),
    };
  } else host.appendChild(overlay);
}

/** Stage IO shares the compiled execution tour's intro / outro lifecycle. */
export function prepareStageIoReveal(host: HTMLElement): StageIoRevealHandle | null {
  const meta = (host.querySelector(`.${OVERLAY_CLASS}`) as IoOverlay | null)?.__ioMeta;
  if (!meta) return null;
  const elements = new Set<SVGElement>([meta.panel, ...meta.nodes]);
  const sides = {in: [] as CurveEntry[], out: [] as CurveEntry[]};
  for (const curve of meta.curves) {
    sides[curve.side].push(curve);
    elements.add(curve.path);
    if (curve.label) elements.add(curve.label);
  }
  for (const element of elements) setHidden(element, true);
  let panelJob: Promise<void> | undefined;
  const showPanel = (signal: AbortSignal, ms: number) => panelJob ??= appearNode(meta.panel, signal, ms, 12);
  const playCurve = (curve: CurveEntry, signal: AbortSignal) => playIoEdge(meta.overlay, curve.path,
    curve.side === "in" ? SEMANTIC.stageIn : SEMANTIC.stageOut, signal,
    {ms: curve.side === "in" ? 320 : 280, label: curve.label, extras: curve.extras});
  return {
    async playIntro(signal) {
      if (signal.aborted) return;
      const panel = showPanel(signal, 220);
      for (const [index, curve] of sides.in.entries()) {
        if (signal.aborted) break;
        const job = playCurve(curve, signal);
        await (index === 0 ? Promise.all([panel, job]) : job);
      }
      await panel;
      for (const node of meta.nodes) {
        if (signal.aborted) break;
        if (node.getAttribute("data-side") === "in" && node.style.visibility === "hidden") {
          await appearNode(node, signal, sides.in.length ? 140 : 160, 8);
        }
      }
    },
    async playOutro(signal) {
      if (signal.aborted) return;
      await Promise.all([showPanel(signal, 200), ...sides.out.map(curve => playCurve(curve, signal))]);
    },
    finish() {
      for (const element of elements) setHidden(element, false);
      for (const {path} of meta.curves) {
        path.style.strokeDasharray = IO_DASH;
        path.style.strokeDashoffset = "";
      }
    },
  };
}

export function railOverlayPads(rail: StageRail | undefined): {
  leftPad: number;
  rightPad: number;
} {
  if (!rail?.overlay) return { leftPad: 0, rightPad: 0 };
  const railW = Math.max(rail.box.width, rail.outWidth || 0);
  return {
    leftPad: 0,
    rightPad: Math.ceil(railW + CHANNEL),
  };
}