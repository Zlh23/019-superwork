"use strict";

/**
 * 源码批注解析：只处理实际装配为 Compiler 输入的 Project/Bridge/Environment/Domain
 * Markdown 源文件。marker 与同文件唯一 `workspace-annotations` YAML block 按项目级
 * 唯一 key 配对；anchorText 必须逐字节匹配 marker 后紧邻原文。任一错误时不返回部分
 * 有效模型，只输出可定位诊断。sourceRevision 是固定装配顺序下全部受编译文件路径与
 * 原始 UTF-8 字节的 SHA-256 十六进制指纹，即使无批注也非空。
 * 仅识别 Markdown 源码行上独立成行的 active marker；fenced code block 与 inline code
 * 中的 marker/YAML block 是语法示例字面量，不参与解析。掩码只门控检测，字节偏移仍按
 * 未掩码的原始文件计算，不位移。
 */

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { parse, parseDocument } = require("yaml");
const { readCompilationFile } = require("../shared/compilationFiles.cjs");
const {
  envDirForFile,
  listProjectEnvironments,
  listProjectBridges,
  extractPseudoBody,
  loadProjectSourceModel,
} = require("./loadProjectSource.cjs");

const preparedCandidates = new WeakSet();
const candidateRoots = new WeakMap();

// active marker 必须独占源码行：允许行首缩进与行尾水平空白；组 1 缩进、组 2 注释本体、组 3 key。
// markerRange 指向注释本体精确字节，不含缩进。
const MARKER_RE = /^([ \t]*)(<!--\s*workspace-annotation:\s*(\S.*?)\s*-->)[ \t]*$/gm;
const FENCE_RE = /^```workspace-annotations[ \t]*\r?\n([\s\S]*?)^```[ \t]*$/gm;
const FENCE_BODY_RE = /^```workspace-annotations[ \t]*\r?\n([\s\S]*?)\r?\n```[ \t]*\r?\n?$/;

/** 移除源文件里的 workspace-annotations YAML fenced block（装配输入不含它）。 */
function stripAnnotationFences(text) {
  return String(text || "").replace(FENCE_RE, "").replace(/\n{3,}/g, "\n\n");
}

const FENCE_OPEN_RE = /^ {0,3}(`{3,}|~{3,})([^\n]*)$/;
const FENCE_CLOSE_RE = /^ {0,3}(`{3,}|~{3,})[ \t]*$/;
const FUNCTIONAL_FENCE_INFO = "workspace-annotations";

/**
 * 按 CommonMark 围栏配对扫描整个文件；返回字面量示例区域与功能 workspace-annotations
 * 围栏，全部是原始文件的 UTF-8 字节半开区间。顶层 workspace-annotations 围栏是功能
 * record 载体；被更大围栏包裹的 workspace-annotations 是语法示例字面量。
 */
function scanFences(text) {
  const literalRegions = [];
  const functionalFences = [];
  let open = null;
  let byteOffset = 0;
  for (const line of String(text).split(/(?<=\n)/)) {
    const body = line.replace(/\r?\n$/, "");
    const lineBytes = Buffer.byteLength(line, "utf8");
    const lineStartByte = byteOffset;
    const lineEndByte = byteOffset + lineBytes;
    if (open) {
      // 关闭围栏：同字符且长度 >= 开启长度；开启围栏本身带 info，关闭行 info 必为空。
      const close = body.match(FENCE_CLOSE_RE);
      if (close && close[1][0] === open.char && close[1].length >= open.len) {
        const range = [open.startByte, lineEndByte];
        if (open.info === FUNCTIONAL_FENCE_INFO) functionalFences.push(range);
        else literalRegions.push(range);
        open = null;
      }
      byteOffset = lineEndByte;
      continue;
    }
    const openMatch = body.match(FENCE_OPEN_RE);
    if (openMatch) {
      const info = (openMatch[2] || "").trim().split(/\s+/)[0];
      open = { char: openMatch[1][0], len: openMatch[1].length, startByte: lineStartByte, info };
    }
    byteOffset = lineEndByte;
  }
  if (open) literalRegions.push([open.startByte, Buffer.byteLength(text, "utf8")]);
  return { literalRegions, functionalFences };
}

/** fenced 区域（字节区间）之外的 inline code span；返回字节半开区间。 */
function inlineCodeRegions(text, fenceByteRegions) {
  const inFence = (bytePos) => fenceByteRegions.some(([a, b]) => bytePos >= a && bytePos < b);
  const byteAt = (charPos) => Buffer.byteLength(text.slice(0, charPos), "utf8");
  const regions = [];
  const opener = /`+/g;
  let m;
  while ((m = opener.exec(text))) {
    if (inFence(byteAt(m.index))) continue;
    const n = m[0].length;
    const closer = new RegExp("`{" + n + "}", "g");
    closer.lastIndex = m.index + n;
    let c;
    while ((c = closer.exec(text))) {
      if (!inFence(byteAt(c.index))) break;
    }
    if (c) {
      regions.push([byteAt(m.index), byteAt(c.index) + n]);
      opener.lastIndex = c.index + n;
    }
  }
  return regions;
}

/**
 * 字面量示例区域（UTF-8 字节半开区间）：fenced code block 与 inline code；
 * 其中的 marker/YAML block 是语法示例字面量，不参与解析。掩码只门控检测，
 * 不改变原始文件字节偏移。
 */
function literalRegions(text) {
  const scan = scanFences(text);
  return [...scan.literalRegions, ...inlineCodeRegions(text, [...scan.literalRegions, ...scan.functionalFences])];
}

/**
 * 固定装配顺序的受编译文件清单：Bridge（声明顺序）→ Environment（声明顺序，
 * 每个 Environment 文件后接其实际贡献伪代码体的 Domain 实现 Markdown，按路径排序）
 * → Project。仅此集合参与批注扫描与修订计算。
 */
function collectCompilationFiles(docsDir) {
  const projectRel = "__Project.md";
  const projectPath = path.join(docsDir, projectRel);
  const raw = readCompilationFile(projectPath, "utf8");
  const envLinks = listProjectEnvironments(raw, docsDir);
  const bridgeLinks = listProjectBridges(raw);

  const files = [];
  for (const { file } of bridgeLinks) {
    files.push({ rel: file.replace(/^\.\//, ""), abs: path.join(docsDir, file) });
  }
  for (const { file } of envLinks) {
    files.push({ rel: file.replace(/^\.\//, ""), abs: path.join(docsDir, file) });
    const envDir = envDirForFile(file);
    const dir = path.join(docsDir, envDir);
    if (!envDir || !fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) continue;
    const domainFiles = [];
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!ent.isDirectory()) continue;
      const domainDir = path.join(dir, ent.name);
      for (const file2 of fs.readdirSync(domainDir, { withFileTypes: true })) {
        if (!file2.isFile() || !/\.md$/i.test(file2.name)) continue;
        if ([`${ent.name}.md`, "types.md", "view.md"].includes(file2.name)) continue;
        const abs = path.join(domainDir, file2.name);
        if (!extractPseudoBody(readCompilationFile(abs, "utf8"))) continue;
        domainFiles.push(path.relative(docsDir, abs).split(path.sep).join("/"));
      }
    }
    domainFiles.sort();
    for (const rel of domainFiles) files.push({ rel, abs: path.join(docsDir, rel) });
  }
  files.push({ rel: projectRel, abs: projectPath });
  return files;
}

/** 长度前缀 framing，保证路径与原始字节无歧义地进入 SHA-256。 */
function computeSourceRevision(files, contentsByRel = new Map()) {
  const hash = crypto.createHash("sha256");
  for (const { rel, abs } of files) {
    const pathBytes = Buffer.from(rel, "utf8");
    const contentBytes = contentsByRel.has(rel)
      ? Buffer.from(contentsByRel.get(rel), "utf8")
      : Buffer.from(readCompilationFile(abs, "utf8"), "utf8");
    const pathLen = Buffer.allocUnsafe(4);
    pathLen.writeUInt32BE(pathBytes.length);
    const contentLen = Buffer.allocUnsafe(4);
    contentLen.writeUInt32BE(contentBytes.length);
    hash.write(pathLen);
    hash.write(pathBytes);
    hash.write(contentLen);
    hash.write(contentBytes);
  }
  return hash.digest("hex");
}

/** marker 后紧邻原文：同段剩余文本，否则下一行正文；返回半开字节区间与原文。 */
function anchorAfterMarker(buffer, markerEnd) {
  let i = markerEnd;
  while (i < buffer.length && (buffer[i] === 0x20 || buffer[i] === 0x09)) i++;
  if (i < buffer.length && buffer[i] === 0x0d) i++;
  if (i < buffer.length && buffer[i] === 0x0a) i++;
  while (i < buffer.length && (buffer[i] === 0x20 || buffer[i] === 0x09)) i++;
  const start = i;
  while (i < buffer.length && buffer[i] !== 0x0a && buffer[i] !== 0x0d) i++;
  const text = buffer.subarray(start, i).toString("utf8");
  return { startByte: start, endByte: i, text };
}

const RECORD_KEYS = new Set(["key", "title", "message", "kind", "severity", "placement", "solutions", "selectedSolutionId", "anchorText"]);
const SOLUTION_KEYS = new Set(["id", "title", "description"]);

function validateRecord(record, label, errors) {
  const fail = (msg) => errors.push(`${label}：${msg}`);
  if (!record || typeof record !== "object" || Array.isArray(record)) return fail("record 必须是对象");
  for (const key of Object.keys(record)) if (!RECORD_KEYS.has(key)) fail(`未知字段 ${key}`);
  for (const key of ["key", "message", "kind", "severity", "placement", "anchorText"]) {
    if (typeof record[key] !== "string" || !record[key].trim()) fail(`缺少非空字符串 ${key}`);
  }
  if (record.title !== undefined && (typeof record.title !== "string" || !record.title.trim())) fail("非法 title");
  if (!Array.isArray(record.solutions)) fail("solutions 必须是数组");
  else {
    record.solutions.forEach((sol, index) => {
      const solLabel = `${label} solutions[${index}]`;
      if (!sol || typeof sol !== "object" || Array.isArray(sol)) return fail(`${solLabel} 必须是对象`);
      for (const key of Object.keys(sol)) if (!SOLUTION_KEYS.has(key)) fail(`${solLabel} 未知字段 ${key}`);
      for (const key of ["id", "title"]) if (typeof sol[key] !== "string" || !sol[key].trim()) fail(`${solLabel} 缺少非空字符串 ${key}`);
      if (sol.description !== undefined && (typeof sol.description !== "string" || !sol.description.trim())) fail(`${solLabel} 非法 description`);
    });
    const selected = record.selectedSolutionId;
    if (selected !== null && (typeof selected !== "string" || !selected.trim())) fail("selectedSolutionId 必须是字符串或 null");
  }
}

/**
 * 解析受编译文件的源码批注。返回 { sourceAnnotations, sourceAnnotationDiagnostics }；
 * 任一错误时 sourceAnnotations 为空数组，诊断逐条带 source path。
 */
function parseSourceAnnotations(docsDir, files = collectCompilationFiles(docsDir), contentsByRel = new Map()) {
  const errors = [];
  const markers = [];
  const records = [];
  const keys = new Map();

  for (const { rel } of files) {
    const buffer = contentsByRel.has(rel)
      ? Buffer.from(contentsByRel.get(rel), "utf8")
      : Buffer.from(readCompilationFile(path.join(docsDir, rel), "utf8"), "utf8");
    const text = buffer.toString("utf8");
    const scan = scanFences(text);
    const literals = [...scan.literalRegions, ...inlineCodeRegions(text, [...scan.literalRegions, ...scan.functionalFences])];
    const byteAt = (charPos) => Buffer.byteLength(text.slice(0, charPos), "utf8");
    const isLiteral = (bytePos) => literals.some(([a, b]) => bytePos >= a && bytePos < b);
    const fileKeys = new Set();
    for (const match of text.matchAll(MARKER_RE)) {
      const markerStartByte = byteAt(match.index + match[1].length);
      if (isLiteral(markerStartByte)) continue;
      const key = match[3].trim();
      const markerEndByte = markerStartByte + Buffer.byteLength(match[2], "utf8");
      const anchor = anchorAfterMarker(buffer, markerEndByte);
      markers.push({ rel, key, markerStartByte, markerEndByte, anchor });
      if (fileKeys.has(key)) errors.push(`${rel}：marker key 重复：${key}`);
      fileKeys.add(key);
      if (keys.has(key)) errors.push(`${rel}：marker key 项目内重复（首次出现于 ${keys.get(key)}）：${key}`);
      else keys.set(key, rel);
    }
    const fences = scan.functionalFences;
    if (fences.length > 1) errors.push(`${rel}：workspace-annotations YAML block 必须唯一，实际 ${fences.length} 个`);
    if (!fences.length) continue;
    let doc;
    try {
      doc = parse(buffer.subarray(fences[0][0], fences[0][1]).toString("utf8").match(FENCE_BODY_RE)[1]);
    } catch (error) {
      errors.push(`${rel}：workspace-annotations YAML 无法解析：${error.message}`);
      continue;
    }
    if (!doc || typeof doc !== "object" || Array.isArray(doc)) {
      errors.push(`${rel}：workspace-annotations block 必须是映射`);
      continue;
    }
    if (doc.version !== 1) errors.push(`${rel}：workspace-annotations version 必须为 1`);
    if (!Array.isArray(doc.annotations)) errors.push(`${rel}：annotations 必须是数组`);
    else {
      const seen = new Set();
      doc.annotations.forEach((record, index) => {
        const label = `${rel} annotations[${index}]`;
        validateRecord(record, label, errors);
        const key = record && typeof record.key === "string" ? record.key.trim() : "";
        if (!key) return;
        if (seen.has(key)) errors.push(`${label}：record key 重复：${key}`);
        seen.add(key);
        records.push({ rel, key, record, label });
      });
    }
  }

  const markerIndex = new Map();
  for (const marker of markers) {
    const mapKey = `${marker.rel}\u0000${marker.key}`;
    if (markerIndex.has(mapKey)) errors.push(`${marker.rel}：marker 重复：${marker.key}`);
    else markerIndex.set(mapKey, marker);
  }
  const recordIndex = new Map();
  for (const record of records) {
    const mapKey = `${record.rel}\u0000${record.key}`;
    if (recordIndex.has(mapKey)) errors.push(`${record.rel}：record 与同文件重复 key 无法唯一配对：${record.key}`);
    else recordIndex.set(mapKey, record);
  }

  const paired = [];
  for (const marker of markers) {
    const mapKey = `${marker.rel}\u0000${marker.key}`;
    const record = recordIndex.get(mapKey);
    if (!record) {
      errors.push(`${marker.rel}：marker 缺少同文件 YAML record 配对：${marker.key}`);
      continue;
    }
    if (record.record.anchorText !== marker.anchor.text) {
      errors.push(`${marker.rel}：anchorText 与 marker 后紧邻原文不匹配：${marker.key}`);
      continue;
    }
    paired.push({ marker, record });
  }
  for (const record of records) {
    const mapKey = `${record.rel}\u0000${record.key}`;
    if (!markerIndex.has(mapKey)) errors.push(`${record.rel}：YAML record 孤立（无同文件 marker）：${record.key}`);
  }

  if (errors.length) return { sourceAnnotations: [], sourceAnnotationDiagnostics: errors };

  const sourceAnnotations = paired
    .sort((a, b) => a.marker.rel.localeCompare(b.marker.rel) || a.marker.markerStartByte - b.marker.markerStartByte)
    .map(({ marker, record }) => ({
      sourceFile: marker.rel,
      key: marker.key,
      markerRange: { startByte: marker.markerStartByte, endByte: marker.markerEndByte },
      anchorRange: { startByte: marker.anchor.startByte, endByte: marker.anchor.endByte },
      anchorText: marker.anchor.text,
      record: {
        ...(record.record.title !== undefined ? { title: record.record.title } : {}),
        message: record.record.message,
        kind: record.record.kind,
        severity: record.record.severity,
        placement: record.record.placement,
        solutions: record.record.solutions,
        selectedSolutionId: record.record.selectedSolutionId ?? null,
      },
    }));
  return { sourceAnnotations, sourceAnnotationDiagnostics: [] };
}

function annotationBlockBody(raw, rel) {
  const buffer = Buffer.from(raw, "utf8");
  const ranges = scanFences(raw).functionalFences;
  if (ranges.length !== 1) throw new Error(`${rel}：无法唯一定位 workspace-annotations YAML block`);
  const block = buffer.subarray(ranges[0][0], ranges[0][1]).toString("utf8");
  const match = block.match(FENCE_BODY_RE);
  if (!match) throw new Error(`${rel}：workspace-annotations YAML block 格式无效`);
  return { buffer, range: ranges[0], block, body: match[1] };
}

/** Build an in-memory candidate that changes only one YAML selection value. */
function prepareAnnotationSelectionWrite(model, annotationKey, solutionId) {
  if (typeof annotationKey !== "string" || !annotationKey.trim()) throw new Error("annotationKey 必须是非空字符串");
  if (solutionId !== null && (typeof solutionId !== "string" || !solutionId.trim())) {
    throw new Error("solutionId 必须是非空字符串或 null");
  }
  if (!model || !Array.isArray(model.sourceAnnotations) || !Array.isArray(model.sourceAnnotationDiagnostics)) {
    throw new Error("ProjectDocumentModel 缺少有效的源码批注事实");
  }
  if (model.sourceAnnotationDiagnostics.length) {
    throw new Error(model.sourceAnnotationDiagnostics[0]);
  }
  const matches = model.sourceAnnotations.filter((annotation) => annotation.key === annotationKey);
  if (matches.length !== 1) {
    const source = matches[0]?.sourceFile || "项目源码";
    throw new Error(`${source}：批注 key ${annotationKey} 必须唯一存在，实际 ${matches.length} 个`);
  }
  if (typeof model.sourceRevision !== "string" || !model.sourceRevision || typeof model.source !== "string" || !Array.isArray(model.sourceMap)) {
    throw new Error(`${matches[0].sourceFile}：ProjectDocumentModel 缺少 sourceRevision/source/sourceMap`);
  }

  const docsDir = model.sourceRoot;
  if (typeof docsDir !== "string" || !docsDir) {
    throw new Error(`${matches[0].sourceFile}：ProjectDocumentModel 缺少 ProjectDocuments docsDir`);
  }
  const files = collectCompilationFiles(docsDir);
  const currentRevision = computeSourceRevision(files);
  if (currentRevision !== model.sourceRevision) {
    throw new Error(`${matches[0].sourceFile}：项目源码已变化，请刷新后再选择方案`);
  }
  const sourceFile = matches[0].sourceFile;
  const file = files.find((entry) => entry.rel === sourceFile);
  if (!file) throw new Error(`${sourceFile}：批注源文件不属于当前受编译输入`);

  const raw = readCompilationFile(file.abs, "utf8");
  const located = annotationBlockBody(raw, sourceFile);
  const document = parseDocument(located.body, { uniqueKeys: true });
  if (document.errors.length) throw new Error(`${sourceFile}：workspace-annotations YAML 无法解析：${document.errors[0].message}`);
  const parsed = document.toJS();
  if (!parsed || !Array.isArray(parsed.annotations)) throw new Error(`${sourceFile}：annotations 必须是数组`);
  const recordIndexes = [];
  parsed.annotations.forEach((record, index) => {
    if (record?.key === annotationKey) recordIndexes.push(index);
  });
  if (recordIndexes.length !== 1) throw new Error(`${sourceFile}：YAML record ${annotationKey} 必须唯一存在`);
  const recordIndex = recordIndexes[0];
  if (!parsed.annotations[recordIndex] || !Object.hasOwn(parsed.annotations[recordIndex], "selectedSolutionId")) {
    throw new Error(`${sourceFile}：YAML record ${annotationKey} 缺少 selectedSolutionId`);
  }
  document.setIn(["annotations", recordIndex, "selectedSolutionId"], solutionId);
  const newline = located.block.includes("\r\n") ? "\r\n" : "\n";
  const newBody = document.toString().replace(/\r?\n/g, newline).replace(/\s+$/, "");
  const trailingNewline = /(?:\r?\n)$/.test(located.block) ? newline : "";
  const newBlock = `\`\`\`workspace-annotations${newline}${newBody}${newline}\`\`\`${trailingNewline}`;
  const replacementContents = Buffer.concat([
    located.buffer.subarray(0, located.range[0]),
    Buffer.from(newBlock, "utf8"),
    located.buffer.subarray(located.range[1]),
  ]).toString("utf8");
  const contentsByRel = new Map([[sourceFile, replacementContents]]);
  const nextSourceRevision = computeSourceRevision(files, contentsByRel);
  const candidateAnnotations = parseSourceAnnotations(docsDir, files, contentsByRel);
  if (candidateAnnotations.sourceAnnotationDiagnostics.length) {
    throw new Error(candidateAnnotations.sourceAnnotationDiagnostics[0]);
  }
  const candidate = Object.freeze({
    expectedSourceRevision: model.sourceRevision,
    sourceFile,
    replacementContents,
    source: model.source,
    sourceMap: model.sourceMap,
    sourceAnnotations: candidateAnnotations.sourceAnnotations,
    nextSourceRevision,
  });
  preparedCandidates.add(candidate);
  candidateRoots.set(candidate, path.resolve(docsDir));
  return candidate;
}

function canonicalInputPath(sourceFile, docsDir, files) {
  if (typeof sourceFile !== "string" || !sourceFile || sourceFile.includes("\\") || path.posix.isAbsolute(sourceFile)) return null;
  if (path.posix.normalize(sourceFile) !== sourceFile || sourceFile.split("/").includes("..")) return null;
  const entry = files.find((file) => file.rel === sourceFile);
  if (!entry) return null;
  const root = path.resolve(docsDir);
  const absolute = path.resolve(root, ...sourceFile.split("/"));
  const relative = path.relative(root, absolute);
  if (!relative || relative.startsWith("..") || path.isAbsolute(relative) || absolute !== path.resolve(entry.abs)) return null;
  return entry;
}

/** Compare source revision and atomically replace one source file. */
function commitSourceUpdate(docsDir, candidate) {
  const invalid = (message) => ({ ok: false, kind: "invalid-candidate", diagnostics: [message] });
  if (!candidate || typeof candidate !== "object" || !preparedCandidates.has(candidate)) {
    return invalid("候选不是由当前 ProjectDocuments 生成");
  }
  if (path.resolve(docsDir) !== candidateRoots.get(candidate)) {
    return invalid("候选所属项目路径与提交目标不一致");
  }
  let files;
  try {
    files = collectCompilationFiles(docsDir);
  } catch (error) {
    return { ok: false, kind: "write-error", diagnostics: [error.message] };
  }
  const target = canonicalInputPath(candidate.sourceFile, docsDir, files);
  if (!target) return invalid(`${String(candidate.sourceFile)}：目标路径不是规范的当前受编译输入`);
  let currentRevision;
  try {
    currentRevision = computeSourceRevision(files);
  } catch (error) {
    return { ok: false, kind: "write-error", diagnostics: [error.message] };
  }
  if (currentRevision !== candidate.expectedSourceRevision) {
    return { ok: false, kind: "conflict", sourceRevision: currentRevision };
  }
  const expectedNext = computeSourceRevision(files, new Map([[candidate.sourceFile, candidate.replacementContents]]));
  if (expectedNext !== candidate.nextSourceRevision) return invalid("候选源码修订不匹配");

  const dir = path.dirname(target.abs);
  const temp = path.join(dir, `.${path.basename(target.abs)}.${process.pid}.${crypto.randomUUID()}.tmp`);
  let fd;
  try {
    const mode = fs.statSync(target.abs).mode & 0o777;
    fd = fs.openSync(temp, "wx", mode);
    fs.writeFileSync(fd, candidate.replacementContents, "utf8");
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = undefined;
    fs.renameSync(temp, target.abs);
    preparedCandidates.delete(candidate);
    candidateRoots.delete(candidate);
    return { ok: true, sourceRevision: candidate.nextSourceRevision };
  } catch (error) {
    if (fd !== undefined) {
      try { fs.closeSync(fd); } catch {}
    }
    try { fs.rmSync(temp, { force: true }); } catch {}
    return { ok: false, kind: "write-error", diagnostics: [`${candidate.sourceFile}：原子替换失败：${error.message}`] };
  }
}

module.exports = {
  collectCompilationFiles,
  computeSourceRevision,
  parseSourceAnnotations,
  prepareAnnotationSelectionWrite,
  commitSourceUpdate,
  stripAnnotationFences,
  scanFences,
  literalRegions,
};
