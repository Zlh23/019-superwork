// Ownership baselines are captured from the working tree only after explicit review.
"use strict";

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { createHash } = require("node:crypto");

function git(cwd, args, input) {
  const result = spawnSync("git", ["-C", cwd, ...args], {
    input,
    encoding: input === undefined ? "utf8" : undefined,
    maxBuffer: 64 * 1024 * 1024,
    windowsHide: true,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error((result.stderr || result.stdout || `git ${args[0]} failed`).toString().trim());
  return result.stdout;
}

function repositoryRoot(projectDir) {
  const root = git(projectDir, ["rev-parse", "--show-toplevel"]).trim();
  const realRoot = fs.realpathSync(root);
  const realProject = fs.realpathSync(projectDir);
  if (realProject !== realRoot && !realProject.startsWith(`${realRoot}${path.sep}`)) {
    throw new Error("项目目录不在其 Git 工作区内");
  }
  return realRoot;
}

function captureSourceBaseline(projectDir, sourcePath, raw) {
  const root = repositoryRoot(projectDir);
  const absolute = path.resolve(projectDir, ...sourcePath.split("/"));
  if (absolute !== projectDir && !absolute.startsWith(`${projectDir}${path.sep}`)) throw new Error("源码路径越出项目目录");
  const relative = path.relative(root, absolute).split(path.sep).join("/");
  if (!relative || relative.startsWith("../") || path.isAbsolute(relative)) throw new Error("源码路径越出 Git 工作区");
  const oid = git(root, ["hash-object", "-w", "--stdin"], raw).toString().trim();
  if (!/^[a-f0-9]{40,64}$/.test(oid)) throw new Error("Git 未返回有效的源码基线对象 ID");
  const key = createHash("sha256").update(relative).digest("hex");
  const ref = `refs/alpha-workspace/source-baselines/${key}/${oid}`;
  try { git(root, ["update-ref", ref, oid]); }
  catch (error) {
    // The immutable ref may already exist for this exact source blob.
    const existing = git(root, ["rev-parse", "--verify", ref]).toString().trim();
    if (existing !== oid) throw error;
  }
  return oid;
}

function readBlob(projectDir, oid) {
  if (typeof oid !== "string" || !/^[a-f0-9]{40,64}$/.test(oid)) return null;
  const root = repositoryRoot(projectDir);
  try {
    if (git(root, ["cat-file", "-t", oid]).toString().trim() !== "blob") return null;
    return git(root, ["cat-file", "blob", oid]);
  } catch { return null; }
}

function lineCount(content) {
  return content.length ? content.split("\n").length - (content.endsWith("\n") ? 1 : 0) : 0;
}

function hashRange(content, [start, end]) {
  const lines = content.split("\n");
  return createHash("sha256").update(lines.slice(start - 1, end).join("\n"), "utf8").digest("hex");
}

function diffRuns(projectDir, baseline, current) {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "alpha-source-diff-"));
  const oldFile = path.join(tempDir, "baseline");
  const newFile = path.join(tempDir, "current");
  try {
    fs.writeFileSync(oldFile, baseline);
    fs.writeFileSync(newFile, current, "utf8");
    const root = repositoryRoot(projectDir);
    const oldCount = lineCount(baseline.toString("utf8").replace(/\r\n?/g, "\n"));
    const newCount = lineCount(current);
    const parseMap = (algorithm) => {
      const result = spawnSync("git", ["-C", root, "diff", "--no-index", "--no-ext-diff", "--no-color", "--unified=0", `--diff-algorithm=${algorithm}`, "--", oldFile, newFile], {
        encoding: "utf8", maxBuffer: 64 * 1024 * 1024, windowsHide: true,
      });
      if (result.error) throw result.error;
      if (result.status !== 0 && result.status !== 1) throw new Error((result.stderr || result.stdout || "git diff failed").trim());
      const hunks = result.stdout.split(/\r?\n/).flatMap((line) => {
        const match = line.match(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/);
        return match ? [{ oldStart: Number(match[1]), oldCount: match[2] === undefined ? 1 : Number(match[2]), newStart: Number(match[3]), newCount: match[4] === undefined ? 1 : Number(match[4]) }] : [];
      });
      const map = new Int32Array(oldCount + 1);
      let oldCursor = 1;
      let newCursor = 1;
      for (const hunk of hunks) {
        const oldUnchangedEnd = hunk.oldCount === 0 ? hunk.oldStart : hunk.oldStart - 1;
        const newUnchangedEnd = hunk.newCount === 0 ? hunk.newStart : hunk.newStart - 1;
        const oldLength = oldUnchangedEnd - oldCursor + 1;
        const newLength = newUnchangedEnd - newCursor + 1;
        if (oldLength !== newLength) throw new Error("Git diff 行映射不一致");
        for (let offset = 0; offset < oldLength; offset += 1) map[oldCursor + offset] = newCursor + offset;
        oldCursor = hunk.oldStart + (hunk.oldCount === 0 ? 1 : hunk.oldCount);
        newCursor = hunk.newStart + (hunk.newCount === 0 ? 1 : hunk.newCount);
      }
      const tailOld = oldCount - oldCursor + 1;
      const tailNew = newCount - newCursor + 1;
      if (tailOld !== tailNew) throw new Error("Git diff 末尾行映射不一致");
      for (let offset = 0; offset < tailOld; offset += 1) map[oldCursor + offset] = newCursor + offset;
      return map;
    };
    const primary = parseMap("myers");
    if (baseline.equals(Buffer.from(current, "utf8"))) return { runs: oldCount ? [{ oldStart: 1, oldEnd: oldCount, newStart: 1 }] : [], ambiguousRanges: [], oldCount, newCount };
    const alternate = parseMap("histogram");
    const runs = [];
    const ambiguousLines = [];
    let runStart = 0;
    let runNewStart = 0;
    let previousNew = 0;
    for (let oldLine = 1; oldLine <= oldCount; oldLine += 1) {
      const mapped = primary[oldLine] > 0 && primary[oldLine] === alternate[oldLine] ? primary[oldLine] : 0;
      if (primary[oldLine] !== alternate[oldLine] && (primary[oldLine] > 0 || alternate[oldLine] > 0)) ambiguousLines.push(oldLine);
      if (mapped > 0 && (runStart === 0 || mapped === previousNew + 1)) {
        if (runStart === 0) { runStart = oldLine; runNewStart = mapped; }
        previousNew = mapped;
      } else {
        if (runStart > 0) runs.push({ oldStart: runStart, oldEnd: oldLine - 1, newStart: runNewStart });
        runStart = 0; previousNew = 0;
        if (mapped > 0) { runStart = oldLine; runNewStart = mapped; previousNew = mapped; }
      }
    }
    if (runStart > 0) runs.push({ oldStart: runStart, oldEnd: oldCount, newStart: runNewStart });
    return { runs, ambiguousRanges: mergeRanges(ambiguousLines.map(line => [line, line])), oldCount, newCount };
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

function mapRange(range, runs) {
  const [start, end] = range;
  const mapped = [];
  for (const run of runs) {
    const overlapStart = Math.max(start, run.oldStart);
    const overlapEnd = Math.min(end, run.oldEnd);
    if (overlapStart <= overlapEnd) {
      const newStart = run.newStart + overlapStart - run.oldStart;
      mapped.push([newStart, newStart + overlapEnd - overlapStart]);
    }
  }
  return mapped;
}

function mergeRanges(ranges) {
  const sorted = ranges.filter(([start, end]) => start <= end).sort((a, b) => a[0] - b[0]);
  const merged = [];
  for (const range of sorted) {
    const previous = merged.at(-1);
    if (previous && range[0] <= previous[1] + 1) previous[1] = Math.max(previous[1], range[1]);
    else merged.push([...range]);
  }
  return merged;
}

function complementRanges(ranges, count) {
  const output = [];
  let next = 1;
  for (const [start, end] of mergeRanges(ranges)) {
    if (next < start) output.push([next, start - 1]);
    next = Math.max(next, end + 1);
  }
  if (next <= count) output.push([next, count]);
  return output;
}

function projectSourceOwnership(projectDir, sourcePath, record, currentContent) {
  if (!record || Array.isArray(record) || !record.baselineBlob) return null;
  const baselineRaw = readBlob(projectDir, record.baselineBlob);
  if (!baselineRaw) return { valid: false, reason: "Git 源码基线对象不可读取" };
  const baselineContent = baselineRaw.toString("utf8").replace(/\r\n?/g, "\n");
  const baselineLineCount = lineCount(baselineContent);
  let diff;
  try { diff = diffRuns(projectDir, Buffer.from(baselineContent, "utf8"), currentContent); }
  catch (error) { return { valid: false, reason: `Git 行映射失败：${error instanceof Error ? error.message : String(error)}` }; }
  if (diff.oldCount !== baselineLineCount || diff.newCount !== lineCount(currentContent)) return { valid: false, reason: "Git 行映射与源码行数不一致" };

  const projectedClaims = [];
  const mappedRanges = [];
  let deletedClaimLines = 0;
  let ambiguousClaimLines = 0;
  let baselineHashesMatch = true;
  let hashesKnown = true;
  const segmentHashMatches = [];
  for (const claim of record.claims || []) {
    const ranges = [];
    const pseudocodeSegments = [];
    for (let index = 0; index < (claim.ranges || []).length; index += 1) {
      const range = claim.ranges[index];
      const hasHash = typeof claim.segmentHashes?.[index] === "string";
      hashesKnown &&= hasHash;
      const matchesBaseline = hasHash && claim.segmentHashes[index] === hashRange(baselineContent, range);
      segmentHashMatches.push(matchesBaseline);
      if (!matchesBaseline) baselineHashesMatch = false;
      const mapped = matchesBaseline ? mapRange(range, diff.runs) : [];
      const mappedCount = mapped.reduce((sum, [start, end]) => sum + end - start + 1, 0);
      const unmappedCount = Math.max(0, range[1] - range[0] + 1 - mappedCount);
      const ambiguousCount = (diff.ambiguousRanges || []).reduce((sum, [ambiguousStart, ambiguousEnd]) => {
        const overlapStart = Math.max(range[0], ambiguousStart);
        const overlapEnd = Math.min(range[1], ambiguousEnd);
        return sum + Math.max(0, overlapEnd - overlapStart + 1);
      }, 0);
      ambiguousClaimLines += ambiguousCount;
      deletedClaimLines += Math.max(0, unmappedCount - ambiguousCount);
      ranges.push(...mapped);
      mappedRanges.push(...mapped);
    }
    for (const segment of claim.pseudocodeSegments || []) {
      const mapped = mapRange(segment.range, diff.runs);
      for (const range of mapped) pseudocodeSegments.push({ ...segment, range });
    }
    projectedClaims.push({ ...claim, ranges: mergeRanges(ranges), pseudocodeSegments });
  }
  const stableRanges = mergeRanges(mappedRanges);
  return {
    valid: true,
    baselineLineCount,
    newLineCount: diff.newCount,
    projectedClaims,
    stableRanges,
    pendingRanges: complementRanges(stableRanges, diff.newCount),
    deletedClaimLines,
    ambiguousClaimLines,
    baselineHashesMatch,
    hashesKnown,
    segmentHashMatches,
    baselineContent,
    currentShaMatchesBaseline: record.sha256 === createHash("sha256").update(baselineRaw).digest("hex"),
  };
}

module.exports = { captureSourceBaseline, projectSourceOwnership, hashRange, lineCount };
