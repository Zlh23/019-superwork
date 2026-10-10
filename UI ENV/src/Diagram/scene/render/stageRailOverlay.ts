import type { FlowScene } from "../types";
import type { StageRail } from "../layout/stageRail";
import { SEMANTIC } from "../../palette";
import { SCENE_BG, UI_FONT_SIZE, arrowMarker } from "./primitives";
import { routeOverlayCurve, type OverlayRect } from "../../overlayRouter";

const NS = "http://www.w3.org/2000/svg";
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
const SPARK_R = 4.5;
const SPOT_HALF = 28;

function el(name: string): SVGElement {
  return document.createElementNS(NS, name);
}

function sceneToHost(
  svg: SVGSVGElement,
  host: HTMLElement,
  x: number,
  y: number,
): { x: number; y: number } {
  // During resize/morph a stale scene can briefly contain NaN/Infinity.
  // Never pass those values to SVGPoint: browsers throw synchronously.
  if (!Number.isFinite(x) || !Number.isFinite(y)) return { x: 0, y: 0 };
  const ctm = svg.getScreenCTM();
  const hostRect = host.getBoundingClientRect();
  if (!ctm) return { x, y };
  if (!Number.isFinite(hostRect.left) || !Number.isFinite(hostRect.top)) {
    return { x, y };
  }
  const pt = svg.createSVGPoint();
  pt.x = x;
  pt.y = y;
  const sp = pt.matrixTransform(ctm);
  return { x: sp.x - hostRect.left, y: sp.y - hostRect.top };
}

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
function appearNode(
  node: Element,
  signal: AbortSignal,
  ms = 220,
  fromX = 0,
): Promise<void> {
  return new Promise((resolve) => {
    const eln = node as SVGElement;
    if (signal.aborted || prefersReduced()) {
      setHidden(eln, false);
      eln.style.transform = "";
      resolve();
      return;
    }
    setHidden(eln, false);
    eln.style.transformBox = "fill-box";
    eln.style.transformOrigin = "center center";
    const anim = eln.animate(
      [
        { opacity: 0, transform: `translate(${fromX}px, 0) scale(0.94)` },
        { opacity: 1, transform: "translate(0px, 0) scale(1)" },
      ],
      {
        duration: ms,
        easing: "cubic-bezier(0.22, 1, 0.36, 1)",
        fill: "forwards",
      },
    );
    const done = () => {
      eln.style.opacity = "1";
      eln.style.visibility = "visible";
      eln.style.transform = "";
      resolve();
    };
    const onAbort = () => {
      anim.cancel();
      done();
    };
    signal.addEventListener("abort", onAbort, { once: true });
    anim.addEventListener("finish", () => {
      signal.removeEventListener("abort", onAbort);
      done();
    });
  });
}

/**
 * 一条 IO 边：描边生长 + 光点 + 附属标签，同一 progress 推进（不是两套并行）。
 */
function playIoEdge(
  overlay: SVGSVGElement,
  path: SVGPathElement,
  color: string,
  signal: AbortSignal,
  opts?: { ms?: number; label?: Element | null; extras?: Element[] },
): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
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
      resolve();
      return;
    }

    setHidden(path, false);
    path.style.strokeDasharray = String(len);
    path.style.strokeDashoffset = String(len);

    const spot = el("line");
    spot.setAttribute("class", "flow-spark-spot");
    spot.setAttribute("stroke", color);
    spot.setAttribute("stroke-width", "3.5");
    spot.setAttribute("stroke-linecap", "round");
    spot.style.filter = `drop-shadow(0 0 3px ${color})`;
    overlay.appendChild(spot);

    const g = el("g");
    g.setAttribute("class", "flow-spark");
    const glow = el("circle");
    glow.setAttribute("r", String(SPARK_R * 1.6));
    glow.setAttribute("cx", "0");
    glow.setAttribute("cy", "0");
    glow.setAttribute("fill", color);
    glow.setAttribute("opacity", "0.28");
    const core = el("circle");
    core.setAttribute("r", String(SPARK_R));
    core.setAttribute("cx", "0");
    core.setAttribute("cy", "0");
    core.setAttribute("fill", "#f4f4f5");
    core.setAttribute("stroke", color);
    core.setAttribute("stroke-width", "1.2");
    g.appendChild(glow);
    g.appendChild(core);
    overlay.appendChild(g);

    for (const n of extras) {
      const e = n as SVGElement;
      e.style.opacity = "0";
      e.style.visibility = "visible";
    }

    const t0 = performance.now();
    let raf = 0;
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
    place(0);

    const finish = () => {
      if (raf) cancelAnimationFrame(raf);
      spot.remove();
      g.remove();
      path.style.strokeDasharray = IO_DASH;
      path.style.strokeDashoffset = "";
      path.style.opacity = "1";
      path.style.visibility = "visible";
      for (const n of extras) {
        const e = n as SVGElement;
        e.style.opacity = "1";
        e.style.visibility = "visible";
      }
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
  const panel = el("g");
  panel.setAttribute("data-kind", "stage-io-panel");
  panel.setAttribute("data-side", opts.side);
  panel.setAttribute("class", "flow-stage-io-panel");

  const bg = el("rect");
  bg.setAttribute("x", String(opts.x));
  bg.setAttribute("y", String(opts.y));
  bg.setAttribute("width", String(opts.w));
  bg.setAttribute("height", String(opts.h));
  bg.setAttribute("rx", "0");
  bg.setAttribute("fill", SCENE_BG);
  bg.setAttribute("stroke", "none");
  const edge = el("line");
  edge.setAttribute("x1", String(opts.x));
  edge.setAttribute("x2", String(opts.x));
  edge.setAttribute("y1", String(opts.y));
  edge.setAttribute("y2", String(opts.y + opts.h));
  edge.setAttribute("stroke", SEMANTIC.stageOut);
  edge.setAttribute("stroke-opacity", "0.55");
  edge.setAttribute("stroke-width", "1.5");
  panel.appendChild(bg);
  panel.appendChild(edge);

  const title = el("text");
  title.setAttribute("x", String(opts.x + opts.w / 2));
  title.setAttribute("y", String(opts.y + 14));
  title.setAttribute("text-anchor", "middle");
  title.setAttribute("fill", "#a1a1aa");
  title.setAttribute("font-size", String(UI_FONT_SIZE - 1));
  title.textContent =
    opts.side === "io"
      ? `${opts.title} · io`
      : opts.side === "in"
        ? `${opts.title} · in`
        : `${opts.title} · out`;
  panel.appendChild(title);

  for (const chip of opts.chips) {
    const y = opts.mapY(chip.y + chip.h / 2) - chip.h / 2;
    const r = el("rect");
    r.setAttribute("data-kind", "stage-io-chip");
    r.setAttribute("data-side", chip.kind);
    r.setAttribute("data-id", chip.id);
    r.setAttribute("data-scene-y", String(chip.y + chip.h / 2));
    r.setAttribute("x", String(opts.x + chip.x));
    r.setAttribute("y", String(y));
    r.setAttribute("width", String(chip.w));
    r.setAttribute("height", String(chip.h));
    r.setAttribute("rx", "6");
    r.setAttribute("ry", "6");
    r.setAttribute("fill", SCENE_BG);
    r.setAttribute(
      "stroke",
      chip.kind === "out" ? SEMANTIC.stageOut : SEMANTIC.stageIn,
    );
    r.setAttribute("stroke-width", "1");
    panel.appendChild(r);
    nodes.push(r);
  }

  for (const sock of opts.socks) {
    const cy = opts.mapY(sock.y);
    const cx = opts.x + sock.x;
    const group = el("g");
    group.setAttribute("data-kind", "stage-io-sock");
    group.setAttribute("data-side", sock.kind);
    group.setAttribute("data-id", sock.id);
    group.setAttribute("data-scene-y", String(sock.y));

    const t = el("text");
    t.setAttribute("x", String(cx + SOCK_R + 6));
    t.setAttribute("text-anchor", "start");
    t.setAttribute("y", String(cy + 4));
    t.setAttribute("fill", "#e8eaed");
    t.setAttribute("font-size", String(UI_FONT_SIZE));
    t.textContent = sock.label;
    group.appendChild(t);

    const c = el("circle");
    c.setAttribute("cx", String(cx));
    c.setAttribute("cy", String(cy));
    c.setAttribute("r", String(SOCK_R));
    c.setAttribute("fill", SCENE_BG);
    c.setAttribute(
      "stroke",
      sock.kind === "out" ? SEMANTIC.stageOut : SEMANTIC.stageIn,
    );
    c.setAttribute("stroke-width", "1.5");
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
  sceneY: number;
  side: "in" | "out";
};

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
 * 伪代码在左栏（Layout 读面）；主图经 rightPad（右侧 Stage IO）居中。
 * 侧栏底在主图之下、曲线/光点在主图之上。
 */
export function mountStageRailOverlay(
  host: HTMLElement,
  sceneSvg: SVGSVGElement,
  scene: FlowScene,
  opts?: { obstacles?: Array<{ x: number; y: number; width: number; height: number }> },
): void {
  host.querySelectorAll(`.${CHROME_CLASS}, .${OVERLAY_CLASS}`).forEach((n) => n.remove());
  const rail = scene.stageRail;
  if (!rail || !rail.overlay) return;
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

  const mapY = (sceneY: number) => sceneToHost(sceneSvg, host, 0, sceneY).y;
  const mapScene = (x: number, y: number) => sceneToHost(sceneSvg, host, x, y);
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
  const edge = el("line");
  edge.setAttribute("x1", String(rightX));
  edge.setAttribute("x2", String(rightX));
  edge.setAttribute("y1", "0");
  edge.setAttribute("y2", String(hostH));
  edge.setAttribute("stroke", SEMANTIC.stageOut);
  edge.setAttribute("stroke-opacity", "0.35");
  edge.setAttribute("stroke-width", "2");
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
  const inNodes = right.nodes.filter((n) => n.getAttribute("data-side") === "in");
  const outNodes = right.nodes.filter((n) => n.getAttribute("data-side") === "out");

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

  inCurves
    .map((curve) => ({
      curve,
      sock: { x: rightX + curve.x1, y: mapY(curve.y1) },
      end: mapScene(curve.sceneEnd!.x, curve.sceneEnd!.y),
    }))
    .sort((a, b) => a.end.y - b.end.y)
    .filter((item) => finitePoint(item.sock) && finitePoint(item.end))
    .forEach((item, index) => {
      const channelX = dodgeChannelX(rightX - 3 - index * CHANNEL_GAP);
      const { sock, end, curve } = item;
      const from = { x: sock.x - SOCK_R, y: sock.y };
      const path = el("path") as SVGPathElement;
      path.setAttribute(
        "d",
        routeOverlayCurve(from, end, obstacles, {
          prefer: "horizontal",
          clearance: Math.max(18, rightX - channelX),
          bounds: { x: 4, y: 4, width: hostW - 8, height: hostH - 8 },
        }),
      );
      path.setAttribute("fill", "none");
      path.setAttribute("stroke", SEMANTIC.stageIn);
      path.setAttribute("stroke-opacity", "0.85");
      path.setAttribute("stroke-width", "1.5");
      path.setAttribute("stroke-dasharray", IO_DASH);
      path.setAttribute("stroke-linecap", "round");
      path.setAttribute("marker-end", `url(#${ARROW_IN})`);
      path.setAttribute("data-kind", "stage-io-curve");
      path.setAttribute("data-side", "in");
      path.setAttribute("data-id", curve.id);
      path.setAttribute("data-scene-y", String(curve.sceneEnd!.y));
      overlay.appendChild(path);
      let labelEl: SVGElement | undefined;
      const lab = String(curve.label || "").trim();
      if (lab) {
        const t = el("text");
        t.setAttribute("x", String(channelX - 4));
        t.setAttribute("y", String((sock.y + end.y) / 2 - 4));
        t.setAttribute("text-anchor", "end");
        t.setAttribute("fill", SEMANTIC.stageIn);
        t.setAttribute("font-size", String(UI_FONT_SIZE - 2));
        t.setAttribute("data-kind", "stage-io-curve-label");
        t.setAttribute("data-side", "in");
        t.textContent = lab;
        overlay.appendChild(t);
        labelEl = t;
      }
      curveEntries.push({
        path,
        label: labelEl,
        sceneY: curve.sceneEnd!.y,
        side: "in",
      });
    });

  outCurves
    .map((curve) => ({
      curve,
      sock: { x: rightX + curve.x1, y: mapY(curve.y1) },
      end: mapScene(curve.sceneEnd!.x, curve.sceneEnd!.y),
    }))
    .sort((a, b) => a.end.y - b.end.y)
    .filter((item) => finitePoint(item.sock) && finitePoint(item.end))
    .forEach((item, index) => {
      const channelX = dodgeChannelX(
        rightX - 3 - (inCurves.length + index) * CHANNEL_GAP,
      );
      const { sock, end, curve } = item;
      const to = { x: sock.x - SOCK_R, y: sock.y };
      const path = el("path") as SVGPathElement;
      path.setAttribute(
        "d",
        routeOverlayCurve(end, to, obstacles, {
          prefer: "horizontal",
          clearance: Math.max(18, rightX - channelX),
          bounds: { x: 4, y: 4, width: hostW - 8, height: hostH - 8 },
        }),
      );
      path.setAttribute("fill", "none");
      path.setAttribute("stroke", SEMANTIC.stageOut);
      path.setAttribute("stroke-opacity", "0.9");
      path.setAttribute("stroke-width", "1.5");
      path.setAttribute("stroke-dasharray", IO_DASH);
      path.setAttribute("stroke-linecap", "round");
      path.setAttribute("marker-end", `url(#${ARROW_OUT})`);
      path.setAttribute("data-kind", "stage-io-curve");
      path.setAttribute("data-side", "out");
      path.setAttribute("data-id", curve.id);
      path.setAttribute("data-scene-y", String(curve.sceneEnd!.y));
      overlay.appendChild(path);
      let labelEl: SVGElement | undefined;
      const lab = String(curve.label || "").trim();
      if (lab) {
        const t = el("text");
        t.setAttribute("x", String(end.x + 10));
        t.setAttribute("y", String(end.y - 6));
        t.setAttribute("text-anchor", "start");
        t.setAttribute("fill", SEMANTIC.stageOut);
        t.setAttribute("font-size", String(UI_FONT_SIZE - 2));
        t.setAttribute("data-kind", "decision-case");
        t.setAttribute("data-case", "leave");
        t.setAttribute("data-side", "out");
        t.textContent = lab;
        overlay.appendChild(t);
        labelEl = t;
      }
      curveEntries.push({
        path,
        label: labelEl,
        sceneY: curve.sceneEnd!.y,
        side: "out",
      });
    });

  (overlay as unknown as { __ioMeta?: unknown }).__ioMeta = {
    leftPanel: right.panel,
    rightPanel: right.panel,
    leftNodes: inNodes,
    rightNodes: outNodes,
    curves: curveEntries,
    overlay,
  };

  if (getComputedStyle(host).position === "static") {
    host.style.position = "relative";
  }
  host.appendChild(chrome);
  host.appendChild(overlay);
}

/** Stage 展开时把 IO 编入粒子树：先藏起，再按 intro → sparkY → finish 揭示。 */
export function prepareStageIoReveal(host: HTMLElement): StageIoRevealHandle | null {
  const overlay = host.querySelector(`.${OVERLAY_CLASS}`) as SVGSVGElement | null;
  if (!overlay) return null;
  const meta = (overlay as unknown as {
    __ioMeta?: {
      leftPanel: SVGElement;
      rightPanel: SVGElement;
      leftNodes: SVGElement[];
      rightNodes: SVGElement[];
      curves: CurveEntry[];
      overlay: SVGSVGElement;
    };
  }).__ioMeta;
  if (!meta) return null;

  const hideAll = () => {
    setHidden(meta.leftPanel, true);
    setHidden(meta.rightPanel, true);
    for (const n of [...meta.leftNodes, ...meta.rightNodes]) setHidden(n, true);
    for (const c of meta.curves) {
      setHidden(c.path, true);
      if (c.label) setHidden(c.label, true);
    }
  };
  hideAll();

  const revealedOut = new Set<SVGPathElement>();
  const outJobs: Promise<void>[] = [];
  let rightPanelShown = false;

  const nodesForCurve = (nodes: SVGElement[], curve: CurveEntry) => {
    const socketId = (curve.path.getAttribute("data-id") || "").replace(/^curve-(?:in|out)-/, "");
    return nodes.filter((n) => n.getAttribute("data-id") === socketId);
  };

  const revealOutAt = (sceneY: number, signal?: AbortSignal) => {
    for (const c of meta.curves) {
      if (c.side !== "out" || revealedOut.has(c.path)) continue;
      if (c.sceneY > sceneY + 12) continue;
      revealedOut.add(c.path);
      const extras = nodesForCurve(meta.rightNodes, c);
      if (!signal) {
        setHidden(c.path, false);
        c.path.style.strokeDasharray = IO_DASH;
        if (c.label) setHidden(c.label, false);
        for (const n of extras) setHidden(n, false);
        continue;
      }
      if (!rightPanelShown) {
        rightPanelShown = true;
        outJobs.push(appearNode(meta.rightPanel, signal, 200, 12));
      }
      outJobs.push(
        playIoEdge(meta.overlay, c.path, SEMANTIC.stageOut, signal, {
          ms: 280,
          label: c.label,
          extras,
        }),
      );
    }
  };

  return {
    async playIntro(signal) {
      if (signal.aborted) return;
      // 右栏出现与第一条入边同一拍起
      const panelJob = appearNode(meta.leftPanel, signal, 220, 12);
      const ins = meta.curves.filter((c) => c.side === "in");
      if (!ins.length) {
        await panelJob;
        for (const n of meta.leftNodes) await appearNode(n, signal, 160, 8);
        return;
      }
      for (let i = 0; i < ins.length; i++) {
        if (signal.aborted) break;
        const c = ins[i];
        const extras = nodesForCurve(meta.leftNodes, c);
        const edgeJob = playIoEdge(meta.overlay, c.path, SEMANTIC.stageIn, signal, {
          ms: 320,
          label: c.label,
          extras,
        });
        // 第一条：栏体出现与边生长/光点同拍
        await (i === 0 ? Promise.all([panelJob, edgeJob]) : edgeJob);
      }
      // 未挂到边上的残余 sock 补出现
      for (const n of meta.leftNodes) {
        if ((n as SVGElement).style.visibility === "hidden") {
          await appearNode(n, signal, 140, 8);
        }
      }
    },
    async playOutro(signal) {
      revealOutAt(Infinity, signal);
      await Promise.all(outJobs);
    },
    finish() {
      setHidden(meta.leftPanel, false);
      setHidden(meta.rightPanel, false);
      for (const n of [...meta.leftNodes, ...meta.rightNodes]) setHidden(n, false);
      for (const c of meta.curves) {
        setHidden(c.path, false);
        c.path.style.strokeDasharray = IO_DASH;
        c.path.style.strokeDashoffset = "";
        if (c.label) setHidden(c.label, false);
      }
      void Promise.all(outJobs);
    },
  };
}

/** @deprecated 伪代码已迁左栏 Layout 读面；保留常量以免旧测试引用报错 */
export const CALLOUT_SIDE_PAD = 0;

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

/** @deprecated 用 railOverlayPads */
export function railOverlayWidth(rail: StageRail | undefined): number {
  return railOverlayPads(rail).rightPad;
}
