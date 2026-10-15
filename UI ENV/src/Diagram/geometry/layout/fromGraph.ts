import type {
  ActorNode,
  DecisionNode,
  EnvNode,
  FlowScene,
  MessageNode,
  NoteNode,
  SceneMeta,
  StageNode,
} from "../types.ts";
import { assignColors } from "../domainColors.ts";
import { extractTabGroups } from "./extract/tabs.ts";
import { buildAsyncFrames, buildHumanSpanFrames } from "./frameGeometry.ts";
import { buildAwaitActivations } from "../awaitBars.ts";
import { buildLitTimelineSegments } from "../litTimeline.ts";
import {
  markEnvStubs,
  materializeCollapse,
  pinHopPortsToEnvBorders,
} from "../materialize/materializeScene.ts";
import { uniformVerticalRhythm } from "./rhythm.ts";
import { reserveEnvLabelSpace } from "./reserveEnvLabelSpace.ts";
import {
  applyActorTagGeometry,
  compressHorizontalGaps,
  realignLaneAnchors,
  refitEnvironmentBoxes,
} from "./tightenActors.ts";
import { connectStageRail, reserveStageRailSpace } from "./stageRailGeometry.ts";
import { retainOverlayGeometry } from "./overlayGeometry.ts";
import { UI_FONT_SIZE } from "../metrics.ts";
import type { SequenceModel as ParsedSequenceGraph } from "../../../shared/bridge/Compiler/flow/types";

// 参与者之间必须给消息标签、port 和 Interface 展开框留下真实空间。
// 后处理还会压缩一次，因此种子间距不能按普通表格列宽设置。
/** Domain 车道水平间距（相对收紧基线 ×1.5） */
const LANE_GAP = 177;
const HEADER_H = 28;
const HUMAN_H = 56;
const TOP_Y = 48;
const NOTE_H = 22;
const ROW_SEED = 36;

/**
 * 自有序列布局：SequenceModel → FlowScene。
 */
export function layoutSceneFromSequence(
  model: ParsedSequenceGraph,
  meta: SceneMeta,
): FlowScene {
  const scene = buildRawScene(model, meta);
  return finalizeScene(scene, meta);
}

function buildRawScene(
  parsed: ParsedSequenceGraph,
  meta: SceneMeta,
): FlowScene {
  const colors = assignColors(meta);
  const actors = layoutActors(parsed, meta, colors);
  applyActorTagGeometry(actors);

  const actorX = new Map(actors.map((a) => [a.id, a.centerX]));
  const messages: MessageNode[] = [];
  const notes: NoteNode[] = [];
  const stages: StageNode[] = [];
  const decisions: DecisionNode[] = [];
  // 首行跟 Domain 头底对齐，不跟更高的 Human 头：否则 Domain 标签下会空出一大截（旧为 HEADER 底→HUMAN+24 ≈52px）
  const domainHeadBottom = actors.length
    ? Math.max(
        TOP_Y + HEADER_H,
        ...actors
          .filter((a) => a.kind !== "human")
          .map((a) => a.header.y + a.header.height),
      )
    : TOP_Y + HEADER_H;
  // 旧空隙约 52px，收成一半
  let y = domainHeadBottom + 26;

  let msgI = 0;

  const pageLeft = actors.length
    ? Math.min(...actors.map((a) => a.header.x)) - 6
    : 0;
  const pageRight = actors.length
    ? Math.max(...actors.map((a) => a.header.x + a.header.width)) + 6
    : 800;

  const pushInterfaceNote = (
    row: Extract<(typeof parsed.rows)[number], { kind: "note" }>,
    atY: number,
  ): NoteNode | null => {
    const raw = row.note.text;
    if (row.note.role === "stage") return null;
    const role = row.note.role || "plain";
    const interfaceStepId = row.note.interfaceStepId;
    const display = row.note.displayText ?? raw;
    const spanActors = row.note.actors.filter((n) => actorX.has(n));
    const anchor =
      spanActors[0] ||
      row.note.actors.find((n) => actorX.has(n)) ||
      actors[0]?.id ||
      "";
    const cx = actorX.get(anchor) ?? pageLeft + 40;
    const textW = Math.min(220, Math.max(48, display.length * 7 + 16));
    const note: NoteNode = {
      id: row.note.id!,
      annotationId: row.note.annotationId,
      asyncFrame: row.note.asyncFrame,
      mountBoundary: row.note.mountBoundary,
      eventName: row.note.eventName,
      interfaceLabel: row.note.interfaceLabel,
      interfaceTarget: row.note.interfaceTarget,
      text: display,
      declarationKind: row.note.declarationKind,
      actorId: anchor || null,
      box: {
        x: cx - textW / 2,
        y: atY,
        width: textW,
        height: NOTE_H,
      },
      role,
      interfaceStepId,
    };
    notes.push(note);
    return note;
  };

  for (let ri = 0; ri < parsed.rows.length; ri++) {
    const row = parsed.rows[ri];
    if (row.kind === "stage") {
      // Stage 名在 StageMap / IO 栏；主图不再为 stage 行留空（否则 Domain 头到首个 interface 会空一大截）
      stages.push({
        id: row.label,
        label: row.label,
        box: {
          x: pageLeft,
          y,
          width: Math.max(120, pageRight - pageLeft),
          height: 0,
        },
      });
      continue;
    }
    // 内部步骤只由左侧文档和展开锚点解释，不复制到调用图。
    if (row.kind === "execution-step") continue;
    if (row.kind === "note") {
      if (pushInterfaceNote(row, y)) y += ROW_SEED;
      continue;
    }
    if (row.kind === "switch") {
      // 菱形占独立时序行：落在 value 生产 Domain 车道中心（如 Compiler / validatePlan 下）。
      const actorCx = actorX.get(row.decision.actor) ?? pageLeft + 80;
      const expr = String(row.decision.expression || "ok").trim() || "ok";
      const rx = Math.max(22, Math.min(36, Math.ceil(expr.length * 5.5) + 10));
      const ry = 18;
      const continueN = row.decision.cases.filter(
        (c) => c.immediate === false,
      ).length;
      // 菱形行 +「通过」贴在时间线下方的文案占位
      const below = continueN > 0 ? 16 + continueN * 14 : 8;
      const rowH = Math.max(ROW_SEED + 12, ry * 2 + 20 + below);
      decisions.push({
        id: row.decision.id!,
        annotationId: row.decision.annotationId,
        continuationAnchor: row.decision.continuationAnchor,
        actorId: row.decision.actor,
        expression: expr,
        cx: actorCx,
        cy: y + ry + 10,
        rx,
        ry,
        cases: row.decision.cases.map((item) => ({
          label: item.label,
          target: item.target,
          immediate: item.immediate !== false,
        })),
      });
      y += rowH;
      continue;
    }
    if (row.kind === "message") {
      const { from, to, label, dashed } = row.message;
      const x1 = actorX.get(from) ?? pageLeft;
      const x2 = actorX.get(to) ?? pageRight;
      const selfLoop = !!row.message.selfLoop;
      const kind = row.message.kind || "other";
      const idx = msgI++;

      // 与目标 Domain 上的 interface 同行：箭头直接指框
      // 支持两种投影序：call→interface，或 opaque 表面的 interface→callHop
      let targetInterfaceNoteId: string | undefined;
      let atY = y;
      let shareExistingNoteRow = false;
      const next = parsed.rows[ri + 1];
      if (!selfLoop && next?.kind === "note") {
        if (next.note.id === row.message.targetInterfaceNoteId) {
          const note = pushInterfaceNote(next, y);
          if (note) {
            targetInterfaceNoteId = note.id;
            ri += 1;
          }
        }
      }
      if (!selfLoop && !targetInterfaceNoteId && notes.length) {
        const prev = notes.find(note => note.id === row.message.targetInterfaceNoteId);
        if (prev) {
          targetInterfaceNoteId = prev.id;
          atY = prev.box.y;
          shareExistingNoteRow = true;
        }
      }

      messages.push({
        id: row.message.id!,
        annotationId: row.message.annotationId,
        role: row.message.role,
        callSiteId: row.message.callSiteId,
        morphId: meta.messageMorphKeys?.[idx] || row.message.id!,
        pathId: row.message.pathId,
        fromId: from,
        toId: to,
        label,
        y: atY,
        x1: selfLoop ? x1 - 6 : x1,
        x2: selfLoop ? x1 + 6 : x2,
        kind,
        dashed: kind === "hop" ? true : dashed,
        selfLoop,
        targetInterfaceNoteId,
      });
      if (!shareExistingNoteRow) y += ROW_SEED;
    }
  }

  const lineY2 = y + 40;
  for (const a of actors) {
    a.lineY2 = Math.max(a.lineY2, lineY2);
    if (a.footer) {
      a.footer.y = lineY2;
    }
  }

  const environments = buildEnvironments(actors);

  return {
    width: Math.max(120, pageRight + 48),
    height: Math.max(120, lineY2 + 48),
    environments,
    actors,
    messages,
    notes,
    stages,
    decisions,
    tabGroups: [],
    frames: [],
    activations: [],
  };
}

function layoutActors(
  parsed: ParsedSequenceGraph,
  meta: SceneMeta,
  colors: Record<string, string>,
): ActorNode[] {
  // 按 env 成组；Human 置左；ENV 阅读序 UI → Backend → Agent；未知 env 靠后
  const humans = parsed.actors.filter((a) => a.isHuman);
  const rest = parsed.actors.filter((a) => !a.isHuman);
  const envOrder: string[] = [];
  for (const a of rest) {
    const env = a.envName || meta.moduleToEnv[a.name] || "";
    if (env && !envOrder.includes(env)) envOrder.push(env);
  }
  for (const a of rest) {
    const env = a.envName || meta.moduleToEnv[a.name] || "";
    if (!env && !envOrder.includes("")) envOrder.push("");
  }
  const declaredOrder = parsed.environmentOrder || envOrder;
  envOrder.sort((a, b) => declaredOrder.indexOf(a) - declaredOrder.indexOf(b));

  const ordered: typeof parsed.actors = [...humans];
  for (const env of envOrder) {
    for (const a of rest) {
      const e = a.envName || meta.moduleToEnv[a.name] || "";
      if (e === env) ordered.push(a);
    }
  }

  let x = 36;
  const actors: ActorNode[] = [];
  for (const a of ordered) {
    const kind = a.kind || "unknown";
    const isHuman = kind === "human";
    const envId = a.envName;
    const centerX = x;
    if (isHuman) {
      const lineY1 = TOP_Y + HUMAN_H;
      actors.push({
        id: a.name,
        name: a.name,
        envId: "",
        kind: "human",
        color: colors[a.name] || "#e8eaed",
        centerX,
        header: {
          x: centerX - 20,
          y: TOP_Y,
          width: 40,
          height: HUMAN_H,
        },
        footer: null,
        lineY1,
        lineY2: lineY1 + 200,
      });
    } else {
      actors.push({
        id: a.name,
        name: a.name,
        envId,
        kind,
        color: colors[a.name] || "#9aa4b2",
        centerX,
        header: {
          x: centerX - 36,
          y: TOP_Y,
          width: 72,
          height: HEADER_H,
        },
        footer: {
          x: centerX - 36,
          y: TOP_Y + 240,
          width: 72,
          height: HEADER_H,
        },
        lineY1: TOP_Y + HEADER_H,
        lineY2: TOP_Y + 240,
      });
    }
    x += LANE_GAP;
  }
  return actors;
}

function buildEnvironments(
  actors: ActorNode[],
): EnvNode[] {
  const envNames = new Set(actors.map(actor => actor.envId).filter(Boolean));

  const found: EnvNode[] = [];
  for (const name of envNames) {
    const members = actors.filter((a) => a.envId === name);
    if (!members.length) continue;
    const minX = Math.min(...members.map((a) => a.header.x)) - 6;
    const maxX =
      Math.max(...members.map((a) => a.header.x + a.header.width)) + 6;
    const minY = Math.min(...members.map((a) => a.header.y)) - 22;
    const maxY = Math.max(...members.map((a) => a.lineY2)) + 10;
    found.push({
      id: name,
      name,
      box: { x: minX, y: minY, width: maxX - minX, height: maxY - minY },
      actorIds: members.map((a) => a.id),
      exportIds: members
        .filter((a) => a.kind === "export" || a.kind === "port")
        .map((a) => a.id),
    });
  }
  return found.sort((a, b) => a.box.x - b.box.x);
}

/**
 * 共用后处理：节奏、折叠、芯片预留、lit/await（Mermaid 与自有布局共用）。
 */
export function finalizeScene(scene: FlowScene, meta: SceneMeta): FlowScene {
  markEnvStubs(scene.actors, scene.environments, meta);

  const activations = buildAwaitActivations(
    scene.messages,
    scene.actors,
    meta,
  );
  scene.frames = [
    ...scene.frames,
    ...buildAsyncFrames(
      scene.notes,
      scene.actors,
      scene.messages,
      activations,
      scene.environments,
      meta,
    ),
    ...buildHumanSpanFrames(
      scene.notes,
      scene.actors,
      scene.messages,
      activations,
      scene.environments,
      scene.stages,
      meta,
    ),
  ];
  scene.tabGroups = extractTabGroups(
    scene.notes,
    meta,
    scene.actors,
    scene.messages,
    activations,
    scene.frames,
    scene.stages,
    scene.environments,
  );

  const humanFrameDomains = new Set(
    scene.frames.filter((f) => f.kind === "human").map((f) => f.domainId),
  );
  scene.notes = scene.notes.filter((n) => {
    if (n.role === "async-open" || n.role === "async-close") return false;
    if (n.role === "await-open" || n.role === "await-close") return false;
    if (n.role === "tabs-group") return false;
    if (n.role === "human-open" && humanFrameDomains.has(n.actorId || "")) {
      return false;
    }
    if (n.role === "human-close") {
      const framed = scene.frames.some(
        (f) =>
          f.kind === "human" &&
          f.domainId === n.actorId &&
          n.box.y >= f.box.y - 4 &&
          n.box.y <= f.box.y + f.box.height + 4,
      );
      if (framed) return false;
      n.role = "human";
    }
    return true;
  });

  scene.activations = activations;

  // Stage rail 先作为刚性元素占位；连接必须等 Environment/Domain 最终几何稳定。
  reserveStageRailSpace(scene, meta);

  uniformVerticalRhythm(scene, {
    rowGap: 44,
    sameRowEps: 6,
    adjacentStageGap: 10,
  });
  fitInterfaceNoteBoxes(scene);
  compressHorizontalGaps(scene, 0.68);
  materializeCollapse(scene, meta);
  reserveEnvLabelSpace(scene);
  fitInterfaceNoteBoxes(scene);
  refitEnvironmentBoxes(scene);
  pinHopPortsToEnvBorders(scene);
  realignLaneAnchors(scene);
  pinMessagesToInterfaceBoxes(scene);
  // Endpoints are now final: build visible activation geometry only once.
  scene.activations = [
    ...buildLitTimelineSegments(
      scene.messages,
      scene.notes,
      scene.actors,
      scene.stages,
      meta.awaitSpans || [],
      meta.stayEdges || [],
      scene.decisions || [],
    ),
    ...buildAwaitActivations(scene.messages, scene.actors, meta),
  ];
  realignLaneAnchors(scene);
  connectStageRail(scene, meta);
  // 必须在全部 refit / pin / rail 连接完成后固化；overlay 只消费这份最终几何。
  retainOverlayGeometry(scene);

  const maxX = Math.max(
    scene.width,
    ...scene.actors.map((a) => a.header.x + a.header.width + 48),
    ...scene.messages.map((m) => Math.max(m.x1, m.x2) + 48),
    ...scene.notes.map((n) => n.box.x + n.box.width + 48),
    ...(scene.decisions || []).map((d) => d.cx + d.rx + 24),
    scene.stageRail && !scene.stageRail.overlay
      ? scene.stageRail.box.x + scene.stageRail.box.width + 24
      : 0,
  );
  const maxY = Math.max(
    scene.height,
    ...scene.actors.map((a) => a.lineY2 + 48),
    ...scene.messages.map((m) => m.y + 48),
    ...scene.notes.map((n) => n.box.y + n.box.height + 48),
    ...(scene.decisions || []).map((d) => d.cy + d.ry + 24),
    scene.stageRail
      ? scene.stageRail.box.y + scene.stageRail.box.height + 24
      : 0,
  );
  scene.width = Math.ceil(maxX);
  scene.height = Math.ceil(maxY);
  return scene;
}

/** 与绘制层同一套 interface 框宽，避免布局窄框、渲染宽框导致线穿字。 */
function fitInterfaceNoteBoxes(scene: FlowScene): void {
  const byId = new Map(scene.actors.map((a) => [a.id, a]));
  for (const a of scene.actors) {
    if (a.name && !byId.has(a.name)) byId.set(a.name, a);
  }
  const fs = UI_FONT_SIZE;
  for (const n of scene.notes) {
    if (n.role !== "interface") continue;
    const actor = (n.actorId && byId.get(n.actorId)) || null;
    if (!actor) continue;
    const shown = n.text.replace(/^(?:interface|method)\s+/i, "").trim();
    const textW = Math.max(shown.length * (fs * 0.58), fs * 1.6);
    const padX = 7;
    const w = textW + padX * 2;
    const h = Math.max(fs + 10, 22);
    n.box.width = w;
    n.box.height = h;
    n.box.x = actor.centerX - w / 2;
    // y 保持行顶；高度变化时仍以原行带居中可由 pin 用中心 Y
  }
}

/** 调用/回程与目标 interface 同行：箭头 Y 居中、端点贴外缘（含 hop stub）。 */
function pinMessagesToInterfaceBoxes(scene: FlowScene): void {
  const notes = new Map(scene.notes.map((n) => [n.id, n]));
  const actors = new Map(scene.actors.map((a) => [a.id, a]));
  for (const a of scene.actors) {
    if (a.name && !actors.has(a.name)) actors.set(a.name, a);
  }
  for (const m of scene.messages) {
    if (!m.targetInterfaceNoteId || m.selfLoop) continue;
    const note = notes.get(m.targetInterfaceNoteId);
    if (!note || note.role !== "interface") continue;
    m.y = note.box.y + note.box.height / 2;
    const from = actors.get(m.fromId);
    const to = actors.get(m.toId);
    const callerX = from?.centerX ?? m.x1;
    const calleeX = to?.centerX ?? m.x2;
    // 朝向调用方的外缘
    const endX =
      callerX < calleeX ? note.box.x : note.box.x + note.box.width;
    m.interfaceEndX = endX;
    // 普通 call/return：整段终点即外缘；hop 的 x1/x2 仍是 ENV 埠
    if (m.kind !== "hop") {
      m.x2 = endX;
    }
  }
}
