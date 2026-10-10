/**
 * Stage 网图：Stage 为方框；左侧 in、右侧 out；边接到目标入口。
 * out 来自 IR（可由 Domain `=> Stage` 推导）；图上不画 case 原因。
 * 节点位置与边路由由 ELK（Eclipse Layout Kernel）自动排版。
 */

import ELK from "elkjs/lib/elk.bundled.js";

export type StageMapTab = { id: string; label: string };
export type StageMapTabGroup = {
  stage: string;
  tabs?: StageMapTab[];
};

type FlowBlockLike = {
  label?: string;
  children?: FlowNodeLike[];
  inputs?: Array<{ domain?: string; interface?: string; kind?: "scope" | "in" }>;
  outputs?: Array<{
    domain?: string;
    interface?: string;
    condition?: string;
    switchExpression?: string;
  }>;
};
type FlowNodeLike = {
  kind?: string;
  event?: string;
  domain?: string;
  module?: string;
  interface?: string;
  label?: string;
  _stageJump?: boolean;
  _stageRole?: string;
  children?: FlowNodeLike[];
  arms?: Array<{ children?: FlowNodeLike[] }>;
};

/** Event 接口：只属于接收 Stage（in） */
export type StageMapPort = {
  rootKind?: "scope" | "in";
  id: string;
  stage: string;
  eventLabel: string;
  cx: number;
  cy: number;
  tabId?: string;
};

/** 源 Stage 右侧出口（发出的目标入口名；condition 仅供对齐，不渲染） */
export type StageMapExit = {
  id: string;
  stage: string;
  emitsEvent: string;
  condition?: string;
  switchExpression?: string;
  cx: number;
  cy: number;
};

export type StageMapBox = {
  stage: string;
  events: string[];
  x: number;
  y: number;
  w: number;
  h: number;
};

export type StageMapEdge = {
  fromId: string;
  toPortId: string;
  eventLabel: string;
  /** 拓扑用；StageMap 不渲染 case 文案 */
  condition?: string;
  targetStage: string;
  tabId?: string;
  points: Array<{ x: number; y: number }>;
};

/** 多条边汇入同一 Event 口时，共享折线起点的方向标记 */
export type StageMapMergeArrow = {
  x: number;
  y: number;
  toX: number;
  toY: number;
  toPortId: string;
};

export type StageMapLayout = {
  boxes: StageMapBox[];
  ports: StageMapPort[];
  exits: StageMapExit[];
  edges: StageMapEdge[];
  mergeArrows: StageMapMergeArrow[];
  start: { cx: number; cy: number } | null;
  width: number;
  height: number;
};

const BOX_MIN_W = 128;
const BOX_PAD_X = 16;
const TITLE_H = 28;
const PORT_GAP = 28;
const PORT_R = 7;
/** 与 in 同大：框内孔 + 旁侧文案 */
const EXIT_R = 7;
/** entry 空心圆半径（需容纳 “entry” 字样） */
const START_R = 22;
const MARGIN = 24;
const CHAR_W = 8;
const PORT_SIZE = 8;
const LABEL_GAP = 4;

const elk = new ELK();

function entryTabForStage(
  tabGroups: StageMapTabGroup[],
  stage: string,
): StageMapTab | null {
  const group = tabGroups.find(
    (g) => g.stage === stage && (g.tabs?.length || 0) > 0,
  );
  return group?.tabs?.[0] || null;
}

function shortEvent(name: string): string {
  const ev = String(name || "").trim();
  if (!ev) return "";
  return ev.includes(".") ? ev.slice(ev.lastIndexOf(".") + 1) : ev;
}

function stageNodeId(stage: string): string {
  return "S_" + stage.replace(/[^\w\u4e00-\u9fff]/g, "_");
}

function portId(stage: string, eventLabel: string): string {
  const lab = eventLabel || "_empty";
  return `P_in_${stageNodeId(stage)}_${lab.replace(/[^\w\u4e00-\u9fff]/g, "_")}`;
}

function exitId(stage: string, eventLabel: string, condition = ""): string {
  return `X_${stageNodeId(stage)}_${eventLabel.replace(/[^\w\u4e00-\u9fff]/g, "_")}_${condition.replace(/[^\w\u4e00-\u9fff]/g, "_")}`;
}

type StageOut = {
  eventLabel: string;
  condition: string;
  switchExpression: string;
};

/** 优先读 Stage 声明的 inputs / outputs；并列 out = 分支选择 */
function collectStageIO(blocks: FlowBlockLike[] | undefined): {
  ins: Map<string, string[]>;
  outs: Map<string, StageOut[]>;
} {
  const ins = new Map<string, string[]>();
  const outs = new Map<string, StageOut[]>();

  for (const block of blocks || []) {
    const stage = String(block.label || "").trim();
    if (!stage) continue;

    const inList: string[] = [];
    for (const o of block.inputs || []) {
      const lab = shortEvent(String(o.interface || ""));
      if (lab && !inList.includes(lab)) inList.push(lab);
    }
    if (!inList.length) {
      // 兼容旧顶层 Call
      for (const node of block.children || []) {
        if (node.kind === "call" && node.interface && node._stageRole !== "out") {
          const lab = shortEvent(String(node.interface));
          if (lab && !inList.includes(lab)) inList.push(lab);
        }
      }
    }
    // 无 in 时仍留空 input 孔（Start 可接入）
    if (!inList.length) inList.push("");

    const outList: StageOut[] = [];
    for (const o of block.outputs || []) {
      const lab = shortEvent(String(o.interface || ""));
      const condition = String(o.condition || "").trim();
      const switchExpression = String(o.switchExpression || "").trim();
      if (lab && !outList.some((item) => item.eventLabel === lab && item.condition === condition)) {
        outList.push({ eventLabel: lab, condition, switchExpression });
      }
    }

    ins.set(stage, inList);
    outs.set(stage, outList);
  }
  return { ins, outs };
}

function tabFor(
  tabGroups: StageMapTabGroup[],
  stage: string,
  eventLabel: string,
) {
  return (
    (tabGroups.find((g) => g.stage === stage)?.tabs || []).find(
      (t) => t.label === eventLabel,
    ) || entryTabForStage(tabGroups, stage)
  );
}

function labelTextW(label: string): number {
  return Math.max(8, (label || "·").length * CHAR_W * 0.72);
}

function estimateBoxSize(stage: string, events: string[], exitLabels: string[]) {
  const rows = Math.max(events.length, exitLabels.length, 1);
  const maxInW = Math.max(0, ...events.map((s) => labelTextW(s)));
  const maxOutW = Math.max(0, ...exitLabels.map((s) => labelTextW(s)));
  const titleW = stage.length * CHAR_W;
  const leftCol = PORT_R * 2 + LABEL_GAP + maxInW + 8;
  const rightCol = maxOutW + LABEL_GAP + EXIT_R * 2 + 8;
  const w = Math.max(
    BOX_MIN_W,
    titleW + BOX_PAD_X * 2,
    leftCol + rightCol + BOX_PAD_X * 2 + 16,
  );
  const h = Math.max(TITLE_H + 36, TITLE_H + 16 + rows * PORT_GAP);
  return { w, h };
}

function ownerOfEvent(
  stageIns: Map<string, string[]>,
  stages: string[],
  eventLabel: string,
): string | null {
  for (const stage of stages) {
    if ((stageIns.get(stage) || []).includes(eventLabel)) return stage;
  }
  return null;
}

type Link = {
  /** null 是虚拟 entry；字符串永远是真实 Stage 名。 */
  fromStage: string | null;
  toStage: string;
  eventLabel: string;
  condition: string;
  switchExpression: string;
  edgeId: string;
};

const ENTRY_NODE_ID = "__stage_map_entry__";

type Topology = {
  stages: string[];
  stageIns: Map<string, string[]>;
  exitsByStage: Map<string, string[]>;
  stageOuts: Map<string, StageOut[]>;
  links: Link[];
  sizes: Map<string, { w: number; h: number }>;
  tabGroups: StageMapTabGroup[];
};

function buildTopology(
  stages: string[],
  tabGroups: StageMapTabGroup[],
  blocks?: FlowBlockLike[],
): Topology {
  const { ins, outs } = collectStageIO(blocks);
  const hasAnyOut = [...outs.values()].some((xs) => xs.length > 0);

  const stageIns = new Map<string, string[]>();
  const stageOuts = new Map<string, StageOut[]>();
  for (const stage of stages) {
    const inList = (ins.get(stage) || []).slice();
    const outList = (outs.get(stage) || []).slice();
    if (!hasAnyOut) {
      const tab = entryTabForStage(tabGroups, stage);
      const lab = tab?.label || stage;
      if (!inList.includes(lab)) inList.push(lab);
    } else if (!inList.length) {
      const tabs = tabGroups.find((g) => g.stage === stage)?.tabs || [];
      for (const t of tabs) {
        if (t.label && !inList.includes(t.label)) inList.push(t.label);
      }
    }
    stageIns.set(stage, inList);
    stageOuts.set(stage, outList);
  }

  const links: Link[] = [];
  const seen = new Set<string>();
  const addLink = (
    fromStage: string | null,
    toStage: string,
    eventLabel: string,
    condition = "",
    switchExpression = "",
  ) => {
    if (!eventLabel || !toStage) return;
    const key = `${fromStage}|${eventLabel}|${toStage}|${condition}`;
    if (seen.has(key)) return;
    seen.add(key);
    links.push({
      fromStage,
      toStage,
      eventLabel,
      condition,
      switchExpression,
      edgeId: `E_${seen.size}_${key.replace(/[^\w\u4e00-\u9fff]/g, "_")}`,
    });
  };

  if (hasAnyOut) {
    for (const from of stages) {
      for (const output of stageOuts.get(from) || []) {
        const to = ownerOfEvent(stageIns, stages, output.eventLabel);
        if (!to) continue;
        addLink(from, to, output.eventLabel, output.condition, output.switchExpression);
      }
    }
    const first = stages[0];
    if (first) {
      const firstIns = stageIns.get(first) || [];
      if (firstIns.length) {
        for (const x of firstIns) addLink(null, first, x);
      } else {
        addLink(null, first, "");
      }
    }
  } else {
    let prev: string | null = null;
    for (const stage of stages) {
      const inList = stageIns.get(stage) || [];
      const lab = inList[0] || stage;
      addLink(prev, stage, lab);
      prev = stage;
    }
  }

  const exitsByStage = new Map<string, string[]>();
  for (const stage of stages) {
    // 卡片右侧：声明的 out；线性回退时再并入边所需出口锚点
    const list = (stageOuts.get(stage) || []).map((item) => item.eventLabel);
    exitsByStage.set(stage, list);
  }
  for (const link of links) {
    if (link.fromStage === null) continue;
    const list = exitsByStage.get(link.fromStage) || [];
    if (!list.includes(link.eventLabel)) list.push(link.eventLabel);
    exitsByStage.set(link.fromStage, list);
  }

  const sizes = new Map(
    stages.map((s) => [
      s,
      estimateBoxSize(
        s,
        stageIns.get(s) || [],
        exitsByStage.get(s) || [],
      ),
    ]),
  );

  return { stages, stageIns, exitsByStage, stageOuts, links, sizes, tabGroups };
}

type ElkPort = {
  id: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
};
type ElkNode = {
  id: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  ports?: ElkPort[];
};
type ElkSection = {
  startPoint?: { x: number; y: number };
  endPoint?: { x: number; y: number };
  bendPoints?: Array<{ x: number; y: number }>;
};
type ElkEdge = {
  id: string;
  sections?: ElkSection[];
};

function portCenter(
  node: ElkNode,
  port: ElkPort,
): { cx: number; cy: number } {
  const nx = node.x || 0;
  const ny = node.y || 0;
  const pw = port.width || PORT_SIZE;
  const ph = port.height || PORT_SIZE;
  return {
    cx: nx + (port.x || 0) + pw / 2,
    cy: ny + (port.y || 0) + ph / 2,
  };
}

/** ELK 默认孔心在边线上；内收后圆点完全落在 Stage 框内 */
function insetPortCenter(
  node: ElkNode,
  side: "WEST" | "EAST",
  cy: number,
  r: number,
): { cx: number; cy: number } {
  const nx = node.x || 0;
  const ny = node.y || 0;
  const nw = node.width || 0;
  const nh = node.height || 0;
  const pad = r + 2;
  const minY = ny + TITLE_H + pad;
  const maxY = ny + nh - pad;
  const y = Math.max(minY, Math.min(maxY, cy));
  if (side === "WEST") return { cx: nx + pad, cy: y };
  return { cx: nx + nw - pad, cy: y };
}

function edgePoints(edge: ElkEdge): Array<{ x: number; y: number }> {
  const sec = edge.sections?.[0];
  if (!sec?.startPoint || !sec?.endPoint) return [];
  return [
    sec.startPoint,
    ...(sec.bendPoints || []),
    sec.endPoint,
  ];
}

function samePoint(
  a: { x: number; y: number },
  b: { x: number; y: number },
  eps = 0.75,
): boolean {
  return Math.abs(a.x - b.x) <= eps && Math.abs(a.y - b.y) <= eps;
}

function pointOnSegment(
  p: { x: number; y: number },
  a: { x: number; y: number },
  b: { x: number; y: number },
  eps = 1.5,
): boolean {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  if (len2 < 1e-6) return samePoint(p, a, eps);
  let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2;
  if (t < -0.02 || t > 1.02) return false;
  t = Math.max(0, Math.min(1, t));
  return samePoint(p, { x: a.x + t * dx, y: a.y + t * dy }, eps);
}

function edgeContainsPoint(
  edge: StageMapEdge,
  p: { x: number; y: number },
  eps = 1.5,
): boolean {
  const pts = edge.points;
  for (let i = 0; i < pts.length - 1; i++) {
    if (pointOnSegment(p, pts[i], pts[i + 1], eps)) return true;
  }
  return false;
}

function towardPortFrom(
  edge: StageMapEdge,
  junction: { x: number; y: number },
): { x: number; y: number } | null {
  const pts = edge.points;
  for (let i = 0; i < pts.length - 1; i++) {
    if (!pointOnSegment(junction, pts[i], pts[i + 1], 1.5)) continue;
    // 汇合点正好是本段终点 → 取再下一个点（朝向 port）
    if (samePoint(junction, pts[i + 1], 1.5)) {
      return i + 2 < pts.length ? pts[i + 2] : null;
    }
    return pts[i + 1];
  }
  return null;
}

/**
 * 多条边进入同一 Event 口时，在汇合点标方向（指向口）。
 * 1) 折线顶点公共后缀（≥2 点）
 * 2) 一边的折点落在另一边线段上（如 Start 直达与回边在途中汇合）
 */
export function findMergeArrows(
  edges: StageMapEdge[],
): StageMapMergeArrow[] {
  const byPort = new Map<string, StageMapEdge[]>();
  for (const e of edges) {
    if (e.points.length < 2) continue;
    const list = byPort.get(e.toPortId) || [];
    list.push(e);
    byPort.set(e.toPortId, list);
  }
  const out: StageMapMergeArrow[] = [];
  const seen = new Set<string>();

  const push = (
    toPortId: string,
    junction: { x: number; y: number },
    toward: { x: number; y: number },
  ) => {
    if (samePoint(junction, toward, 0.5)) return;
    const key = `${toPortId}:${junction.x.toFixed(1)},${junction.y.toFixed(1)}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({
      x: junction.x,
      y: junction.y,
      toX: toward.x,
      toY: toward.y,
      toPortId,
    });
  };

  for (const [toPortId, group] of byPort) {
    if (group.length < 2) continue;

    // (1) 公共后缀
    const revs = group.map((e) => [...e.points].reverse());
    let suffix = 0;
    outer: while (true) {
      const ref = revs[0][suffix];
      if (!ref) break;
      for (let i = 1; i < revs.length; i++) {
        const p = revs[i][suffix];
        if (!p || !samePoint(p, ref)) break outer;
      }
      suffix++;
    }
    if (suffix >= 2) {
      push(toPortId, revs[0][suffix - 1], revs[0][suffix - 2]);
    }

    // (2) 折点落在另一边线段上（不含终点口）
    for (let i = 0; i < group.length; i++) {
      const e = group[i];
      for (let k = 0; k < e.points.length - 1; k++) {
        const p = e.points[k];
        for (let j = 0; j < group.length; j++) {
          if (i === j) continue;
          const other = group[j];
          // p 必须在 other 的某段上，且不是 other 的起点独占（避免源点误判）
          if (!edgeContainsPoint(other, p, 1.5)) continue;
          // 跳过：p 只是 other 的端点且两端边都只在终点相遇的情况已由 (1) 覆盖；
          // 要求 p 不是双方共同的终点
          const port = e.points[e.points.length - 1];
          if (samePoint(p, port, 1.5)) continue;
          const toward = towardPortFrom(e, p) || towardPortFrom(other, p);
          if (!toward) continue;
          push(toPortId, p, toward);
        }
      }
    }
  }
  return out;
}

/** Control 左右 IO 栏上→下顺序；有则覆盖该 Stage 的声明序 */
export type ControlPortOrder = {
  stage: string;
  inputs: string[];
  outputs: Array<{ eventLabel: string; condition: string }>;
};

/**
 * 用 ELK 自动排版 Stage / 入口 / 出口 / 正交边。
 * 图上暴露 in/out；不渲染 case 原因。port 序优先 Control 栏。
 */
export async function buildStageMapLayout(
  stages: string[],
  tabGroups: StageMapTabGroup[],
  blocks?: FlowBlockLike[],
  controlOrder?: ControlPortOrder | null,
): Promise<StageMapLayout> {
  const empty: StageMapLayout = {
    boxes: [],
    ports: [],
    exits: [],
    edges: [],
    mergeArrows: [],
    start: null,
    width: 0,
    height: 0,
  };
  if (!stages.length) return empty;

  const topo = buildTopology(stages, tabGroups, blocks);
  if (controlOrder?.stage && stages.includes(controlOrder.stage)) {
    const ins = controlOrder.inputs
      .map((x) => shortEvent(x))
      .filter((x, i, arr) => arr.indexOf(x) === i);
    if (ins.length) topo.stageIns.set(controlOrder.stage, ins);
    const outs = controlOrder.outputs
      .map((o) => ({
        eventLabel: shortEvent(o.eventLabel),
        condition: String(o.condition || "").trim(),
        switchExpression: "",
      }))
      .filter((o) => o.eventLabel);
    if (outs.length) {
      topo.stageOuts.set(controlOrder.stage, outs);
      topo.exitsByStage.set(
        controlOrder.stage,
        outs.map((o) => o.eventLabel),
      );
    }
    topo.sizes.set(
      controlOrder.stage,
      estimateBoxSize(
        controlOrder.stage,
        topo.stageIns.get(controlOrder.stage) || [],
        topo.exitsByStage.get(controlOrder.stage) || [],
      ),
    );
  }
  const hasStart = topo.links.some((l) => l.fromStage === null);

  const children: Array<Record<string, unknown>> = [];
  if (hasStart) {
    children.push({
      id: ENTRY_NODE_ID,
      width: START_R * 2,
      height: START_R * 2,
    });
  }

  for (const stage of stages) {
    const size = topo.sizes.get(stage)!;
    const events = topo.stageIns.get(stage) || [];
    const structuredOuts = topo.stageOuts.get(stage) || [];
    const emitList: StageOut[] = structuredOuts.length
      ? structuredOuts
      : (topo.exitsByStage.get(stage) || []).map((eventLabel) => ({
          eventLabel,
          condition: "",
          switchExpression: "",
        }));
    const ports = [
      ...events.map((eventLabel, i) => ({
        id: portId(stage, eventLabel),
        width: PORT_SIZE,
        height: PORT_SIZE,
        layoutOptions: {
          "elk.port.side": "WEST",
          "elk.port.index": String(i),
          "elk.port.borderOffset": String(-(PORT_R + 2)),
        },
      })),
      ...emitList.map((output, i) => ({
        id: exitId(stage, output.eventLabel, output.condition),
        width: PORT_SIZE,
        height: PORT_SIZE,
        layoutOptions: {
          "elk.port.side": "EAST",
          "elk.port.index": String(i),
          "elk.port.borderOffset": String(-(EXIT_R + 2)),
        },
      })),
    ];
    children.push({
      id: stageNodeId(stage),
      width: size.w,
      height: size.h,
      ports,
      layoutOptions: {
        "elk.portConstraints": "FIXED_ORDER",
        "elk.portAlignment.basic": "DISTRIBUTED",
      },
    });
  }

  const elkEdges = topo.links.map((link) => {
    const source =
      link.fromStage === null
        ? ENTRY_NODE_ID
        : exitId(link.fromStage, link.eventLabel, link.condition);
    const target = portId(link.toStage, link.eventLabel);
    return {
      id: link.edgeId,
      sources: [source],
      targets: [target],
    };
  });

  const laid = (await elk.layout({
    id: "stage-map-root",
    layoutOptions: {
      "elk.algorithm": "layered",
      "elk.direction": "RIGHT",
      "elk.edgeRouting": "ORTHOGONAL",
      "elk.spacing.nodeNode": "56",
      "elk.layered.spacing.nodeNodeBetweenLayers": "80",
      "elk.spacing.edgeNode": "24",
      "elk.spacing.edgeEdge": "16",
      "elk.padding": `[top=${MARGIN},left=${MARGIN},bottom=${MARGIN},right=${MARGIN}]`,
      "elk.layered.nodePlacement.strategy": "NETWORK_SIMPLEX",
      "elk.layered.crossingMinimization.strategy": "LAYER_SWEEP",
    },
    children: children as never,
    edges: elkEdges,
  })) as {
    width?: number;
    height?: number;
    children?: ElkNode[];
    edges?: ElkEdge[];
  };

  const nodeById = new Map((laid.children || []).map((n) => [n.id, n]));
  const edgeById = new Map((laid.edges || []).map((e) => [e.id, e]));

  /** 按 Control / 声明序强制上下排列（index 小 = 上），避免 ELK 仍颠倒 */
  const enforceSideOrder = (
    node: ElkNode,
    orderedIds: string[],
  ): void => {
    const found = orderedIds
      .map((id) => (node.ports || []).find((p) => p.id === id))
      .filter((p): p is ElkPort => !!p);
    if (found.length < 2) return;
    const ys = found.map((p) => p.y || 0).sort((a, b) => a - b);
    found.forEach((p, i) => {
      p.y = ys[i];
    });
  };

  const boxes: StageMapBox[] = [];
  const ports: StageMapPort[] = [];
  const exits: StageMapExit[] = [];

  for (const stage of stages) {
    const node = nodeById.get(stageNodeId(stage));
    if (!node) continue;
    const events = topo.stageIns.get(stage) || [];
    const structuredOuts = topo.stageOuts.get(stage) || [];
    const emitList: StageOut[] = structuredOuts.length
      ? structuredOuts
      : (topo.exitsByStage.get(stage) || []).map((eventLabel) => ({
          eventLabel,
          condition: "",
          switchExpression: "",
        }));
    enforceSideOrder(
      node,
      events.map((eventLabel) => portId(stage, eventLabel)),
    );
    enforceSideOrder(
      node,
      emitList.map((output) =>
        exitId(stage, output.eventLabel, output.condition),
      ),
    );
    boxes.push({
      stage,
      events,
      x: node.x || 0,
      y: node.y || 0,
      w: node.width || 0,
      h: node.height || 0,
    });
    for (const eventLabel of events) {
      const pid = portId(stage, eventLabel);
      const p = (node.ports || []).find((pp) => pp.id === pid);
      if (!p) continue;
      const raw = portCenter(node, p);
      const { cx, cy } = insetPortCenter(node, "WEST", raw.cy, PORT_R);
      const tab = tabFor(tabGroups, stage, eventLabel);
      ports.push({
        rootKind: (blocks || []).find((block) => block.label === stage)?.inputs?.[0]?.kind || "in",
        id: pid,
        stage,
        eventLabel,
        cx,
        cy,
        tabId: tab?.id,
      });
    }

    for (const output of emitList) {
      const emitsEvent = output.eventLabel;
      const xid = exitId(stage, emitsEvent, output.condition);
      const p = (node.ports || []).find((pp) => pp.id === xid);
      if (!p) continue;
      const raw = portCenter(node, p);
      const { cx, cy } = insetPortCenter(node, "EAST", raw.cy, EXIT_R);
      exits.push({
        id: xid,
        stage,
        emitsEvent,
        condition: output.condition,
        switchExpression: output.switchExpression,
        cx,
        cy,
      });
    }
  }

  let start: { cx: number; cy: number } | null = null;
  const startNode = nodeById.get(ENTRY_NODE_ID);
  if (startNode) {
    start = {
      cx: (startNode.x || 0) + (startNode.width || START_R * 2) / 2,
      cy: (startNode.y || 0) + (startNode.height || START_R * 2) / 2,
    };
  }

  const edges: StageMapEdge[] = [];
  for (const link of topo.links) {
    const toPort = ports.find(
      (p) => p.stage === link.toStage && p.eventLabel === link.eventLabel,
    );
    if (!toPort) continue;
    const elkEdge = edgeById.get(link.edgeId);
    let points = elkEdge ? edgePoints(elkEdge) : [];
    const fromId =
      link.fromStage === null
        ? ENTRY_NODE_ID
        : exitId(link.fromStage, link.eventLabel, link.condition);
    const fromExit =
      fromId === ENTRY_NODE_ID ? null : exits.find((x) => x.id === fromId);
    if (link.fromStage !== null && link.fromStage === link.toStage && fromExit) {
      const box = boxes.find((item) => item.stage === link.fromStage)!;
      points = [
        { x: fromExit.cx, y: fromExit.cy },
        { x: box.x + box.w + 28, y: fromExit.cy },
        { x: box.x + box.w + 28, y: box.y - 16 },
        { x: box.x - 20, y: box.y - 16 },
        { x: box.x - 20, y: toPort.cy },
        { x: toPort.cx, y: toPort.cy },
      ];
    } else if (points.length < 2) {
      points = [
        fromId === ENTRY_NODE_ID && start
          ? { x: start.cx + START_R, y: start.cy }
          : fromExit
            ? { x: fromExit.cx, y: fromExit.cy }
            : { x: 0, y: 0 },
        { x: toPort.cx, y: toPort.cy },
      ];
    } else {
      if (fromId === ENTRY_NODE_ID && start) {
        points[0] = { x: start.cx + START_R, y: start.cy };
      } else if (fromExit) {
        points[0] = { x: fromExit.cx, y: fromExit.cy };
      }
      points[points.length - 1] = { x: toPort.cx, y: toPort.cy };
    }
    edges.push({
      fromId,
      toPortId: toPort.id,
      eventLabel: link.eventLabel,
      condition: link.condition,
      targetStage: link.toStage,
      tabId: toPort.tabId,
      points,
    });
  }

  return {
    boxes,
    ports,
    exits,
    edges,
    mergeArrows: findMergeArrows(edges),
    start,
    width: (laid.width || 0) + MARGIN,
    height: (laid.height || 0) + MARGIN,
  };
}

/** 兼容：先布局再取边摘要 */
export async function buildStageMapEdges(
  stages: string[],
  tabGroups: StageMapTabGroup[],
  blocks?: FlowBlockLike[],
) {
  const layout = await buildStageMapLayout(stages, tabGroups, blocks);
  return {
    edges: layout.edges.map((e) => ({
      fromId: e.fromId,
      toId: e.toPortId,
      targetStage: e.targetStage,
      tabId: e.tabId,
      eventLabel: e.eventLabel,
    })),
    events: [...new Set(layout.ports.map((p) => p.eventLabel))],
    stages: stages.slice(),
    layout,
  };
}

export { entryTabForStage, stageNodeId, portId, PORT_R, EXIT_R, START_R };
