/**
 * 统一 Element 动画：只认 [data-element="1"]。
 * - 仍存在 → FLIP：按最终坐标/形状，从旧盒 invert 到新盒（位移+变形一次完成）
 * - Environment 开/关 → 该 env 内部件（含新建连线）从 stub 中线 scale(0,1) 一起撑开 / 一起压回
 * - 其它新生 → 自身中心 scale 0→1；其它消失 → 默认淡出（切 event 不往中线挤）
 *
 * 身份：结构件稳定语义 id；消息用 L3 messageMorphKeys；禁止按距离糊配对。
 * Domain lifeline 与 env-timeline 分属不同身份前缀，折叠时不互相 FLIP。
 */

import { screenDeltaToLocal } from "./morphGeometry";
import { stampAllElements } from "./scene/render/element";
import { compiledExecutionTree, playStageRevealTour } from "./pathSpark";
import { prepareStageIoReveal } from "./scene/render/stageRailOverlay";

const MORPH_MS = 360;
const STAY_EPS = 1.5;
const SCALE_EPS = 0.02;
const EASING = "cubic-bezier(0.22, 1, 0.36, 1)";

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

type Box = { cx: number; cy: number; w: number; h: number };

type MorphItem = {
  el: HTMLElement;
  base: string;
  box: Box;
};

type Pair = { prev?: MorphItem; next?: MorphItem };

/** 量完整几何盒（FLIP 要用形状，不用顶端锚点） */
function measureBox(el: Element): Box {
  const kind = el.getAttribute("data-kind") || "";
  // 生命线组内嵌了点亮段：只量 muted 芯线，避免 lit 改变盒高导致跳动
  if (kind === "lifeline" || kind === "env-timeline") {
    const core =
      el.querySelector("[data-timeline-core='1']") ||
      el.querySelector("rect");
    if (core) {
      const r = core.getBoundingClientRect();
      return {
        cx: r.left + r.width / 2,
        cy: r.top + r.height / 2,
        w: Math.max(r.width, 1),
        h: Math.max(r.height, 1),
      };
    }
  }
  let r = el.getBoundingClientRect();
  if (r.width < 0.5 && r.height < 0.5) {
    const inner = el.querySelector("line, rect, path, circle, text");
    if (inner) r = inner.getBoundingClientRect();
  }
  // 时间轴等细条：至少给一点宽，避免 scaleX 炸
  return {
    cx: r.left + r.width / 2,
    cy: r.top + r.height / 2,
    w: Math.max(r.width, 1),
    h: Math.max(r.height, 1),
  };
}

function continuityKey(el: Element): string {
  const kind = el.getAttribute("data-kind") || "";
  const id = el.getAttribute("data-id") || "";
  const actor =
    el.getAttribute("data-actor") ||
    (kind === "actor" || kind === "lifeline" ? id : "");

  if (kind === "env-timeline") {
    // 折叠中线只认 env，禁止和 Domain lifeline 糊成同一身份
    const env = el.getAttribute("data-env") || id;
    return `env-timeline|${env}`;
  }
  if (kind === "lifeline") {
    return `lifeline|${actor || id}`;
  }
  if (kind === "message") {
    return el.getAttribute("data-morph-base") || `message|${id}`;
  }
  if (kind === "actor-header" || kind === "actor-footer") {
    return `${kind}|${actor || id}`;
  }
  if (
    kind === "env-frame" ||
    kind === "env-label-top" ||
    kind === "env-label-bottom"
  ) {
    return `${kind}|${id}`;
  }
  if (kind === "await-bar") {
    const base = el.getAttribute("data-morph-base");
    if (base) return base;
    const t = el.getAttribute("data-await-type") || "";
    return `await-bar|${actor || id.split("|")[0] || ""}|${t}`;
  }
  if (kind === "timeline-lit") {
    return "";
  }
  if (
    kind === "actor" ||
    kind === "environment" ||
    kind === "stage" ||
    kind === "event-chip" ||
    kind === "substage"
  ) {
    return `${kind}|${id}`;
  }
  return el.getAttribute("data-morph-base") || `${kind}|${id}`;
}

function collectItems(root: ParentNode): MorphItem[] {
  const out: MorphItem[] = [];
  for (const el of root.querySelectorAll<HTMLElement>('[data-element="1"]')) {
    const base = continuityKey(el);
    if (!base || base.endsWith("|")) continue;
    out.push({ el, base, box: measureBox(el) });
  }
  return out;
}

function pairItems(prevItems: MorphItem[], nextItems: MorphItem[]): Pair[] {
  const prevGroups = new Map<string, MorphItem[]>();
  const nextGroups = new Map<string, MorphItem[]>();
  for (const it of prevItems) {
    const bag = prevGroups.get(it.base) || [];
    bag.push(it);
    prevGroups.set(it.base, bag);
  }
  for (const it of nextItems) {
    const bag = nextGroups.get(it.base) || [];
    bag.push(it);
    nextGroups.set(it.base, bag);
  }

  const pairs: Pair[] = [];
  for (const base of new Set([...prevGroups.keys(), ...nextGroups.keys()])) {
    const prevs = prevGroups.get(base) || [];
    const nexts = nextGroups.get(base) || [];
    const n = Math.min(prevs.length, nexts.length);
    for (let i = 0; i < n; i++) {
      pairs.push({ prev: prevs[i], next: nexts[i] });
    }
    for (let i = n; i < prevs.length; i++) pairs.push({ prev: prevs[i] });
    for (let i = n; i < nexts.length; i++) pairs.push({ next: nexts[i] });
  }
  return pairs;
}

function wait(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve();
      return;
    }
    const t = window.setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        window.clearTimeout(t);
        resolve();
      },
      { once: true },
    );
  });
}

function forceReflow(el: Element): void {
  void (el as HTMLElement).offsetWidth;
  void el.getBoundingClientRect();
}

function clearMorphInline(el: HTMLElement): void {
  el.style.transition = "";
  el.style.transform = "";
  el.style.opacity = "";
  el.style.visibility = "";
  el.style.clipPath = "";
  el.style.transformBox = "";
  el.style.transformOrigin = "";
  el.classList.remove("flow-morph-ready", "flow-morph-run");
  for (const t of el.querySelectorAll<HTMLElement>("text")) {
    t.style.transition = "";
    t.style.transform = "";
    t.style.transformBox = "";
    t.style.transformOrigin = "";
  }
}

function freezeSvgInPlace(svg: SVGSVGElement, host: HTMLElement): void {
  const hostRect = host.getBoundingClientRect();
  const rect = svg.getBoundingClientRect();
  svg.style.position = "absolute";
  svg.style.left = `${rect.left - hostRect.left + host.scrollLeft}px`;
  svg.style.top = `${rect.top - hostRect.top + host.scrollTop}px`;
  svg.style.width = `${rect.width}px`;
  svg.style.height = `${rect.height}px`;
  svg.style.margin = "0";
  svg.style.zIndex = "2";
  svg.style.pointerEvents = "none";
  svg.style.flexShrink = "0";
  svg.style.overflow = "visible";
  // Absolute positioning can use a different origin in a padded flex host.
  // Keep the screen rectangle unchanged before measuring FLIP elements.
  const frozen = svg.getBoundingClientRect();
  svg.style.left = `${parseFloat(svg.style.left) + rect.left - frozen.left}px`;
  svg.style.top = `${parseFloat(svg.style.top) + rect.top - frozen.top}px`;
}

function cleanupStraySvgs(host: HTMLElement, keep: SVGSVGElement | null): void {
  for (const s of [...host.querySelectorAll("svg.flow-scene-svg")]) {
    if (s !== keep) s.remove();
  }
}

function animateTransform(
  el: HTMLElement,
  from: string,
  to: string,
  alsoOpacity?: { from: number; to: number },
  delay = 0,
): Animation | null {
  if (typeof el.animate !== "function") return null;
  const keyframes: Keyframe[] = alsoOpacity
    ? [
        { transform: from, opacity: alsoOpacity.from },
        { transform: to, opacity: alsoOpacity.to },
      ]
    : [{ transform: from }, { transform: to }];
  return el.animate(keyframes, {
    duration: MORPH_MS,
    delay,
    easing: EASING,
    fill: "forwards",
  });
}

function stagePathIds(root: ParentNode): Set<string> {
  return new Set(
    [...root.querySelectorAll<Element>('[data-kind="message"][data-path-id]')]
      .map((el) => el.getAttribute("data-path-id") || "")
      .filter(Boolean),
  );
}

function isStageExpansion(prev: ParentNode, next: ParentNode): boolean {
  // 切 stage / 顶层 event 时 path-id 集合出现新成员 → 走光点+发光展开 tour
  const before = stagePathIds(prev);
  const after = stagePathIds(next);
  return [...after].some((id) => !before.has(id));
}

function revealRank(root: ParentNode, items: MorphItem[]): Map<HTMLElement, number> {
  const revealKinds = new Set([
    "message",
    "note",
    "await-bar",
    "activation",
    "event-in-tag",
    "event-out-tag",
  ]);
  const candidates = items
    .filter((item) => revealKinds.has(item.el.getAttribute("data-kind") || ""))
    .map((item) => ({ el: item.el, box: item.box }));
  // timeline-lit 嵌在 lifeline 内，不是独立 morph Element；仍必须参加流水展开。
  for (const el of root.querySelectorAll<HTMLElement>('[data-kind="timeline-lit"]')) {
    candidates.push({ el, box: measureBox(el) });
  }
  // 边界 tag 也可能不在 collectItems 里，补扫
  for (const kind of ["event-in-tag", "event-out-tag"] as const) {
    for (const el of root.querySelectorAll<HTMLElement>(`[data-kind="${kind}"]`)) {
      if (!candidates.some((c) => c.el === el)) {
        candidates.push({ el, box: measureBox(el) });
      }
    }
  }
  const ranks = new Map<HTMLElement, number>(candidates.map(item => [item.el, Infinity]));
  const tree = compiledExecutionTree(root as SVGSVGElement);
  let rank = 0;
  const visit = (node: NonNullable<ReturnType<typeof compiledExecutionTree>>) => {
    if ("children" in node) { for (const child of node.children) visit(child); return; }
    for (const item of candidates) {
      const id = node.kind === "stay" ? item.el.getAttribute("data-stay-id") : item.el.getAttribute("data-id");
      if (id === node.id) ranks.set(item.el, rank);
    }
    rank++;
  };
  if (tree) visit(tree);

  return ranks;
}

function directionalReveal(
  el: HTMLElement,
  kind: string,
  delay: number,
): Animation | null {
  if (typeof el.animate !== "function") return null;
  if (kind === "message") {
    const line = el.querySelector("line");
    const x1 = Number(line?.getAttribute("x1"));
    const x2 = Number(line?.getAttribute("x2"));
    if (Number.isFinite(x1) && Number.isFinite(x2) && Math.abs(x2 - x1) > 1) {
      // clip 从发送端打开：→ 从左，← 从右。文字和箭头也随线一起被揭示。
      const fromClip = x2 >= x1
        ? "inset(0 100% 0 0)"
        : "inset(0 0 0 100%)";
      return el.animate(
        [
          { clipPath: fromClip, opacity: 0.35 },
          { clipPath: "inset(0 0 0 0)", opacity: 1 },
        ],
        { duration: MORPH_MS, delay, easing: EASING, fill: "forwards" },
      );
    }
  }
  if (kind === "timeline-lit") {
    // 只用 clip 自上而下揭示，避免 fill-box + scale 把细条水平挤离生命线
    return el.animate(
      [
        { clipPath: "inset(0 0 100% 0)", opacity: 0.25 },
        { clipPath: "inset(0 0 0 0)", opacity: 1 },
      ],
      { duration: MORPH_MS, delay, easing: EASING, fill: "forwards" },
    );
  }
  if (kind === "activation" || kind === "await-bar") {
    el.style.transformBox = "fill-box";
    el.style.transformOrigin = "center top";
    return el.animate(
      [
        { transform: "scale(1, 0)", opacity: 0.25 },
        { transform: "scale(1, 1)", opacity: 1 },
      ],
      { duration: MORPH_MS, delay, easing: EASING, fill: "forwards" },
    );
  }
  return animateTransform(
    el,
    "translate(0px, 0px) scale(0.92)",
    "translate(0px, 0px) scale(1, 1)",
    { from: 0, to: 1 },
    delay,
  );
}

type Flip = { dx: number; dy: number; sx: number; sy: number };

function localDelta(el: Element, dx: number, dy: number) {
  const parent = el.parentElement as unknown as SVGGraphicsElement | null;
  return screenDeltaToLocal(dx, dy, parent?.getScreenCTM?.() || null);
}

function flipOf(prev: Box, next: Box, el: Element): Flip {
  const delta = localDelta(el, prev.cx - next.cx, prev.cy - next.cy);
  return {
    sx: next.w > 0.5 ? prev.w / next.w : 1,
    sy: next.h > 0.5 ? prev.h / next.h : 1,
    ...delta,
  };
}

function flipFrom(f: Flip): string {
  return `translate(${f.dx}px, ${f.dy}px) scale(${f.sx}, ${f.sy})`;
}

function textCounterFrom(f: Flip): string {
  const ix = f.sx !== 0 ? 1 / f.sx : 1;
  const iy = f.sy !== 0 ? 1 / f.sy : 1;
  return `scale(${ix}, ${iy})`;
}

function prepareTextCounter(el: HTMLElement, f: Flip): HTMLElement[] {
  const texts = [...el.querySelectorAll<HTMLElement>("text")];
  const from = textCounterFrom(f);
  for (const t of texts) {
    t.style.transformBox = "fill-box";
    t.style.transformOrigin = "center";
    t.style.transform = from;
  }
  return texts;
}

function isEnvLabelKind(kind: string): boolean {
  return kind === "env-label-top" || kind === "env-label-bottom";
}

/** 折叠态 env 集合（标签 data-collapsed=1） */
function collapsedEnvIds(root: ParentNode): Set<string> {
  const out = new Set<string>();
  for (const el of root.querySelectorAll<Element>(
    '[data-kind="env-label-top"][data-collapsed="1"], [data-kind="env-label-bottom"][data-collapsed="1"]',
  )) {
    const env = el.getAttribute("data-env") || el.getAttribute("data-id") || "";
    if (env) out.add(env);
  }
  return out;
}

/** 本轮开/关了哪些 Environment（对称差） */
function toggledEnvIds(prevRoot: ParentNode, nextRoot: ParentNode): Set<string> {
  const a = collapsedEnvIds(prevRoot);
  const b = collapsedEnvIds(nextRoot);
  const out = new Set<string>();
  for (const e of a) if (!b.has(e)) out.add(e);
  for (const e of b) if (!a.has(e)) out.add(e);
  return out;
}

/** 折叠后 env 中线 X：优先 stub 时间轴，其次上下标签 */
function envCenterX(env: string, items: MorphItem[]): number | null {
  let fallback: number | null = null;
  for (const it of items) {
    const k = it.el.getAttribute("data-kind") || "";
    const e =
      it.el.getAttribute("data-env") || it.el.getAttribute("data-id") || "";
    if (e !== env) continue;
    if (k === "env-timeline") return it.box.cx;
    if (isEnvLabelKind(k) && fallback == null) fallback = it.box.cx;
  }
  return fallback;
}

function keepsCollapseLeave(kind: string): boolean {
  return (
    kind === "env-frame" ||
    kind === "tabs-wrap" ||
    kind === "frame" ||
    kind === "env-timeline"
  );
}

function itemEnvId(it: MorphItem): string {
  return it.el.getAttribute("data-env") || "";
}

function isEnvTogglePart(it: MorphItem, toggled: Set<string>): boolean {
  const env = itemEnvId(it);
  return !!env && toggled.has(env);
}

function collapseTargetX(
  leaving: MorphItem,
  nextItems: MorphItem[],
  toggled: Set<string>,
): number | null {
  const kind = leaving.el.getAttribute("data-kind") || "";
  if (isEnvLabelKind(kind) || kind === "env-timeline") return null;
  const env = itemEnvId(leaving);
  if (!env) return null;
  if (!keepsCollapseLeave(kind) && !toggled.has(env)) return null;
  return envCenterX(env, nextItems);
}

function leaveTransform(
  leaving: MorphItem,
  nextItems: MorphItem[],
  toggled: Set<string>,
): string {
  const kind = leaving.el.getAttribute("data-kind") || "";
  // Environment 开/关：该 env 内部件（生命线 / 消息 / note / await…）一起压回 stub 中线
  if (isEnvTogglePart(leaving, toggled)) {
    const tx = envCenterX(itemEnvId(leaving), nextItems);
    if (tx != null) {
      const { dx } = localDelta(leaving.el, tx - leaving.box.cx, 0);
      return `translate(${dx}px, 0px) scale(0, 1)`;
    }
  }
  if (kind === "lifeline") {
    return "scale(0)";
  }
  // 切 event 等：消息原地淡出，不往中线挤成叠影
  if (!keepsCollapseLeave(kind)) {
    return "translate(0px, 0px) scale(1)";
  }
  const tx = collapseTargetX(leaving, nextItems, toggled);
  if (tx == null) return "scale(0)";
  const { dx } = localDelta(leaving.el, tx - leaving.box.cx, 0);
  return `translate(${dx}px, 0px) scale(0, 1)`;
}

function enterTransform(
  entering: MorphItem,
  prevItems: MorphItem[],
  toggled: Set<string>,
): { from: string } {
  const kind = entering.el.getAttribute("data-kind") || "";
  if (kind === "env-frame") {
    return { from: "scale(0, 1)" };
  }
  if (kind === "env-timeline") {
    return { from: "scale(0, 1)" };
  }
  if (isEnvLabelKind(kind)) {
    return { from: "scale(0)" };
  }
  // Environment 打开：内部新建连线 / Domain 等从 stub 中线一起长出来
  if (isEnvTogglePart(entering, toggled)) {
    const fromX = envCenterX(itemEnvId(entering), prevItems);
    if (fromX != null) {
      const { dx } = localDelta(entering.el, fromX - entering.box.cx, 0);
      return { from: `translate(${dx}px, 0px) scale(0, 1)` };
    }
  }
  const env = itemEnvId(entering);
  if (env) {
    const fromX = envCenterX(env, prevItems);
    if (fromX != null) {
      const { dx } = localDelta(entering.el, fromX - entering.box.cx, 0);
      return { from: `translate(${dx}px, 0px) scale(0, 1)` };
    }
  }
  return { from: "scale(0)" };
}

function nearlySame(prev: Box, next: Box): boolean {
  return (
    Math.abs(prev.cx - next.cx) < STAY_EPS &&
    Math.abs(prev.cy - next.cy) < STAY_EPS &&
    Math.abs(prev.w / next.w - 1) < SCALE_EPS &&
    Math.abs(prev.h / next.h - 1) < SCALE_EPS
  );
}

let morphGeneration = 0;
let morphChain: Promise<void> = Promise.resolve();
/** 当前展开 tour；新 morph 进来时 abort，让用户能立刻切 tab/stage。 */
let activeRevealAbort: AbortController | null = null;

function hideStayPrev(el: HTMLElement): void {
  el.style.opacity = "0";
  el.style.visibility = "hidden";
}

function cancelAnims(anims: Animation[]): void {
  for (const a of anims) {
    try {
      a.cancel();
    } catch {
      /* ignore */
    }
  }
}

async function morphFlowSvgUnlocked(
  host: HTMLElement,
  nextSvg: SVGSVGElement,
  refit: ((svg: SVGSVGElement) => void) | undefined,
  myGen: number,
  interrupt: AbortSignal,
  onMorphPlay?: (svg: SVGSVGElement) => void,
): Promise<void> {
  const reduced = prefersReducedMotion();
  nextSvg.classList.add("flow-scene-svg");
  stampAllElements(nextSvg);

  const stacked = [
    ...host.querySelectorAll<SVGSVGElement>("svg.flow-scene-svg"),
  ];
  for (const s of stacked.slice(0, -1)) s.remove();

  const prev = host.querySelector("svg.flow-scene-svg") as SVGSVGElement | null;
  if (!prev || reduced) {
    cleanupStraySvgs(host, null);
    host.replaceChildren(nextSvg);
    refit?.(nextSvg);
    return;
  }

  if (getComputedStyle(host).position === "static") {
    host.style.position = "relative";
  }

  host.dataset.flowMorphing = "1";
  const prevHostOverflow = host.style.overflow;
  const prevHostOverflowX = host.style.overflowX;
  const prevHostOverflowY = host.style.overflowY;
  host.style.overflow = "visible";

  try {
    stampAllElements(prev);
    freezeSvgInPlace(prev, host);
    const prevItems = collectItems(prev);
    for (const it of prevItems) it.box = measureBox(it.el);

    nextSvg.style.visibility = "hidden";
    nextSvg.style.pointerEvents = "none";
    nextSvg.style.zIndex = "3";
    nextSvg.style.overflow = "visible";
    host.appendChild(nextSvg);
    refit?.(nextSvg);
    await new Promise<void>((r) =>
      requestAnimationFrame(() => {
        refit?.(nextSvg);
        requestAnimationFrame(() => {
          requestAnimationFrame(() => r());
        });
      }),
    );

    if (myGen !== morphGeneration || interrupt.aborted) {
      nextSvg.remove();
      return;
    }

    const nextItems = collectItems(nextSvg);
    const toggled = toggledEnvIds(prev, nextSvg);
    // Environment 开合会重写跨边界消息并产生新的 path-id；这些是折叠投影，
    // 不是新 Stage。两类动画必须互斥，否则 Stage tour 会隐藏/接管正在合并的元素。
    const stageExpanding = toggled.size === 0 && isStageExpansion(prev, nextSvg);
    const stageRevealRanks = stageExpanding
      ? revealRank(nextSvg, nextItems)
      : new Map<HTMLElement, number>();
    const pairs = pairItems(prevItems, nextItems);
    const anims: Animation[] = [];

    for (const p of pairs) {
      if (p.prev && p.next) {
        hideStayPrev(p.prev.el);
        const el = p.next.el;
        // 同名方法/消息可能跨 Stage 得到稳定 morph key，但它仍属于新 Stage 的
        // 流程内容，必须等待光点抵达，不能按“持续存在元素”提前显示。
        if (stageRevealRanks.has(el)) {
          el.classList.add("flow-morph-ready");
          el.style.opacity = "0";
          el.style.visibility = "";
          el.style.transform = "";
          continue;
        }
        if (nearlySame(p.prev.box, p.next.box)) {
          el.style.opacity = "1";
          el.style.visibility = "";
          el.style.transform = "";
          continue;
        }
        const f = flipOf(p.prev.box, p.next.box, p.next.el);
        el.classList.add("flow-morph-ready");
        el.style.opacity = "1";
        el.style.visibility = "";
        el.style.transform = flipFrom(f);
        prepareTextCounter(el, f);
      } else if (p.next) {
        const el = p.next.el;
        const { from } = enterTransform(p.next, prevItems, toggled);
        el.classList.add("flow-morph-ready");
        el.style.transform = stageRevealRanks.has(el) ? "" : from;
        // env 开合：内部件连同新连线一起从中线长出（不先全透明）
        el.style.opacity = isEnvTogglePart(p.next, toggled) ? "1" : "0";
        if (stageRevealRanks.has(el)) el.style.opacity = "0";
        el.style.visibility = "";
      } else if (p.prev) {
        const el = p.prev.el;
        el.classList.add("flow-morph-ready");
        el.style.transform = "translate(0px, 0px) scale(1)";
        el.style.opacity = "1";
        el.style.visibility = "";
      }
    }

    for (const el of stageRevealRanks.keys()) {
      if (el.getAttribute("data-kind") !== "timeline-lit") continue;
      el.style.opacity = "0";
      el.style.transform = "";
      el.style.transformBox = "";
      el.style.transformOrigin = "";
      el.style.clipPath = "inset(0 0 100% 0)";
    }
    nextSvg.style.visibility = "visible";
    // 播放中仍可点 stage / tab / env；新点击会 abort 当前 tour。
    nextSvg.style.pointerEvents = "auto";
    forceReflow(nextSvg);
    try {
      onMorphPlay?.(nextSvg);
    } catch {
      /* ignore camera hook errors */
    }
    const superseded = () => myGen !== morphGeneration || interrupt.aborted;
    const revealAnims: Animation[] = [];
    const revealed = new Set<HTMLElement>();
    const revealEventTag = (el: HTMLElement) => {
      if (revealed.has(el)) return;
      revealed.add(el);
      const kind = el.getAttribute("data-kind") || "";
      const anim = directionalReveal(el, kind, 0);
      if (anim) revealAnims.push(anim);
      else {
        el.style.opacity = "1";
        el.style.transform = "translate(0px, 0px) scale(1, 1)";
      }
    };
    const revealRow = (trigger: Element) => {
      if (superseded()) return;
      const triggerKind = trigger.getAttribute("data-kind") || "";
      // 入口 in-tag 作为 tour 树根被 pulse 时，直接揭示自身
      if (triggerKind === "event-in-tag" || triggerKind === "event-out-tag") {
        revealEventTag(trigger as HTMLElement);
      }
      const triggerRank = stageRevealRanks.get(trigger as HTMLElement);
      if (triggerRank == null) return;
      for (const [el, rank] of stageRevealRanks) {
        if (rank !== triggerRank || revealed.has(el)) continue;
        const kind = el.getAttribute("data-kind") || "";
        // await 由光点 Y 连续拉长，不在这里整段弹出。
        if (kind === "await-bar") continue;
        // event tag：只由编译树对应的 pulse 揭示
        if (kind === "event-in-tag" || kind === "event-out-tag") continue;
        revealed.add(el);
        // lit 的 clip 由同一光点帧逐像素推进，不能再启动独立定时动画。
        if (kind === "timeline-lit") {
          el.style.opacity = "1";
          continue;
        }
        const anim = directionalReveal(el, kind, 0);
        if (anim) revealAnims.push(anim);
        else {
          el.style.opacity = "1";
          el.style.transform = "translate(0px, 0px) scale(1, 1)";
        }
      }
    };
    const stageIo = stageExpanding ? prepareStageIoReveal(host) : null;
    const revealTour = stageExpanding
      ? playStageRevealTour(
          nextSvg,
          interrupt,
          revealRow,
          undefined,
          stageIo,
        )
      : Promise.resolve();

    for (const p of pairs) {
      if (superseded()) break;
      if (p.prev && p.next) {
        if (stageRevealRanks.has(p.next.el)) continue;
        if (nearlySame(p.prev.box, p.next.box)) continue;
        const el = p.next.el;
        const f = flipOf(p.prev.box, p.next.box, p.next.el);
        forceReflow(el);
        const from = flipFrom(f);
        const anim = animateTransform(
          el,
          from,
          "translate(0px, 0px) scale(1, 1)",
        );
        if (anim) anims.push(anim);
        else {
          el.style.transition = `transform ${MORPH_MS}ms ${EASING}`;
          forceReflow(el);
          el.style.transform = "translate(0px, 0px) scale(1, 1)";
        }
        const textFrom = textCounterFrom(f);
        for (const t of el.querySelectorAll<HTMLElement>("text")) {
          const ta = animateTransform(t, textFrom, "scale(1, 1)");
          if (ta) anims.push(ta);
          else {
            t.style.transition = `transform ${MORPH_MS}ms ${EASING}`;
            forceReflow(t);
            t.style.transform = "scale(1, 1)";
          }
        }
      } else if (p.next) {
        const el = p.next.el;
        const envPart = isEnvTogglePart(p.next, toggled);
        const { from } = enterTransform(p.next, prevItems, toggled);
        const revealIndex = stageRevealRanks.get(el);
        const revealDelay = 0;
        forceReflow(el);
        const kind = el.getAttribute("data-kind") || "";
        // 流程内容由光点抵达时直接触发；这里不再启动第二套独立时钟。
        if (revealIndex != null) continue;
        const anim = revealIndex == null
          ? animateTransform(
              el,
              from,
              "translate(0px, 0px) scale(1, 1)",
              envPart ? undefined : { from: 0, to: 1 },
              revealDelay,
            )
          : directionalReveal(el, kind, revealDelay);
        if (anim) anims.push(anim);
        else {
          el.style.transition = envPart
            ? `transform ${MORPH_MS}ms ${EASING} ${revealDelay}ms`
            : `transform ${MORPH_MS}ms ${EASING} ${revealDelay}ms, opacity ${MORPH_MS}ms ${EASING} ${revealDelay}ms`;
          forceReflow(el);
          el.style.transform = "translate(0px, 0px) scale(1, 1)";
          el.style.opacity = "1";
        }
      } else if (p.prev) {
        const el = p.prev.el;
        const envPart = isEnvTogglePart(p.prev, toggled);
        const to = leaveTransform(p.prev, nextItems, toggled);
        forceReflow(el);
        const anim = animateTransform(
          el,
          "translate(0px, 0px) scale(1, 1)",
          to,
          envPart ? { from: 1, to: 0.15 } : { from: 1, to: 0 },
        );
        if (anim) anims.push(anim);
        else {
          el.style.transition = `transform ${MORPH_MS}ms ${EASING}, opacity ${MORPH_MS}ms ${EASING}`;
          forceReflow(el);
          el.style.transform = to;
          el.style.opacity = "0";
        }
      }
    }

    if (anims.length) {
      if (superseded()) cancelAnims(anims);
      else {
        await Promise.race([
          Promise.all(anims.map((a) => a.finished.catch(() => undefined))),
          wait(MORPH_MS + 40, interrupt),
        ]);
      }
    } else {
      await wait(MORPH_MS + 20, interrupt);
    }
    if (superseded()) {
      cancelAnims(anims);
      cancelAnims(revealAnims);
      nextSvg.remove();
      return;
    }
    await revealTour;
    if (superseded()) {
      cancelAnims(anims);
      cancelAnims(revealAnims);
      nextSvg.remove();
      return;
    }
    // await 已由光点 Y 拉满；标成已揭示，避免兜底再整段弹一次。
    for (const [el] of stageRevealRanks) {
      if (el.getAttribute("data-kind") === "await-bar") revealed.add(el);
    }
    // 理论上流程树会触发全部元素；无路径装饰作为兜底按行补完，避免永久隐藏。
    const remainingRanks = [
      ...new Set(
        [...stageRevealRanks]
          .filter(([el]) => !revealed.has(el))
          .map(([, rank]) => rank),
      ),
    ].sort((a, b) => a - b);
    for (const rank of remainingRanks) {
      if (superseded()) break;
      const trigger = [...stageRevealRanks].find(([, r]) => r === rank)?.[0];
      if (trigger) revealRow(trigger);
      // event tag 若光点未扫到，兜底弹出
      for (const [el, r] of stageRevealRanks) {
        if (r !== rank || revealed.has(el)) continue;
        const kind = el.getAttribute("data-kind") || "";
        if (kind === "event-in-tag" || kind === "event-out-tag") {
          revealEventTag(el);
        }
      }
      await wait(90, interrupt);
    }
    if (superseded()) {
      cancelAnims(revealAnims);
      nextSvg.remove();
      return;
    }
    if (revealAnims.length) {
      await Promise.all(revealAnims.map((a) => a.finished.catch(() => undefined)));
    }

    if (myGen !== morphGeneration) {
      nextSvg.remove();
      return;
    }

    prev.remove();
    cleanupStraySvgs(host, nextSvg);
    nextSvg.style.visibility = "";
    nextSvg.style.pointerEvents = "";
    nextSvg.style.zIndex = "";
    nextSvg.style.overflow = "";
    nextSvg.style.position = "";
    nextSvg.style.left = "";
    nextSvg.style.top = "";
    nextSvg.style.width = "";
    nextSvg.style.height = "";
    for (const it of nextItems) clearMorphInline(it.el);
    for (const el of nextSvg.querySelectorAll<HTMLElement>('[data-kind="timeline-lit"]')) {
      clearMorphInline(el);
    }
    refit?.(nextSvg);
  } finally {
    if (myGen === morphGeneration) {
      host.style.overflow = prevHostOverflow;
      host.style.overflowX = prevHostOverflowX;
      host.style.overflowY = prevHostOverflowY;
      delete host.dataset.flowMorphing;
    }
  }
}

/** 串行 morph：新切换会 abort 当前展开，尽快让出给下一帧。 */
export type MorphFlowOptions = {
  /** 元素 FLIP 开播瞬间回调（布局已量完、next 已可见）— 用于与 morph 同拍开镜头 */
  onMorphPlay?: (svg: SVGSVGElement) => void;
};

export function morphFlowSvg(
  host: HTMLElement,
  nextSvg: SVGSVGElement,
  refit?: (svg: SVGSVGElement) => void,
  opts?: MorphFlowOptions,
): Promise<void> {
  const myGen = ++morphGeneration;
  activeRevealAbort?.abort();
  const interrupt = new AbortController();
  activeRevealAbort = interrupt;
  const run = () =>
    morphFlowSvgUnlocked(
      host,
      nextSvg,
      refit,
      myGen,
      interrupt.signal,
      opts?.onMorphPlay,
    );
  const p = morphChain.then(run, run);
  morphChain = p.catch(() => undefined);
  return p;
}
