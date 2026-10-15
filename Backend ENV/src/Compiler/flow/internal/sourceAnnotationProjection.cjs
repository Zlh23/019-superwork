"use strict";

/**
 * C-04 源码批注的 Flow 目标投影（Compiler 内部实现）。
 *
 * 输入是「当前投影后的 SequenceModel + 其私有 Symbol sidecar + sourceMap segment +
 * 批注记录」。ProjectDocuments 拥有 SourceAnnotationInput / CompiledSourceSegment 的
 * 权威形状；本模块只声明投影所需的最小结构化输入形状，不拥有、不修改那些类型。
 *
 * 精确映射规则：
 * 1. anchorRange 必须完整落在唯一 sourceMap segment 的 sourceRange 内；
 * 2. 按等长线性平移到编译输入字节坐标（segment 两端字节内容相同且等长）；
 * 3. 只有当该编译范围被恰一个「直接来源且实际发射」的 message/note/switch 行的
 *    sidecar sourceRange 完整包含时，才输出 {annotationKey, elementRef}；
 *    elementRef 取该行现有的 annotationId 引用。
 * 零个或多个匹配都不产出 Flow target。禁止 fuzzy text search、按显示顺序猜测、
 * 复用同内容兄弟节点身份或用 UI 的 CallNode/DOM ID 代替源码范围。
 */

const { SOURCE_RANGE } = require("./sequenceModel.cjs");

/** 投影所需的最小批注输入形状（权威 owner 是 ProjectDocuments）。 */
/** @typedef {{ sourceFile: string, key: string, anchorRange: { startByte: number, endByte: number } }} SourceAnnotationInputShape */

/** 投影所需的最小 sourceMap 段形状（权威 owner 是 ProjectDocuments）。 */
/** @typedef {{ sourceFile: string, sourceRange: { startByte: number, endByte: number }, compiledRange: { startByte: number, endByte: number } }} CompiledSourceSegmentShape */

/** C-04 拥有的输出类型；与 flow/types.ts 的 FlowAnnotationTarget 一致。 */
/** @typedef {{ annotationKey: string, elementRef: string }} FlowAnnotationTargetShape */

const MAPPED_ROW_KINDS = new Set(["message", "note", "switch"]);

function isRange(value) {
  return (
    !!value &&
    Number.isInteger(value.startByte) &&
    Number.isInteger(value.endByte) &&
    value.startByte >= 0 &&
    value.endByte > value.startByte
  );
}

/** A source-map segment must describe an equal-length byte-for-byte copy. */
function isMappableSegment(segment) {
  if (!segment || typeof segment.sourceFile !== "string" || !segment.sourceFile) return false;
  if (!isRange(segment.sourceRange) || !isRange(segment.compiledRange)) return false;
  return (
    segment.sourceRange.endByte - segment.sourceRange.startByte ===
    segment.compiledRange.endByte - segment.compiledRange.startByte
  );
}

/** anchorRange 完整落在 segment.sourceRange 内（半开区间包含）。 */
function containsSource(segmentRange, anchorRange) {
  return (
    anchorRange.startByte >= segmentRange.startByte &&
    anchorRange.endByte <= segmentRange.endByte
  );
}

/** 等长线性平移：sourceRange 内相对偏移映射到编译坐标。 */
function translateToCompiled(segment, anchorRange) {
  const offset = anchorRange.startByte - segment.sourceRange.startByte;
  const length = anchorRange.endByte - anchorRange.startByte;
  return {
    startByte: segment.compiledRange.startByte + offset,
    endByte: segment.compiledRange.startByte + offset + length,
  };
}

/** 行 sidecar 的编译 sourceRange 完整包含翻译后的批注范围。 */
function rowCovers(row, compiledRange) {
  const range = row && row[SOURCE_RANGE];
  if (!isRange(range)) return false;
  return range.startByte <= compiledRange.startByte && range.endByte >= compiledRange.endByte;
}

function rowAnnotationId(row) {
  if (!row) return "";
  if (row.kind === "message") return row.message && row.message.annotationId;
  if (row.kind === "note") return row.note && row.note.annotationId;
  if (row.kind === "switch") return row.decision && row.decision.annotationId;
  return "";
}

/**
 * 将源码批注 anchor 投影到当前 Flow 逻辑元素。
 * @param {{ rows?: unknown[] } | null} sequenceModel 当前投影后的 SequenceModel
 * @param {CompiledSourceSegmentShape[]} sourceMap ProjectDocuments 装配映射段
 * @param {SourceAnnotationInputShape[]} records 有效批注记录
 * @returns {FlowAnnotationTargetShape[]} 仅含唯一映射成功的记录
 */
function projectSourceAnnotations(sequenceModel, sourceMap, records) {
  const segments = Array.isArray(sourceMap) ? sourceMap : [];
  const inputs = Array.isArray(records) ? records : [];
  const rows = (sequenceModel && Array.isArray(sequenceModel.rows) ? sequenceModel.rows : []).filter(
    (row) => row && MAPPED_ROW_KINDS.has(row.kind),
  );

  const out = [];
  for (const record of inputs) {
    if (
      !record ||
      typeof record.key !== "string" ||
      !record.key ||
      typeof record.sourceFile !== "string" ||
      !record.sourceFile ||
      !isRange(record.anchorRange)
    ) continue;

    const containing = segments.filter(
      (segment) =>
        isMappableSegment(segment) &&
        segment.sourceFile === record.sourceFile &&
        containsSource(segment.sourceRange, record.anchorRange),
    );
    if (containing.length !== 1) continue;

    const compiledRange = translateToCompiled(containing[0], record.anchorRange);
    const matches = rows.filter((row) => rowCovers(row, compiledRange));
    if (matches.length !== 1) continue;

    const elementRef = rowAnnotationId(matches[0]);
    if (!elementRef) continue;
    out.push({ annotationKey: record.key, elementRef });
  }
  return out;
}

module.exports = { projectSourceAnnotations };
