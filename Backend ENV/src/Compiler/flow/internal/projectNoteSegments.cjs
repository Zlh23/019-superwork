"use strict";

/** 图上锚点与左栏正文共用完整步骤，不在分段前裁剪语义。 */
function projectNoteSteps(steps) {
  return (Array.isArray(steps) ? steps : []).filter((step) => {
    const text = String((step && step.text) || "").trim();
    if (!text) return false;
    return step.kind === "call" || step.kind === "pseudo" || step.kind === "note";
  });
}

/** 已经投影进流程图的结构步骤，不再进入左栏说明组。 */
function isDiagramBoundary(step) {
  if (!step) return false;
  const text = String(step.text || "").trim();
  if (step.kind === "call") return true;
  return /^(?:return|exit)\b/i.test(text);
}

/**
 * 伪代码分段的唯一来源：会在图中产生真实连线的步骤是分隔符。
 * 分隔符本身不属于任何组；它前后连续的非连线步骤分别成组。
 * 供 CallStructure 检测与 expandInterfaceInScene 共用。
 *
 * @param {Array<{ kind?: string, stepId?: string, text?: string }>} steps
 * @returns {{ ok: boolean, groups: Array<{ start: number, end: number, stepIndexes: number[], anchorCallStepId: string | null }>, separators: Array<{ stepIndex: number, stepId: string | null }>, errors: string[] }}
 */
function projectNoteSegments(steps) {
  const list = Array.isArray(steps) ? steps : [];
  const errors = [];
  const seenIds = new Set();
  for (const step of list) {
    const id = step && step.stepId;
    if (!id) continue;
    if (seenIds.has(id)) errors.push("重复 stepId：" + id);
    seenIds.add(id);
  }

  const callIndexes = [];
  for (let i = 0; i < list.length; i++) {
    if (isDiagramBoundary(list[i])) callIndexes.push(i);
  }

  /** @type {Array<[number, number]>} */
  const ranges = [];
  if (callIndexes.length) {
    let cursor = 0;
    for (const separatorIndex of callIndexes) {
      if (separatorIndex > cursor) ranges.push([cursor, separatorIndex]);
      cursor = separatorIndex + 1;
    }
    if (cursor < list.length) ranges.push([cursor, list.length]);
  } else if (list.length) {
    ranges.push([0, list.length]);
  }

  const covered = new Set();
  const groups = ranges.map(([start, end]) => {
    const stepIndexes = [];
    for (let i = start; i < end; i++) {
      if (covered.has(i)) errors.push("分段重叠：索引 " + i);
      covered.add(i);
      stepIndexes.push(i);
    }
    let anchorCallStepId = null;
    if (callIndexes.length) {
      const prevCalls = callIndexes.filter((idx) => idx < end);
      const anchorIdx = prevCalls.length
        ? prevCalls[prevCalls.length - 1]
        : callIndexes[0];
      anchorCallStepId = (list[anchorIdx] && list[anchorIdx].stepId) || null;
    }
    return { start, end, stepIndexes, anchorCallStepId };
  });

  for (let i = 0; i < list.length; i++) {
    const kind = list[i] && list[i].kind;
    if (kind === "pseudo" || kind === "note") {
      if (!covered.has(i) && !callIndexes.includes(i)) {
        errors.push("步骤未被分段覆盖：索引 " + i);
      }
    }
  }

  const separators = callIndexes.map((stepIndex) => ({
    stepIndex,
    stepId: (list[stepIndex] && list[stepIndex].stepId) || null,
  }));

  return { ok: errors.length === 0, groups, separators, errors };
}

module.exports = { projectNoteSegments, projectNoteSteps };
