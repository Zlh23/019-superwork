/**
 * 统一 Element 动画：只认 [data-element="1"]。
 * - 仍存在 → FLIP：按最终坐标/形状，从旧盒 invert 到新盒（位移+变形一次完成）
 * - 新生 → 自身中心 scale 0→1；env 内部件从中线 scale(0,1) 撑开
 * - 消失 → 默认 scale 1→0；env 内部件（除上下标签）左右压扁进中线 scale(0,1)
 *
 * 身份：结构件稳定语义 id；消息用 L3 messageMorphKeys；禁止按距离糊配对。
 * Domain lifeline 与 env-timeline 分属不同身份前缀，折叠时不互相 FLIP。
 */

import { stampAllElements } from "./scene/render/element";

const MORPH_MS = 320;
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
    const t = el.getAttribute("data-await-type") || "";
    return `await-bar|${actor || id.split("|")[0] || ""}|${t}`;
  }
  // lit 嵌在 lifeline 内，不再独立 morph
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

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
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
    easing: EASING,
    fill: "forwards",
  });
}

type Flip = { dx: number; dy: number; sx: number; sy: number };

function flipOf(prev: Box, next: Box): Flip {
  return {
    sx: next.w > 0.5 ? prev.w / next.w : 1,
    sy: next.h > 0.5 ? prev.h / next.h : 1,
    dx: prev.cx - next.cx,
    dy: prev.cy - next.cy,
  };
}

/** 旧盒 → 新盒的 invert 变换（画在最终元素上，播到 identity） */
function flipFrom(f: Flip): string {
  return `translate(${f.dx}px, ${f.dy}px) scale(${f.sx}, ${f.sy})`;
}

/** 文字反向缩放：框在 FLIP，字号视觉不变 */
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

/**
 * 收缩目标：带 data-env 的内部件（不含上下标签 / 中线本身）
 * → 合向该 env 中间那根 timeline。
 */
function collapseTargetX(
  leaving: MorphItem,
  nextItems: MorphItem[],
): number | null {
  const kind = leaving.el.getAttribute("data-kind") || "";
  if (isEnvLabelKind(kind) || kind === "env-timeline") return null;
  const env = leaving.el.getAttribute("data-env") || "";
  if (!env) return null;
  return envCenterX(env, nextItems);
}

function leaveTransform(
  leaving: MorphItem,
  nextItems: MorphItem[],
): string {
  const kind = leaving.el.getAttribute("data-kind") || "";
  // Domain 生命线离场：就地缩小淡出，禁止往中线挤（否则与新生 env-timeline 叠成「一份不动一份在动」）
  if (kind === "lifeline") {
    return "scale(0)";
  }
  const tx = collapseTargetX(leaving, nextItems);
  if (tx == null) return "scale(0)";
  const dx = tx - leaving.box.cx;
  // 框 / Domain 头脚：左右压扁进中线
  return `translate(${dx}px, 0px) scale(0, 1)`;
}

function enterTransform(
  entering: MorphItem,
  prevItems: MorphItem[],
): { from: string } {
  const kind = entering.el.getAttribute("data-kind") || "";
  // 展开时框从中线左右撑开
  if (kind === "env-frame") {
    return { from: "scale(0, 1)" };
  }
  if (kind === "env-timeline") {
    // 折叠中线：就地横向展开淡入
    return { from: "scale(0, 1)" };
  }
  if (isEnvLabelKind(kind)) {
    return { from: "scale(0)" };
  }
  // env 内部件从中线左右弹开
  const env = entering.el.getAttribute("data-env") || "";
  if (env) {
    const fromX = envCenterX(env, prevItems);
    if (fromX != null) {
      const dx = fromX - entering.box.cx;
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

function hideStayPrev(el: HTMLElement): void {
  // opacity 在部分 SVG 上不可靠；visibility 才能避免「旧中线影子」
  el.style.opacity = "0";
  el.style.visibility = "hidden";
}

async function morphFlowSvgUnlocked(
  host: HTMLElement,
  nextSvg: SVGSVGElement,
  refit: ((svg: SVGSVGElement) => void) | undefined,
  myGen: number,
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
    // 先冻住旧图再量盒，避免布局抖动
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

    if (myGen !== morphGeneration) {
      nextSvg.remove();
      return;
    }

    const nextItems = collectItems(nextSvg);
    const pairs = pairItems(prevItems, nextItems);
    const anims: Animation[] = [];

    // —— 第一遍：摆好初始态 ——
    for (const p of pairs) {
      if (p.prev && p.next) {
        // 仍存在：旧节点必须彻底藏住（双侧折叠时中线横移最容易露影）
        hideStayPrev(p.prev.el);
        const el = p.next.el;
        if (nearlySame(p.prev.box, p.next.box)) {
          el.style.opacity = "1";
          el.style.visibility = "";
          el.style.transform = "";
          continue;
        }
        const f = flipOf(p.prev.box, p.next.box);
        el.classList.add("flow-morph-ready");
        el.style.opacity = "1";
        el.style.visibility = "";
        el.style.transform = flipFrom(f);
        prepareTextCounter(el, f);
      } else if (p.next) {
        const el = p.next.el;
        const { from } = enterTransform(p.next, prevItems);
        el.classList.add("flow-morph-ready");
        el.style.transform = from;
        el.style.opacity = "0";
        el.style.visibility = "";
      } else if (p.prev) {
        const el = p.prev.el;
        el.classList.add("flow-morph-ready");
        el.style.transform = "translate(0px, 0px) scale(1)";
        el.style.opacity = "1";
        el.style.visibility = "";
      }
    }

    nextSvg.style.visibility = "visible";
    forceReflow(nextSvg);

    // —— 第二遍：播到终态 ——
    for (const p of pairs) {
      if (p.prev && p.next) {
        if (nearlySame(p.prev.box, p.next.box)) continue;
        const el = p.next.el;
        const f = flipOf(p.prev.box, p.next.box);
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
        const { from } = enterTransform(p.next, prevItems);
        forceReflow(el);
        const anim = animateTransform(el, from, "translate(0px, 0px) scale(1, 1)", {
          from: 0,
          to: 1,
        });
        if (anim) anims.push(anim);
        else {
          el.style.transition = `transform ${MORPH_MS}ms ${EASING}, opacity ${MORPH_MS}ms ${EASING}`;
          forceReflow(el);
          el.style.transform = "translate(0px, 0px) scale(1, 1)";
          el.style.opacity = "1";
        }
      } else if (p.prev) {
        const el = p.prev.el;
        const to = leaveTransform(p.prev, nextItems);
        forceReflow(el);
        const anim = animateTransform(
          el,
          "translate(0px, 0px) scale(1, 1)",
          to,
          { from: 1, to: 0 },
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
      await Promise.all(anims.map((a) => a.finished.catch(() => undefined)));
    } else {
      await wait(MORPH_MS + 20);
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

/** 串行 morph：双侧折叠时布局横移，重叠播放最容易留下中线影子 */
export function morphFlowSvg(
  host: HTMLElement,
  nextSvg: SVGSVGElement,
  refit?: (svg: SVGSVGElement) => void,
): Promise<void> {
  const myGen = ++morphGeneration;
  const run = () => morphFlowSvgUnlocked(host, nextSvg, refit, myGen);
  const p = morphChain.then(run, run);
  morphChain = p.catch(() => undefined);
  return p;
}
