"use strict";

function byteAt(text, charIndex) {
  return Buffer.byteLength(text.slice(0, charIndex), "utf8");
}

/** Track non-whitespace line content inside a source substring without changing offsets. */
function sourceLineOrigins(text, sourceFile, sourceDocument, sourceCharStart) {
  const lines = [];
  let localChar = 0;
  for (const rawLine of String(text).split(/(?<=\n)/)) {
    const contentLine = rawLine.replace(/\r?\n$/, "");
    const content = contentLine.trim();
    const leadingChars = contentLine.length - contentLine.trimStart().length;
    if (!content) {
      lines.push(null);
    } else {
      const startChar = sourceCharStart + localChar + leadingChars;
      const startByte = byteAt(sourceDocument, startChar);
      lines.push({
        sourceFile,
        sourceRange: { startByte, endByte: startByte + Buffer.byteLength(content, "utf8") },
        text: content,
      });
    }
    localChar += rawLine.length;
  }
  return lines;
}

/**
 * Assemble line entries and map only identical copied text. Generated wrappers,
 * indentation, headings, and separators must be supplied as entries without origin.
 */
function assembleSourceWithMap(lines, prefix = "", suffix = "") {
  const body = (lines || []).map((line) => String(line?.text ?? "")).join("\n");
  const source = prefix + body + suffix;
  const sourceMap = [];
  let compiledCharOffset = prefix.length;
  for (const line of lines || []) {
    const text = String(line?.text ?? "");
    const origin = line?.origin;
    if (origin && origin.text && text.includes(origin.text)) {
      const occurrence = text.indexOf(origin.text);
      const compiledStartChar = compiledCharOffset + occurrence;
      const compiledStartByte = byteAt(source, compiledStartChar);
      const length = Buffer.byteLength(origin.text, "utf8");
      const sourceLength = origin.sourceRange.endByte - origin.sourceRange.startByte;
      if (length === sourceLength) {
        sourceMap.push({
          sourceFile: origin.sourceFile,
          sourceRange: { ...origin.sourceRange },
          compiledRange: { startByte: compiledStartByte, endByte: compiledStartByte + length },
        });
      }
    }
    compiledCharOffset += text.length + 1;
  }
  return { source, sourceMap };
}

function verifyCompiledSourceSegment(segment, sourceDocument, compiledSource) {
  const sourceBytes = Buffer.from(sourceDocument, "utf8");
  const compiledBytes = Buffer.from(compiledSource, "utf8");
  const sourceSlice = sourceBytes.subarray(segment.sourceRange.startByte, segment.sourceRange.endByte);
  const compiledSlice = compiledBytes.subarray(segment.compiledRange.startByte, segment.compiledRange.endByte);
  return sourceSlice.length === compiledSlice.length && sourceSlice.equals(compiledSlice);
}

module.exports = { sourceLineOrigins, assembleSourceWithMap, verifyCompiledSourceSegment };
