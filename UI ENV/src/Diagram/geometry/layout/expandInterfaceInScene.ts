import type { FlowScene, NoteNode } from "../types.ts";
type ExpandedInterface = import("../../../shared/bridge/Compiler/flow/types").InterfaceExpansionTarget;
import type { NoteSegmentation, ExpansionMembership } from "../../../shared/bridge/Compiler/flow/types";

export type InterfaceBodyStep = {
  kind: "pseudo" | "call" | "note";
  text: string;
  depth?: number;
  stepId?: string;
  index?: number;
};

export function findExpandedInterfaceNote(
  scene: FlowScene,
  target: ExpandedInterface,
): NoteNode | null {
  for (const note of scene.notes) {
    if (note.role !== "interface") continue;
    const actor = scene.actors.find((a) => a.id === note.actorId);
    if (!actor || actor.kind !== "module") continue;
    const identity = note.interfaceTarget;
    if (!identity || identity.envName !== target.envName || identity.domain !== target.domain || identity.interface !== target.interface.replace(/\(.*$/, "").trim()) continue;
    return note;
  }
  return null;
}

export type InterfaceExpandContent = {
  steps: InterfaceBodyStep[];
  segmentation: NoteSegmentation;
  membership: ExpansionMembership;
};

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

  if (!content.segmentation) throw new Error("服务端尚未提供展开分组");
  if (!content.segmentation.ok) throw new Error(content.segmentation.errors.join("；"));
  const steps = content.steps || [];
  if (!content.membership) throw new Error("服务端尚未提供展开消息归属");
  const messagesById = new Map(scene.messages.map(message => [message.id, message]));
  const callRanges = new Map<number, { startY: number; endY: number }>();
  steps.forEach((step, index) => {
    const messages = (content.membership.stepMessageIds[step.stepId || ""] || [])
      .map(id => messagesById.get(id)).filter((message): message is FlowScene["messages"][number] => !!message);
    if (!messages.length) return;
    callRanges.set(index, {
      startY: Math.min(...messages.map(message => message.y)),
      endY: Math.max(...messages.map(message => message.y)),
    });
  });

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
  const causalMessages = content.membership.messageIds
    .map(id => messagesById.get(id)).filter((message): message is FlowScene["messages"][number] => !!message);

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

  // 伪代码正文只在左栏 Layout 阅读界面；Scene 只保存分组锚点，不复制正文。
  const groupRanges = content.segmentation.groups.map(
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
      id: `${note.interfaceLabel || note.interfaceTarget?.interface || ""}-group-${groupIndex}`,
      stepIndexes: indexes,
      box: anchor
        ? { x: anchor.x - 8, y: anchor.y - 8, width: 16, height: 16 }
        : { x: actor.centerX - 8, y: desiredY - 8, width: 16, height: 16 },
      anchor,
    };
  });

  note.expand = {
    title: note.interfaceLabel || note.interfaceTarget?.interface || "",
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
