import type { FlowScene, NoteNode, Rect } from "../types";
import type { ExpandedInterface } from "../render/handlers";
import {
  projectNoteSegments as projectNoteSegmentsCjs,
  projectNoteSteps,
} from "../../../../../Backend ENV/src/Compiler/flow/internal/projectNoteSegments.cjs";

export type InterfaceBodyStep = {
  kind: "pseudo" | "call" | "note";
  text: string;
  depth?: number;
  stepId?: string;
  index?: number;
};

type NoteSegmentGroup = {
  start: number;
  end: number;
  stepIndexes: number[];
  anchorCallStepId: string | null;
};

function projectNoteSegments(steps: InterfaceBodyStep[]): {
  ok: boolean;
  groups: NoteSegmentGroup[];
  errors: string[];
} {
  return projectNoteSegmentsCjs(steps) as {
    ok: boolean;
    groups: NoteSegmentGroup[];
    errors: string[];
  };
}

function matchInterfaceSig(sig: string, iface: string): boolean {
  const bare = iface.replace(/\(\)\s*$/, "").trim();
  const name = sig.replace(/\(.*$/, "").trim();
  return sig === iface || sig === bare || sig === `${bare}()` || name === bare || name === iface;
}

function interfaceLabel(note: NoteNode): string {
  return note.text
    .replace(/^(?:interface|method)\s+/i, "")
    .replace(/\s*·\s*.*$/, "")
    .trim();
}

export function findExpandedInterfaceNote(
  scene: FlowScene,
  target: ExpandedInterface,
): NoteNode | null {
  for (const note of scene.notes) {
    if (note.role !== "interface") continue;
    const actor = scene.actors.find((a) => a.id === note.actorId);
    if (!actor || actor.kind !== "module") continue;
    if (actor.envId !== target.envName || actor.name !== target.domain) continue;
    if (!matchInterfaceSig(interfaceLabel(note), target.interface)) continue;
    return note;
  }
  return null;
}

/** 展开注释保留完整 Interface 步骤；分组阶段不先裁剪语义。 */
export function filterExpandSteps(steps: InterfaceBodyStep[]): InterfaceBodyStep[] {
  return projectNoteSteps(steps) as InterfaceBodyStep[];
}

export type InterfaceExpandContent = {
  steps: InterfaceBodyStep[];
  messageCallSites?: Array<string | null>;
};

function messageIndex(id: string): number | null {
  const value = Number(String(id || "").replace(/^msg-/, ""));
  return Number.isInteger(value) ? value : null;
}

/**
 * Interface 展开是纯说明层：只在 note.expand 挂范围框与分组锚点。
 * 伪代码正文在 Layout 左栏；图上 overlay 只画虚线框与分组锚点。
 */
export function expandInterfaceInScene(
  scene: FlowScene,
  target: ExpandedInterface,
  content: InterfaceExpandContent,
): NoteNode | null {
  const note = findExpandedInterfaceNote(scene, target);
  if (!note) return null;
  const actor = scene.actors.find((item) => item.id === note.actorId);
  if (!actor) return null;

  const steps = filterExpandSteps(content.steps || []);
  const links = content.messageCallSites || [];
  const messageEntries = scene.messages
    .map((message) => {
      const index = messageIndex(message.id);
      return { message, index, stepId: index == null ? null : links[index] || null };
    })
    .filter((entry) => entry.index != null);

  const callIndexes = steps
    .map((step, index) => ({ step, index }))
    .filter(({ step }) => step.kind === "call" && !!step.stepId);
  const callRanges = new Map<number, { startY: number; endY: number }>();
  for (let callIndex = 0; callIndex < callIndexes.length; callIndex++) {
    const current = callIndexes[callIndex];
    const next = callIndexes[callIndex + 1];
    const startAt = messageEntries.findIndex((entry) => entry.stepId === current.step.stepId);
    if (startAt < 0) continue;
    const nextAt = next
      ? messageEntries.findIndex((entry, index) => index > startAt && entry.stepId === next.step.stepId)
      : -1;
    const endAt = nextAt >= 0 ? nextAt - 1 : messageEntries.length - 1;
    const messages = messageEntries.slice(startAt, endAt + 1).map((entry) => entry.message);
    if (!messages.length) continue;
    callRanges.set(current.index, {
      startY: Math.min(...messages.map((message) => message.y)),
      endY: Math.max(...messages.map((message) => message.y)),
    });
  }

  const positioned = steps.map((step, index) => ({
    index: step.index ?? index,
    text: step.text,
    y: 0,
    anchor: undefined as { x: number; y: number } | undefined,
  }));
  for (const [index, range] of callRanges) {
    positioned[index].anchor = { x: actor.centerX, y: (range.startY + range.endY) / 2 };
  }
  for (let index = 0; index < steps.length;) {
    if (steps[index].kind === "call") {
      index += 1;
      continue;
    }
    const start = index;
    while (index < steps.length && steps[index].kind !== "call") index += 1;
    const end = index;
    const previousCall = [...callRanges.entries()]
      .filter(([stepIndex]) => stepIndex < start)
      .sort((a, b) => b[0] - a[0])[0]?.[1];
    const nextCall = [...callRanges.entries()]
      .filter(([stepIndex]) => stepIndex >= end)
      .sort((a, b) => a[0] - b[0])[0]?.[1];
    const upper = previousCall?.endY ?? note.box.y + note.box.height;
    const count = end - start;
    const lower = nextCall?.startY ?? Math.min(scene.height - 18, upper + Math.max(88, count * 32));
    for (let offset = 0; offset < count; offset++) {
      const t = (offset + 1) / (count + 1);
      positioned[start + offset].anchor = {
        x: actor.centerX,
        y: upper + (lower - upper) * t,
      };
    }
  }

  const allAnchors = positioned.map((step) => step.anchor).filter(Boolean) as Array<{ x: number; y: number }>;
  const stepIds = new Set(
    steps.map((step) => step.stepId).filter((id): id is string => !!id),
  );
  // 凡 messageCallSites 命中本接口任一步的消息，都算本接口因果跨度
  const ownedBySite = messageEntries
    .filter((entry) => entry.stepId && stepIds.has(entry.stepId))
    .map((entry) => entry.message);
  const rangeMessages = messageEntries
    .filter((entry) => {
      const y = entry.message.y;
      const ranges = [...callRanges.values()];
      return ranges.some((range) => y >= range.startY && y <= range.endY);
    })
    .map((entry) => entry.message);
  // 按消息下标取本接口占用区间，并向后吞掉无主/同组消息，直到碰到外接口 step
  const ownedIdx = messageEntries
    .map((entry, index) =>
      entry.stepId && stepIds.has(entry.stepId) ? index : -1,
    )
    .filter((index) => index >= 0);
  let causalMessages: FlowScene["messages"] = [];
  if (ownedIdx.length) {
    const first = Math.min(...ownedIdx);
    let end = Math.max(...ownedIdx);
    for (let index = end + 1; index < messageEntries.length; index += 1) {
      const site = messageEntries[index].stepId;
      if (site && !stepIds.has(site)) break;
      end = index;
    }
    causalMessages = messageEntries
      .slice(first, end + 1)
      .map((entry) => entry.message);
  } else if (rangeMessages.length) {
    causalMessages = rangeMessages;
  }
  if (!causalMessages.length) {
    // 回链全无（常见于 collapse 后 site 被清空）：从本接口罩到后续消息
    causalMessages = scene.messages.filter(
      (message) => message.y >= note.box.y,
    );
  }
  // 再并上 callRanges 覆盖的消息，防止只靠 site 时漏回程
  {
    const seen = new Set(causalMessages.map((message) => message.id));
    for (const message of rangeMessages) {
      if (!seen.has(message.id)) causalMessages.push(message);
    }
  }
  if (causalMessages.length) {
    const lo = Math.min(
      note.box.y,
      ...causalMessages.map((message) => message.y),
    );
    let hi = Math.max(...causalMessages.map((message) => message.y));
    // site 全空时罩到本接口之后全部消息，避免 Stage 入口接口只罩前半截
    const sitesMissing = messageEntries.every((entry) => !entry.stepId);
    if (sitesMissing) {
      const below = scene.messages.filter((message) => message.y >= note.box.y);
      if (below.length) {
        hi = Math.max(hi, ...below.map((message) => message.y));
      }
    }
    causalMessages = scene.messages.filter(
      (message) => message.y >= lo - 1 && message.y <= hi + 1,
    );
  }

  const frameTop = note.box.y - 6;
  const frameBottom = Math.max(
    note.box.y + note.box.height + 10,
    ...allAnchors.map((anchor) => anchor.y + 20),
    ...causalMessages.map((message) => message.y + 22),
  );
  // 水平只罩本 Domain 列：头/生命线/本 Domain 上的 note；不吞跨 Domain 消息
  const xs = [
    actor.header.x,
    actor.header.x + actor.header.width,
    actor.centerX - 16,
    actor.centerX + 16,
    note.box.x,
    note.box.x + note.box.width,
  ];
  if (actor.footer) {
    xs.push(actor.footer.x, actor.footer.x + actor.footer.width);
  }
  for (const item of scene.notes) {
    if (item.actorId !== actor.id && item.actorId !== actor.name) continue;
    const mid = item.box.y + item.box.height / 2;
    if (mid < frameTop || mid > frameBottom) continue;
    xs.push(item.box.x, item.box.x + item.box.width);
  }
  for (const act of scene.activations || []) {
    if (act.actorId !== actor.id && act.actorId !== actor.name) continue;
    const mid = act.box.y + act.box.height / 2;
    if (mid < frameTop || mid > frameBottom) continue;
    xs.push(act.box.x, act.box.x + act.box.width);
  }
  const minContentX = Math.min(...xs);
  const maxContentX = Math.max(...xs);
  const framePadX = 10;
  const frame = {
    x: minContentX - framePadX,
    y: frameTop,
    width: Math.max(36, maxContentX - minContentX + framePadX * 2),
    height: Math.max(40, frameBottom - frameTop),
  };

  // 伪代码正文只在左栏 Layout 读面；Scene 只保存分组锚点，不复制正文。
  const groupRanges = projectNoteSegments(steps).groups.map(
    (group) => [group.start, group.end] as [number, number],
  );

  const litSegments = (scene.activations || [])
    .filter(
      (activation) =>
        (activation.actorId === actor.id || activation.actorId === actor.name) &&
        activation.kind === "lit" &&
        activation.box.y + activation.box.height >= frameTop &&
        activation.box.y <= frameTop + frame.height,
    )
    .sort((left, right) => left.box.y - right.box.y);
  const litLength = litSegments.reduce(
    (sum, activation) => sum + Math.max(0, activation.box.height - 2),
    0,
  );

  const activationAnchorAt = (groupIndex: number) => {
    if (!litSegments.length || !litLength) return undefined;
    // 组按文档时间顺序均匀落在 lit 路径累计长度上；不会全部吸到最近的一小段。
    let offset = litLength * ((groupIndex + 0.5) / groupRanges.length);
    for (const activation of litSegments) {
      const length = Math.max(0, activation.box.height - 2);
      if (offset <= length) {
        return {
          x: activation.box.x + activation.box.width / 2,
          y: activation.box.y + 1 + offset,
        };
      }
      offset -= length;
    }
    const last = litSegments[litSegments.length - 1];
    return {
      x: last.box.x + last.box.width / 2,
      y: last.box.y + last.box.height - 1,
    };
  };

  const groups = groupRanges.map(([start, end], groupIndex) => {
    const indexes = Array.from({ length: end - start }, (_, offset) => start + offset);
    const groupSteps = indexes.map((index) => positioned[index]);
    const anchors = groupSteps.map((step) => step.anchor).filter(Boolean) as Array<{ x: number; y: number }>;
    const desiredY = anchors.length
      ? anchors.reduce((sum, item) => sum + item.y, 0) / anchors.length
      : frameTop + frame.height / 2;
    const anchor = activationAnchorAt(groupIndex);
    return {
      id: `${interfaceLabel(note)}-group-${groupIndex}`,
      stepIndexes: indexes,
      box: anchor
        ? { x: anchor.x - 8, y: anchor.y - 8, width: 16, height: 16 }
        : { x: actor.centerX - 8, y: desiredY - 8, width: 16, height: 16 },
      anchor,
    };
  });

  note.expand = {
    title: interfaceLabel(note),
    padX: 12,
    padY: 12,
    titleH: 24,
    segments: [frame],
    anchor: {
      x: note.box.x + note.box.width / 2,
      y: note.box.y + note.box.height / 2,
    },
    groups,
  };
  return note;
}
