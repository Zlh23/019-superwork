import type { FlowScene, NoteNode, SceneMeta } from "../types";
import { estimateLabelWidth, UI_FONT_SIZE } from "../render/primitives.ts";

const BOX_PAD_X = 10;
const BOX_PAD_Y = 10;
const TITLE_H = 18;
const SOCK_R = 7;
const SOCK_GAP = 28;
const TEXT_DOT_GAP = 8;
const MIN_RAIL_W = 72;
const CHIP_PAD_X = 6;
const CHIP_PAD_Y = 4;
/** Stage IO 锚在角外一点，箭头尖对准角，与同行消息中线错开 */
const IO_CORNER_GAP = 6;

/** input → interface 右上角（IO 在右侧栏，终点在角外，箭头指向角） */
function interfaceInAnchor(note: NoteNode): { x: number; y: number } {
  return {
    x: note.box.x + note.box.width + IO_CORNER_GAP,
    y: note.box.y - IO_CORNER_GAP,
  };
}

/** output ← interface 右下角（起点在角外，线离开角） */
function interfaceOutAnchor(note: NoteNode): { x: number; y: number } {
  return {
    x: note.box.x + note.box.width + IO_CORNER_GAP,
    y: note.box.y + note.box.height + IO_CORNER_GAP,
  };
}

export type StageRailSocket = {
  id: string;
  label: string;
  kind: "in" | "out";
  /** 相对所属侧面板的局部 x */
  x: number;
  /** scene Y */
  y: number;
  /** out 分支条件（与 StageMap exit.condition 对齐） */
  condition?: string;
};

export type StageRailCurve = {
  id: string;
  kind: "in" | "out";
  /** 孔：x 为所属侧面板局部坐标，y 为 scene Y */
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  label?: string;
  /** 主图侧锚点（scene 坐标） */
  sceneEnd?: { x: number; y: number };
  points?: Array<{ x: number; y: number }>;
};

export type StageRailChip = {
  id: string;
  kind: "in" | "out";
  x: number;
  y: number;
  w: number;
  h: number;
};

export type StageRailChoiceGroup = {
  id: string;
  kind: "in" | "out";
  x: number;
  y: number;
  w: number;
  h: number;
  stem: { x1: number; y1: number; x2: number; y2: number };
};

export type StageRail = {
  stage: string;
  /** true：宿主右侧 IO overlay，主图居中 fit；伪代码在左栏 Layout 读面 */
  overlay?: boolean;
  /** 右侧 IO 栏（局部坐标）；width = 栏宽 */
  box: { x: number; y: number; width: number; height: number };
  /** 与 box.width 相同（兼容旧字段） */
  outWidth: number;
  inputs: StageRailSocket[];
  outputs: StageRailSocket[];
  chips: StageRailChip[];
  choiceGroups: StageRailChoiceGroup[];
  curves: StageRailCurve[];
};

function noteInterfaceName(n: NoteNode): string {
  const t = String(n.text || "").trim();
  const m = t.match(/^(?:interface|method)\s+(\S+)/i);
  return m ? m[1].replace(/\(\)\s*$/, "") : "";
}

function fitSideWidth(title: string, labels: string[]): number {
  const titleW = estimateLabelWidth(title || "·", UI_FONT_SIZE - 1);
  const labelW = Math.max(
    0,
    ...labels.map((l) => estimateLabelWidth(l || "·", UI_FONT_SIZE)),
  );
  const inner =
    Math.max(titleW, labelW + TEXT_DOT_GAP + SOCK_R * 2) + CHIP_PAD_X * 2;
  return Math.max(MIN_RAIL_W, Math.ceil(inner + BOX_PAD_X * 2));
}

/** 右侧栏：点左字右，点贴面板左缘（朝向主图） */
function chipForSock(sock: StageRailSocket): StageRailChip {
  const tw = estimateLabelWidth(sock.label || "·", UI_FONT_SIZE);
  const h = SOCK_R * 2 + CHIP_PAD_Y * 2;
  const w = CHIP_PAD_X * 2 + tw + TEXT_DOT_GAP + SOCK_R * 2;
  return {
    id: sock.id,
    kind: sock.kind,
    x: sock.x - SOCK_R - CHIP_PAD_X,
    y: sock.y - h / 2,
    w,
    h,
  };
}

function railSpec(meta: SceneMeta) {
  const inputs = meta.stageInputs || [];
  const outputs = meta.stageOutputs || [];
  const stageName =
    meta.stageIOName ||
    [...(meta.active || [])][0] ||
    (meta.stages || [])[0] ||
    "";
  if (!stageName && !inputs.length && !outputs.length) {
    return null;
  }

  const inLabels = inputs.length
    ? inputs.map((i) => i.interface || "")
    : [""];
  const outLabels = outputs.map((o) => o.interface || "");
  const inW = fitSideWidth(stageName, inLabels.map((l) => l || "·"));
  const outW = fitSideWidth(stageName, outLabels.length ? outLabels : ["·"]);

  return { inputs, outputs, stageName, inLabels, outLabels, inW, outW };
}

/**
 * 登记右侧 IO 栏宽度；不挤占主 Scene。伪代码在左栏 Layout 读面。
 */
export function reserveStageRailSpace(scene: FlowScene, meta: SceneMeta): void {
  const spec = railSpec(meta);
  if (!spec) {
    scene.stageRail = undefined;
    return;
  }
  const railW = Math.max(spec.inW, spec.outW);

  scene.stageRail = {
    stage: spec.stageName,
    overlay: true,
    box: { x: 0, y: 0, width: railW, height: 0 },
    outWidth: railW,
    inputs: [],
    outputs: [],
    chips: [],
    choiceGroups: [],
    curves: [],
  };
}

/** 绑定 Interface 锚点；输入与输出均在右侧栏。 */
export function connectStageRail(scene: FlowScene, meta: SceneMeta): void {
  const spec = railSpec(meta);
  if (!spec || !scene.stageRail) {
    scene.stageRail = undefined;
    return;
  }
  const { outputs, stageName, inLabels, inW, outW } = spec;
  const railW = Math.max(inW, outW);

  const contentTop = scene.actors.length
    ? Math.min(...scene.actors.map((a) => a.header.y))
    : 40;
  const contentBottom = Math.max(
    contentTop + 120,
    ...scene.actors.map((a) => a.lineY2),
    ...scene.notes.map((n) => n.box.y + n.box.height),
    ...scene.messages.map((m) => m.y),
    ...scene.environments.map((e) => e.box.y + e.box.height),
    ...(scene.frames || []).map((f) => f.box.y + f.box.height),
    ...(scene.decisions || []).map((d) => d.cy + d.ry),
  );

  // 右侧栏：孔在左缘（朝向主图）
  const sockX = BOX_PAD_X + SOCK_R;

  const inSocks: StageRailSocket[] = [];
  inLabels.forEach((lab, i) => {
    inSocks.push({
      id: `stage-in-${i}`,
      label: lab || "·",
      kind: "in",
      x: sockX,
      y: contentTop + TITLE_H + BOX_PAD_Y + i * SOCK_GAP,
    });
  });

  const outSocks: StageRailSocket[] = [];
  outputs.forEach((o, i) => {
    outSocks.push({
      id: `stage-out-${i}`,
      label: o.interface || "",
      kind: "out",
      x: sockX,
      y:
        contentBottom -
        BOX_PAD_Y -
        (outputs.length - 1 - i) * Math.max(SOCK_GAP, 36),
      condition: String(o.condition || "").trim() || undefined,
    });
  });

  const choiceGroups: StageRailChoiceGroup[] = [];
  const activeDecision = (scene.decisions || [])[0];
  const curves: StageRailCurve[] = [];
  const ifaceNotes = scene.notes.filter(
    (n) => n.role === "interface" || /^interface\s+/i.test(String(n.text || "")),
  );

  const pushCurve = (
    id: string,
    kind: "in" | "out",
    sock: StageRailSocket,
    sceneEnd: { x: number; y: number },
    label?: string,
  ) => {
    curves.push({
      id,
      kind,
      label,
      x1: sock.x,
      y1: sock.y,
      x2: sceneEnd.x,
      y2: sceneEnd.y,
      sceneEnd,
    });
  };

  for (const sock of inSocks) {
    const want = sock.label === "·" ? "" : sock.label;
    const note =
      ifaceNotes.find((n) => {
        const name = noteInterfaceName(n);
        return want ? name === want : !!name;
      }) || ifaceNotes[0];
    if (!note) continue;
    const end = interfaceInAnchor(note);
    sock.y = end.y;
    pushCurve(`curve-in-${sock.id}`, "in", sock, end);
  }

  if (outSocks.length && activeDecision) {
    const afterNotes = scene.notes
      .filter(
        (n) =>
          n.role === "interface" &&
          n.box.y + n.box.height / 2 > activeDecision.cy + 4,
      )
      .sort((a, b) => a.box.y - b.box.y);
    const afterMsgs = scene.messages
      .filter((m) => m.y > activeDecision.cy + 4)
      .sort((a, b) => a.y - b.y);
    const continueAnchor = afterNotes.length
      ? interfaceOutAnchor(afterNotes[afterNotes.length - 1])
      : afterMsgs.length
        ? {
            x: Math.max(
              afterMsgs[afterMsgs.length - 1].x1,
              afterMsgs[afterMsgs.length - 1].x2,
            ),
            y: afterMsgs[afterMsgs.length - 1].y,
          }
        : {
            x: activeDecision.cx + activeDecision.rx,
            y: activeDecision.cy + activeDecision.ry + 28,
          };
    for (let i = 0; i < activeDecision.cases.length; i++) {
      const branch = activeDecision.cases[i];
      const sock =
        outSocks.find((item) => item.label === branch.target) || outSocks[i];
      if (!sock) continue;
      const immediate = branch.immediate !== false;
      // 立刻离开：菱形右缘；继续：interface 右下角外侧（与消息中线错开）
      const sceneEnd = immediate
        ? {
            x: activeDecision.cx + activeDecision.rx,
            y: activeDecision.cy,
          }
        : continueAnchor;
      sock.y = sceneEnd.y;
      if (branch.label) sock.condition = branch.label;
      // 立刻离开：文案挂输出线菱形端（琥珀）；继续：文案在 Domain 时间线，不挂 IO 线
      pushCurve(
        `curve-switch-${activeDecision.id}-${i}`,
        "out",
        sock,
        sceneEnd,
        immediate ? branch.label : undefined,
      );
    }
  } else if (outSocks.length) {
    // 输出锚到匹配 out 接口，否则最后一个 interface
    const wantOut = String(meta.stageOutputs?.[0]?.interface || "")
      .replace(/\(\)\s*$/, "")
      .trim();
    const outNote =
      (wantOut &&
        ifaceNotes.find((n) => noteInterfaceName(n) === wantOut)) ||
      ifaceNotes[ifaceNotes.length - 1] ||
      null;
    const anchor = outNote
      ? interfaceOutAnchor(outNote)
      : {
          x: Math.max(...scene.actors.map((a) => a.header.x + a.header.width)),
          y: contentBottom - 40,
        };
    for (let i = 0; i < outSocks.length; i++) {
      const sock = outSocks[i];
      const output = outputs[i];
      const eventNote = output.sourceEvent ? scene.notes.find((note) =>
        note.role === "event-in" && note.actorId === output.sourceDomain &&
        note.text.replace(/^in-event\s+/i, "").trim() === output.sourceEvent) : null;
      if (output.sourceEvent && !eventNote) continue;
      const source = eventNote ? interfaceOutAnchor(eventNote) : anchor;
      sock.y = source.y + (i - (outSocks.length - 1) / 2) * Math.max(SOCK_GAP, 36);
      pushCurve(`curve-out-${sock.id}`, "out", sock, { x: source.x, y: sock.y });
    }
  }

  // 上→下 = Control 阅读序；StageMap 同序对齐
  inSocks.sort((a, b) => a.y - b.y);
  outSocks.sort((a, b) => a.y - b.y);
  const chips = [...inSocks, ...outSocks].map((s) => chipForSock(s));
  const ys = [...inSocks.map((s) => s.y), ...outSocks.map((s) => s.y)];
  const boxTop = Math.min(...ys, contentTop) - BOX_PAD_Y;
  const boxBot = Math.max(...ys, contentBottom) + BOX_PAD_Y;
  const height = Math.max(TITLE_H + SOCK_GAP + BOX_PAD_Y * 2, boxBot - boxTop);

  scene.stageRail = {
    stage: stageName,
    overlay: true,
    box: { x: 0, y: boxTop, width: railW, height },
    outWidth: railW,
    inputs: inSocks,
    outputs: outSocks,
    chips,
    choiceGroups,
    curves,
  };
}

/** 供 StageMap 对齐：当前 Control IO 栏上→下标签序 */
export function stageRailPortOrder(scene: {
  stageRail?: {
    stage: string;
    inputs: StageRailSocket[];
    outputs: StageRailSocket[];
  };
}): {
  stage: string;
  inputs: string[];
  outputs: Array<{ eventLabel: string; condition: string }>;
} | null {
  const rail = scene.stageRail;
  if (!rail?.stage) return null;
  return {
    stage: rail.stage,
    inputs: rail.inputs.map((s) => s.label),
    outputs: rail.outputs.map((s) => ({
      eventLabel: s.label,
      condition: String(s.condition || "").trim(),
    })),
  };
}
