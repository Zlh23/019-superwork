/**
 * 悬停 event 芯片（如 ClickStart）：按消息因果顺序播放光点。
 * 顺序示例：亮 start → 沿竖线下行 → 横移到 FrontNet → 亮 connect → 继续…
 * 同起点多出边则并行分叉。
 */

const NS = "http://www.w3.org/2000/svg";
const Y_EPS = 6;
const PX_PER_MS = 0.45;
const MIN_MS = 100;
const MAX_MS = 700;
const PULSE_MS = 90;
const SPARK_R = 4.5;

export type TourStep =
  | { kind: "pulse"; el: Element }
  | {
      kind: "move";
      x0: number;
      y0: number;
      x1: number;
      y1: number;
      color: string;
      /** 光点经过时一并发亮的文字/标签（消息、方法等） */
      litEls?: Element[];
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

type NoteHit = {
  el: Element;
  y: number;
  x: number;
  actorId: string;
  color: string;
};

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function pathIdFromMorph(morph: string): string {
  const parts = String(morph || "").split("\x1f");
  if (parts[0] === "m" && parts.length >= 3) return `${parts[1]}\x1f${parts[2]}`;
  return "";
}

function actorCenterX(svg: SVGSVGElement, actorId: string): number | null {
  const core = svg.querySelector(
    `[data-kind="lifeline"][data-actor="${CSS.escape(actorId)}"] [data-timeline-core="1"]`,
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
    `[data-kind="lifeline"][data-actor="${CSS.escape(actorId)}"] [data-kind="timeline-lit"]`,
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
      el.getAttribute("data-path-id") || pathIdFromMorph(morph) || "";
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
      !self && (kind === "return" || (!!line && line.getAttribute("stroke-dasharray") === "4 3" && kind !== "hop"));
    if (self || !Number.isFinite(y)) {
      const ring = el.querySelector("path, circle");
      try {
        const b = (ring || el).getBBox();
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

function collectMethodNotes(svg: SVGSVGElement): NoteHit[] {
  const out: NoteHit[] = [];
  for (const el of svg.querySelectorAll<SVGGElement>(
    '[data-kind="note"][data-note-role="method"]',
  )) {
    const actorId = el.getAttribute("data-actor") || "";
    if (!actorId) continue;
    const rect = el.querySelector("rect");
    if (!rect) continue;
    const x = parseFloat(rect.getAttribute("x") || "");
    const y = parseFloat(rect.getAttribute("y") || "");
    const w = parseFloat(rect.getAttribute("width") || "");
    const h = parseFloat(rect.getAttribute("height") || "");
    if (![x, y, w, h].every(Number.isFinite)) continue;
    out.push({
      el,
      y: y + h / 2,
      x: x + w / 2,
      actorId,
      color: rect.getAttribute("stroke") || actorColor(svg, actorId),
    });
  }
  return out;
}

/** 芯片 → 种子路径（本 event） */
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
    // tab id 即 Start|Client.ClickStart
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
export function hopTypesFromLabel(label: string): string[] {
  const out: string[] = [];
  const re = /\{\{\s*([A-Za-z_][\w]*)\s*\}\}|«\s*([A-Za-z_][\w]*)\s*»/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(String(label || "")))) {
    out.push(m[1] || m[2]);
  }
  return out;
}

/**
 * 种子路径 + 同 stage 内经 hop Type 串起的对端路径（ClickStart → Http.In.Connect）。
 * 按路径内最早消息 Y 排序，供顺序扫完全程。
 */
export function expandCausalPathIds(
  seedPathIds: string[],
  allPathIds: string[],
  msgs: Array<{ pathId: string; y: number; el: Element }>,
): string[] {
  if (!seedPathIds.length) return [];
  const related = new Set(seedPathIds);
  const queue = [...seedPathIds];
  while (queue.length) {
    const cur = queue.pop()!;
    const [stage] = cur.split("\x1f");
    const types = new Set<string>();
    for (const m of msgs) {
      if (m.pathId !== cur) continue;
      const kind = m.el.getAttribute("data-message-kind") || "";
      if (kind !== "hop") continue;
      const label =
        m.el.querySelector("text")?.textContent ||
        m.el.getAttribute("data-label") ||
        "";
      for (const t of hopTypesFromLabel(label)) types.add(t);
      // morph 里也常带 {{Type}}
      const morph = m.el.getAttribute("data-morph-base") || "";
      for (const t of hopTypesFromLabel(morph)) types.add(t);
    }
    if (!types.size) continue;
    for (const pid of allPathIds) {
      if (related.has(pid)) continue;
      const [st, ek = ""] = pid.split("\x1f");
      if (st !== stage) continue;
      for (const t of types) {
        if (
          ek.includes(`Http.In.${t}`) ||
          ek.endsWith(`.${t}`) ||
          ek.includes(`.${t}`)
        ) {
          related.add(pid);
          queue.push(pid);
          break;
        }
      }
    }
  }

  const minY = (pid: string) => {
    let y = Infinity;
    for (const m of msgs) {
      if (m.pathId === pid && m.y < y) y = m.y;
    }
    return y;
  };
  return [...related].sort((a, b) => minY(a) - minY(b));
}

function nearestMethod(
  notes: NoteHit[],
  actorId: string,
  y: number,
  used: Set<Element>,
): NoteHit | null {
  let best: NoteHit | null = null;
  let bestD = 56;
  for (const n of notes) {
    if (n.actorId !== actorId || used.has(n.el)) continue;
    const d = Math.abs(n.y - y);
    if (d < bestD) {
      bestD = d;
      best = n;
    }
  }
  return best;
}

/** 方法体顶层出边 = 该方法发出的每条非回程出边（兄弟可并行分叉） */
export function topLevelOutbounds(
  msgs: MsgHit[],
  fromActor: string,
  afterY: number,
): MsgHit[] {
  return msgs
    .filter(
      (m) =>
        m.y > afterY + 0.5 &&
        m.fromId === fromActor &&
        !m.self &&
        !m.isReturn,
    )
    .sort((a, b) => a.y - b.y);
}

function appendOutboundLeg(
  svg: SVGSVGElement,
  steps: TourStep[],
  cur: { x: number; y: number; actorId: string },
  m: MsgHit,
  notes: NoteHit[],
  pulsed: Set<Element>,
): { x: number; y: number; actorId: string } {
  const fromX = actorCenterX(svg, m.fromId) ?? m.x1;
  const toX = actorCenterX(svg, m.toId) ?? m.x2;
  const color = m.color || actorColor(svg, m.fromId);
  const msgLit = collectLitTargets(m.el);
  if (cur.actorId === m.fromId && Math.abs(m.y - cur.y) >= 3) {
    steps.push({
      kind: "move",
      x0: fromX,
      y0: cur.y,
      x1: fromX,
      y1: m.y,
      color,
    });
  }
  if (Math.abs(toX - fromX) >= 3) {
    steps.push({
      kind: "move",
      x0: fromX,
      y0: m.y,
      x1: toX,
      y1: m.y,
      color,
      litEls: msgLit,
    });
  } else if (msgLit.length) {
    // 自环/极短横：仍闪一下消息字
    steps.push({ kind: "pulse", el: m.el });
  }
  const hit = nearestMethod(notes, m.toId, m.y, pulsed);
  if (hit) {
    steps.push({ kind: "pulse", el: hit.el });
    pulsed.add(hit.el);
    return { x: toX, y: hit.y, actorId: m.toId };
  }
  return { x: toX, y: m.y, actorId: m.toId };
}

/** 从 note/message 组收集可发亮的 text / 自身 */
function collectLitTargets(root: Element): Element[] {
  const out: Element[] = [root];
  for (const t of root.querySelectorAll("text")) out.push(t);
  return out;
}

function setLit(els: Element[] | undefined, on: boolean): void {
  if (!els?.length) return;
  for (const el of els) {
    if (on) {
      el.classList.add("flow-text-lit");
      const color = resolveLitColor(el);
      (el as HTMLElement).style.filter =
        `brightness(1.25) drop-shadow(0 0 2px ${color}) drop-shadow(0 0 7px ${color})`;
      if (el.tagName.toLowerCase() === "text") {
        (el as HTMLElement).style.fontWeight = "700";
      }
      for (const t of el.querySelectorAll("text")) {
        (t as HTMLElement).style.filter =
          `brightness(1.25) drop-shadow(0 0 2px ${color}) drop-shadow(0 0 7px ${color})`;
        (t as HTMLElement).style.fontWeight = "700";
      }
    } else {
      el.classList.remove("flow-text-lit");
      (el as HTMLElement).style.filter = "";
      (el as HTMLElement).style.fontWeight = "";
      for (const t of el.querySelectorAll("text")) {
        (t as HTMLElement).style.filter = "";
        (t as HTMLElement).style.fontWeight = "";
      }
    }
  }
}

function resolveLitColor(el: Element): string {
  if (el.tagName.toLowerCase() === "text") {
    const f = el.getAttribute("fill");
    if (f && f !== "none") return f;
  }
  const text = el.querySelector("text");
  const tf = text?.getAttribute("fill");
  if (tf && tf !== "none") return tf;
  const rect = el.querySelector("rect");
  const stroke = rect?.getAttribute("stroke");
  if (stroke && stroke !== "none") return stroke;
  return "#e8eaed";
}

/** 一条出边之后：跟到回程（若有），不含后续兄弟出边 */
function buildBranchAfterOutbound(
  svg: SVGSVGElement,
  msgs: MsgHit[],
  notes: NoteHit[],
  root: { x: number; y: number; actorId: string },
  outbound: MsgHit,
  pulsed: Set<Element>,
): TourStep[] {
  const steps: TourStep[] = [];
  let cur = appendOutboundLeg(svg, steps, root, outbound, notes, pulsed);

  const kind = outbound.el.getAttribute("data-message-kind") || "";
  if (kind === "hop") {
    // hop 到达后继续：接收方下一条出边（FrontNet-->>Client Profile）
    const rest = msgs
      .filter(
        (m) =>
          m.y > outbound.y + 0.5 &&
          m.fromId === outbound.toId &&
          !m.self,
      )
      .sort((a, b) => a.y - b.y);
    for (const m of rest) {
      cur = appendOutboundLeg(svg, steps, cur, m, notes, pulsed);
      // 交付一条即可（回程给 await 方）
      break;
    }
    return steps;
  }

  // 跟随嵌套直到回到调用方
  const rest = msgs
    .filter((m) => m.y > outbound.y + 0.5)
    .sort((a, b) => a.y - b.y);
  let depth = 1;
  for (const m of rest) {
    if (m.isReturn && m.toId === root.actorId && m.fromId === outbound.toId) {
      const fromX = actorCenterX(svg, m.fromId) ?? m.x1;
      const toX = actorCenterX(svg, m.toId) ?? m.x2;
      const color = m.color || actorColor(svg, m.fromId);
      const msgLit = collectLitTargets(m.el);
      if (cur.actorId === m.fromId && Math.abs(m.y - cur.y) >= 3) {
        steps.push({
          kind: "move",
          x0: fromX,
          y0: cur.y,
          x1: fromX,
          y1: m.y,
          color,
        });
      }
      if (Math.abs(toX - fromX) >= 3) {
        steps.push({
          kind: "move",
          x0: fromX,
          y0: m.y,
          x1: toX,
          y1: m.y,
          color,
          litEls: msgLit,
        });
      }
      depth = 0;
      break;
    }
    if (depth <= 0) break;
    // 被调方上的继续活动：若仍在 outbound.toId 上竖着走
    if (m.fromId === outbound.toId && !m.isReturn && cur.actorId === outbound.toId) {
      cur = appendOutboundLeg(svg, steps, cur, m, notes, pulsed);
      if ((m.el.getAttribute("data-message-kind") || "") !== "hop") depth += 1;
    } else if (m.isReturn && m.toId === outbound.toId) {
      depth = Math.max(1, depth - 1);
      const fromX = actorCenterX(svg, m.fromId) ?? m.x1;
      const toX = actorCenterX(svg, m.toId) ?? m.x2;
      const color = m.color || actorColor(svg, m.fromId);
      if (Math.abs(toX - fromX) >= 3) {
        steps.push({
          kind: "move",
          x0: fromX,
          y0: m.y,
          x1: toX,
          y1: m.y,
          color,
          litEls: collectLitTargets(m.el),
        });
      }
      cur = { x: toX, y: m.y, actorId: m.toId };
    }
  }
  return steps;
}

/**
 * 为一条因果路径生成游览步骤：亮标记 → 竖走 → 横走 → 亮对端…
 * 方法体多条顶层出边 → fork 并行分支（如 onConnect → connect | send）。
 */
export function buildTourSteps(
  svg: SVGSVGElement,
  pathId: string,
): TourStep[] {
  const msgs = collectMessages(svg)
    .filter((m) => m.pathId === pathId)
    .sort((a, b) => a.y - b.y);
  if (!msgs.length) return [];

  const actors = new Set<string>();
  for (const m of msgs) {
    actors.add(m.fromId);
    actors.add(m.toId);
  }
  const yMin = msgs[0].y;
  const yMax = msgs[msgs.length - 1].y;
  const notes = collectMethodNotes(svg).filter(
    (n) =>
      actors.has(n.actorId) && n.y >= yMin - 80 && n.y <= yMax + 40,
  );

  // 入口方法块：最早的、在某条出边之前的 method
  let entry: NoteHit | null = null;
  for (const n of notes) {
    const firstOut = msgs.find(
      (m) => m.fromId === n.actorId && !m.self && !m.isReturn && m.y + 2 >= n.y,
    );
    if (firstOut && n.y <= firstOut.y + 10) {
      if (!entry || n.y < entry.y) entry = n;
    }
  }

  const steps: TourStep[] = [];
  const pulsed = new Set<Element>();
  let rootCur: { x: number; y: number; actorId: string } | null = null;

  if (entry) {
    const ax = actorCenterX(svg, entry.actorId) ?? entry.x;
    steps.push({ kind: "pulse", el: entry.el });
    pulsed.add(entry.el);
    rootCur = { x: ax, y: entry.y, actorId: entry.actorId };

    const tops = topLevelOutbounds(msgs, entry.actorId, entry.y);
    if (tops.length >= 2) {
      // 每条出边一条独立分支；播放时 Promise.all 同时分叉
      const branches = tops.map((out) =>
        buildBranchAfterOutbound(svg, msgs, notes, rootCur!, out, new Set(pulsed)),
      );
      steps.push({ kind: "fork", branches });
      return steps;
    }
    if (tops.length === 1) {
      steps.push(
        ...buildBranchAfterOutbound(
          svg,
          msgs,
          notes,
          rootCur,
          tops[0],
          pulsed,
        ),
      );
      return steps;
    }
  }

  // 无入口方法：退回按消息线性走
  let cur = rootCur;
  for (const m of msgs) {
    if (m.self || m.isReturn) {
      if (m.isReturn && cur) {
        const fromX = actorCenterX(svg, m.fromId) ?? m.x1;
        const toX = actorCenterX(svg, m.toId) ?? m.x2;
        const color = m.color || actorColor(svg, m.fromId);
        if (cur.actorId === m.fromId && Math.abs(m.y - cur.y) >= 3) {
          steps.push({
            kind: "move",
            x0: fromX,
            y0: cur.y,
            x1: fromX,
            y1: m.y,
            color,
          });
        }
        if (Math.abs(toX - fromX) >= 3) {
          steps.push({
            kind: "move",
            x0: fromX,
            y0: m.y,
            x1: toX,
            y1: m.y,
            color,
          });
        }
        cur = { x: toX, y: m.y, actorId: m.toId };
      }
      continue;
    }
    if (!cur) {
      const fromX = actorCenterX(svg, m.fromId) ?? m.x1;
      cur = { x: fromX, y: m.y - 18, actorId: m.fromId };
    }
    cur = appendOutboundLeg(svg, steps, cur, m, notes, pulsed);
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
  for (const el of [
    ...svg.querySelectorAll(".flow-mark-pulse, .flow-text-lit"),
  ]) {
    el.classList.remove("flow-mark-pulse", "flow-text-lit");
    (el as HTMLElement).style.filter = "";
    (el as HTMLElement).style.fontWeight = "";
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
  const targets = collectLitTargets(el);
  el.classList.remove("flow-mark-pulse");
  void (el as HTMLElement).getBoundingClientRect?.();
  el.classList.add("flow-mark-pulse");
  setLit(targets, true);
  await wait(PULSE_MS, signal);
  el.classList.remove("flow-mark-pulse");
  setLit(targets, false);
}

function animateMove(
  layer: SVGGElement,
  step: Extract<TourStep, { kind: "move" }>,
  signal: AbortSignal,
): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    const g = document.createElementNS(NS, "g");
    g.setAttribute("class", "flow-spark");
    const glow = document.createElementNS(NS, "circle");
    glow.setAttribute("class", "flow-spark-glow");
    glow.setAttribute("r", String(SPARK_R * 2.2));
    glow.setAttribute("cx", "0");
    glow.setAttribute("cy", "0");
    glow.setAttribute("fill", step.color);
    glow.setAttribute("opacity", "0.45");
    const core = document.createElementNS(NS, "circle");
    core.setAttribute("r", String(SPARK_R));
    core.setAttribute("cx", "0");
    core.setAttribute("cy", "0");
    core.setAttribute("fill", "#ffffff");
    core.setAttribute("stroke", step.color);
    core.setAttribute("stroke-width", "1.5");
    g.appendChild(glow);
    g.appendChild(core);
    layer.appendChild(g);

    setLit(step.litEls, true);

    const dist = Math.hypot(step.x1 - step.x0, step.y1 - step.y0);
    const ms = durationFor(dist);
    const t0 = performance.now();
    g.setAttribute("transform", `translate(${step.x0} ${step.y0})`);

    let raf = 0;
    const finish = () => {
      if (raf) cancelAnimationFrame(raf);
      setLit(step.litEls, false);
      g.remove();
      resolve();
    };
    signal.addEventListener("abort", finish, { once: true });

    const tick = (now: number) => {
      if (signal.aborted) return;
      const u = Math.min(1, (now - t0) / ms);
      const x = step.x0 + (step.x1 - step.x0) * u;
      const y = step.y0 + (step.y1 - step.y0) * u;
      g.setAttribute("transform", `translate(${x} ${y})`);
      g.setAttribute("opacity", u < 0.06 || u > 0.94 ? "0.35" : "1");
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
): Promise<void> {
  for (const step of steps) {
    if (signal.aborted) return;
    if (step.kind === "pulse") await pulseMark(step.el, signal);
    else if (step.kind === "fork") {
      // 同时分出多光点（各分支独立 playSteps，互不等待）
      await Promise.all(
        step.branches.map((br) => playSteps(layer, br, signal)),
      );
    } else await animateMove(layer, step, signal);
  }
}
export async function playEventTour(
  svg: SVGSVGElement,
  pathIds: string[],
  signal: AbortSignal,
): Promise<void> {
  if (prefersReducedMotion() || !pathIds.length) return;
  const layer = ensureSparkLayer(svg);

  while (!signal.aborted) {
    clearSparks(svg);
    // 因果链顺序播放（ClickStart → 对端 Connect），不要并行抢戏
    for (const pathId of pathIds) {
      if (signal.aborted) break;
      const steps = buildTourSteps(svg, pathId);
      if (!steps.length) continue;
      await playSteps(layer, steps, signal);
    }
    if (signal.aborted) break;
    await wait(300, signal);
  }
  clearSparks(svg);
}

/** 绑定 event 芯片悬停 → 光点游览（含 hop 串起的对端路径） */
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

    const msgs = collectMessages(svg);
    const allPathIds = [...new Set(msgs.map((m) => m.pathId).filter(Boolean))];
    const seeds = pathIdsForEventChip(chip, allPathIds);
    const pathIds = expandCausalPathIds(seeds, allPathIds, msgs);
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

// 兼容旧单测导出名（树工具已不再用于播放）
export type LitEdge = {
  key: string;
  pathId: string;
  seq: number;
  actorId: string;
  x: number;
  y0: number;
  y1: number;
  color: string;
};

export function rootsOf(edges: LitEdge[]): LitEdge[] {
  return edges.filter(
    (e) =>
      !edges.some((o) => o.key !== e.key && Math.abs(o.y1 - e.y0) < Y_EPS),
  );
}

export function childrenOf(parent: LitEdge, edges: LitEdge[]): LitEdge[] {
  return edges
    .filter(
      (e) => e.key !== parent.key && Math.abs(e.y0 - parent.y1) < Y_EPS,
    )
    .sort((a, b) => a.seq - b.seq || a.x - b.x);
}
