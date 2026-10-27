"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { captureSourceBaseline, projectSourceOwnership, hashRange } = require("./sourceGitBaseline.cjs");

const TEST_FILE_RE = /(?:\.(?:test|spec)\.[cm]?[jt]sx?|^test_.*\.py$|_test\.py$)/;
const TEST_CALL_RE = /\b(?:test|it|specify)\s*\(/g;

function maskNonCode(source) {
  const chars = source.split("");
  let state = "code";
  let quote = "";
  for (let i = 0; i < chars.length; i += 1) {
    const current = source[i];
    const next = source[i + 1];
    if (state === "line-comment") {
      if (current === "\n") state = "code";
      else chars[i] = " ";
      continue;
    }
    if (state === "block-comment") {
      if (current === "*" && next === "/") {
        chars[i] = chars[i + 1] = " ";
        i += 1;
        state = "code";
      } else if (current !== "\n") chars[i] = " ";
      continue;
    }
    if (state === "string") {
      if (current !== "\n") chars[i] = " ";
      if (current === "\\") {
        if (source[i + 1] !== "\n") chars[i + 1] = " ";
        i += 1;
      } else if (current === quote) state = "code";
      continue;
    }
    if (current === "/" && next === "/") {
      chars[i] = chars[i + 1] = " ";
      i += 1;
      state = "line-comment";
    } else if (current === "/" && next === "*") {
      chars[i] = chars[i + 1] = " ";
      i += 1;
      state = "block-comment";
    } else if (current === "/" && canStartRegexLiteral(source, i)) {
      chars[i] = " ";
      let inCharacterClass = false;
      let escaped = false;
      for (i += 1; i < source.length; i += 1) {
        const regexCharacter = source[i];
        if (regexCharacter === "\n") { i -= 1; break; }
        chars[i] = " ";
        if (escaped) { escaped = false; continue; }
        if (regexCharacter === "\\") { escaped = true; continue; }
        if (regexCharacter === "[") { inCharacterClass = true; continue; }
        if (regexCharacter === "]") { inCharacterClass = false; continue; }
        if (regexCharacter === "/" && !inCharacterClass) {
          while (/[a-z]/i.test(source[i + 1] || "")) {
            i += 1;
            chars[i] = " ";
          }
          break;
        }
      }
    } else if (current === "'" || current === '"' || current === "`") {
      quote = current;
      chars[i] = " ";
      state = "string";
    }
  }
  return chars.join("");
}

function canStartRegexLiteral(source, index) {
  let previous = index - 1;
  while (previous >= 0 && /\s/.test(source[previous])) previous -= 1;
  if (previous < 0 || /[([{:;,=!?&|+*%^~<>-]/.test(source[previous])) return true;
  const prefix = source.slice(0, previous + 1).match(/([A-Za-z_$][\w$]*)$/)?.[1];
  return ["return", "throw", "case", "delete", "void", "typeof", "instanceof", "in", "of", "yield", "await"].includes(prefix);
}

function stringArgument(source, index) {
  let cursor = index;
  while (/\s/.test(source[cursor] || "")) cursor += 1;
  const quote = source[cursor];
  if (quote !== "'" && quote !== '"' && quote !== "`") return null;
  const start = ++cursor;
  let escaped = false;
  while (cursor < source.length) {
    const current = source[cursor];
    if (!escaped && current === quote) {
      const raw = source.slice(start, cursor);
      if (quote === '"') {
        try { return JSON.parse(`"${raw}"`); } catch { return raw; }
      }
      return raw.replace(/\\([\\'"`])/g, "$1");
    }
    if (!escaped && current === "\\") escaped = true;
    else escaped = false;
    cursor += 1;
  }
  return null;
}

function callSourceRange(code, start) {
  const open = code.indexOf("(", start);
  if (open < 0) return null;
  const stack = [];
  const expected = { "(": ")", "[": "]", "{": "}" };
  for (let index = open; index < code.length; index += 1) {
    const token = code[index];
    if (token in expected) stack.push(expected[token]);
    else if (token === ")" || token === "]" || token === "}") {
      if (stack.at(-1) !== token) return null;
      stack.pop();
      if (stack.length === 0) return [start, index + 1];
    }
  }
  return null;
}

function environmentDirectory(environment) {
  const name = environment?.name;
  if (typeof name !== "string" || !name.trim() || name.includes("\\") || name.includes("\0") ||
      name !== path.posix.basename(name) || name === "." || name === "..") return "";
  return name;
}

function walk(directory, relative, files) {
  let entries;
  try { entries = fs.readdirSync(directory, { withFileTypes: true }); }
  catch { return; }
  for (const entry of entries) {
    const absolute = path.join(directory, entry.name);
    const file = path.posix.join(relative, entry.name);
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) walk(absolute, file, files);
    else if (entry.isFile() && TEST_FILE_RE.test(entry.name)) files.push(file);
  }
}

function pythonTests(content) {
  const lines = content.split("\n");
  const tests = [];
  for (let index = 0; index < lines.length; index += 1) {
    const match = lines[index].match(/^(\s*)def\s+(test_[A-Za-z0-9_]+)\s*\(/);
    if (!match) continue;
    const indent = match[1].length;
    let end = index + 1;
    while (end < lines.length) {
      const line = lines[end];
      if (line.trim() && !line.trimStart().startsWith("#")) {
        const nextIndent = line.length - line.trimStart().length;
        if (nextIndent <= indent) break;
      }
      end += 1;
    }
    tests.push({ name: match[2], ranges: [[index + 1, index + 1]], sourceRanges: [[index + 1, end]], source: lines.slice(index, end).join("\n") });
  }
  return tests;
}

function testInventory(projectDir, environments = []) {
  const files = new Map();
  for (const environment of environments) {
    const base = environmentDirectory(environment);
    if (!base) continue;
    const found = [];
    const relative = `${base}/test`;
    walk(path.join(projectDir, ...relative.split("/")), relative, found);
    if (environments.length === 1) walk(path.join(projectDir, "tests"), "tests", found);
    for (const file of found) {
      let raw;
      try { raw = fs.readFileSync(path.join(projectDir, ...file.split("/"))); }
      catch { continue; }
      const content = raw.toString("utf8").replace(/\r\n?/g, "\n");
      const tests = file.endsWith(".py") ? pythonTests(content) : [];
      if (!file.endsWith(".py")) {
        const code = maskNonCode(content);
        for (const match of code.matchAll(TEST_CALL_RE)) {
          const start = match.index ?? 0;
          const name = stringArgument(content, start + match[0].length);
          if (!name?.trim()) continue;
          const line = content.slice(0, start).split("\n").length;
          const sourceRange = callSourceRange(code, start);
          const sourceStart = sourceRange?.[0] ?? start;
          let sourceEnd = sourceRange?.[1] ?? start + match[0].length;
          if (content[sourceEnd] === ";") sourceEnd += 1;
          const sourceStartLine = content.slice(0, sourceStart).split("\n").length;
          const sourceEndLine = content.slice(0, sourceEnd).split("\n").length;
          tests.push({ name: name.trim(), ranges: [[line, line]], sourceRanges: [[sourceStartLine, sourceEndLine]], source: content.slice(sourceStart, sourceEnd) });
        }
      }
      files.set(file, {
        path: file,
        sha256: createHash("sha256").update(raw).digest("hex"),
        lineCount: content.length ? content.split("\n").length - (content.endsWith("\n") ? 1 : 0) : 0,
        content,
        tests,
      });
    }
  }
  return files;
}

function ownerKey(owner) {
  return JSON.stringify([owner?.aspect, owner?.groupTitle, owner?.featureSummary]);
}

function ownerIndex(environments) {
  const owners = new Map();
  for (const environment of environments) for (const domain of environment.parts?.domains || environment.domains || []) {
    const documents = domain.documents || (domain.aspects || []).map((aspect) => ({
      aspect: aspect.aspect,
      reading: { featureGroups: aspect.featureGroups || [] },
    }));
    for (const document of documents) {
    const aspect = `${environment.name}.${domain.name}.${document.aspect}`;
    for (const group of document.reading?.featureGroups || []) for (const feature of group.features || []) {
      if (feature?.summary) owners.set(ownerKey({ aspect, groupTitle: group.title, featureSummary: feature.summary }), {
        owner: { kind: "feature", aspect, groupTitle: group.title, featureSummary: feature.summary },
        future: feature.isFuture === true,
      });
    }
  }
  }
  for (const environment of environments) for (const domain of environment.parts?.domains || environment.domains || []) for (const feature of domain.externalInterfaces || []) {
    const aspect = `${environment.name}.${domain.name}`;
    owners.set(ownerKey({ aspect, groupTitle: "外部接口", featureSummary: feature.summary }), {
      owner: { kind: "feature", aspect, groupTitle: "外部接口", featureSummary: feature.summary },
      future: feature.isFuture === true,
    });
  }
  return owners;
}

function buildTestOwnershipIndex(projectDir, environments, ownership = {}) {
  const inventory = testInventory(projectDir, environments);
  const owners = ownerIndex(environments);
  const prefixes = environments.map((environment) => {
    const base = environmentDirectory(environment);
    return base ? `${base}/test/` : "";
  }).filter(Boolean);
  if (environments.length === 1) prefixes.push("tests/");
  const scopedOwnership = ownership || {};
  const warnings = [];
  const claimedTests = new Set();
  const testedOwners = new Set();
  const projectedClaims = new Map();

  for (const [file, record] of Object.entries(scopedOwnership)) {
    const actual = inventory.get(file);
    if (!actual) { warnings.push(`测试认领目标不存在或不是受支持的测试文件：${file}`); continue; }
    if (!record || typeof record !== "object" || typeof record.sha256 !== "string" || !/^[a-f0-9]{64}$/.test(record.sha256) || !Array.isArray(record.claims) || !record.claims.length) {
      warnings.push(`测试认领记录无效：${file}`); continue;
    }
    let projectedTests = new Map();
    if (record.baselineBlob) {
      const synthetic = { baselineBlob: record.baselineBlob, sha256: record.sha256, claims: [] };
      const storedTests = [];
      for (const claim of record.claims) for (const test of claim.tests || []) {
        if (Array.isArray(test.sourceRanges) && Array.isArray(test.segmentHashes) && Array.isArray(test.declarationHashes)) {
          const declarationIndex = synthetic.claims.length;
          synthetic.claims.push({ owner: claim.owner, ranges: test.ranges, segmentHashes: test.declarationHashes });
          const sourceIndex = synthetic.claims.length;
          synthetic.claims.push({ owner: claim.owner, ranges: test.sourceRanges, segmentHashes: test.segmentHashes });
          storedTests.push({ test, declarationIndex, sourceIndex });
        }
      }
      const projected = projectSourceOwnership(projectDir, file, synthetic, actual.content);
      if (!projected?.valid) warnings.push(`测试文件 Git 基线无法可靠读取或映射，请复核测试认领：${file}${projected?.reason ? `（${projected.reason}）` : ""}`);
      else {
        for (const stored of storedTests) projectedTests.set(stored.test, {
          ranges: projected.projectedClaims[stored.declarationIndex]?.ranges || [],
          sourceRanges: projected.projectedClaims[stored.sourceIndex]?.ranges || [],
          hashMatches: projected.segmentHashMatches[stored.declarationIndex] === true && projected.segmentHashMatches[stored.sourceIndex] === true,
        });
      }
    } else if (record.sha256 !== actual.sha256) warnings.push(`测试文件自上次确认后已变化，请重新检查测试认领：${file}`);
    const seen = new Set();
    for (const claim of record.claims) {
      const key = ownerKey(claim?.owner);
      const owner = owners.get(key);
      if (!owner || claim?.owner?.kind !== "feature") { warnings.push(`测试必须由现存 Feature 直接认领：${file}`); continue; }
      if (seen.has(key)) { warnings.push(`同一测试文件对同一 Feature 存在重复认领：${file}`); continue; }
      seen.add(key);
      if (!Array.isArray(claim.tests) || !claim.tests.length) { warnings.push(`测试认领没有测试用例：${file} → ${claim.owner.featureSummary}`); continue; }
      for (const test of claim.tests) {
        const projection = projectedTests.get(test);
        const mappedDeclaration = projection?.ranges?.length ? projection.ranges : test?.ranges;
        const discovered = actual.tests.find((item) => item.name === test?.name && JSON.stringify(item.ranges) === JSON.stringify(mappedDeclaration));
        if (!discovered) { warnings.push(`认领的测试用例不存在：${file} → ${test?.name || "（无名称）"}`); continue; }
        const identity = `${file}\0${test?.name}\0${JSON.stringify(discovered.ranges)}`;
        if (record.baselineBlob && (!projection?.hashMatches || JSON.stringify(projection.sourceRanges) !== JSON.stringify(discovered.sourceRanges))) {
          warnings.push(`测试用例源码自上次确认后已变化，请复核该用例：${file} → ${test.name}`);
        }
        const missingFields = [["scenario", "场景标题"], ["input", "示例输入"], ["expectedOutput", "预期输出"], ["evidence", "验证依据"]]
          .filter(([field]) => typeof test[field] !== "string" || !test[field].trim())
          .map(([, label]) => label);
        if (missingFields.length) warnings.push(`测试用例缺少必填内容（${missingFields.join("、")}）：${file} → ${test.name}`);
        if (claimedTests.has(identity)) { warnings.push(`测试用例被多个 Feature 重复认领：${file} → ${test.name}`); continue; }
        if (!Array.isArray(mappedDeclaration) || mappedDeclaration.length !== 1 || JSON.stringify(mappedDeclaration[0]) !== JSON.stringify(discovered.ranges[0])) {
          warnings.push(`测试用例行号与实际声明不一致：${file} → ${test.name}`); continue;
        }
        claimedTests.add(identity);
        const projectedOwner = projectedClaims.get(key) || { owner: claim.owner, tests: [] };
        projectedOwner.tests.push({ ...test, ranges: discovered.ranges, sourceRanges: discovered.sourceRanges });
        projectedClaims.set(key, projectedOwner);
        testedOwners.add(key);
      }
    }
  }

  const unclaimed = [];
  for (const [file, record] of inventory) for (const test of record.tests) {
    if (!claimedTests.has(`${file}\0${test.name}\0${JSON.stringify(test.ranges)}`)) unclaimed.push(`${file} → ${test.name}`);
  }
  if (unclaimed.length) warnings.push(`有 ${unclaimed.length} 个测试用例尚未关联 Feature，例如：${unclaimed.slice(0, 3).join("；")}`);
  const untested = [...owners].filter(([key, owner]) => !owner.future && !testedOwners.has(key)).map(([, owner]) => `${owner.owner.aspect}「${owner.owner.featureSummary}」`);
  if (untested.length) warnings.push(`有 ${untested.length} 个当前 Feature 尚无测试认领，例如：${untested.slice(0, 3).join("；")}`);
  return { inventory, owners, warnings, projectedClaims: [...projectedClaims.values()] };
}

function createTestOwnershipRecord(projectDir, file, actual, claims) {
  const baselineBlob = captureSourceBaseline(projectDir, file, Buffer.from(actual.content, "utf8"));
  const enrichedClaims = claims.map((claim) => ({
    ...claim,
    tests: claim.tests.map((test) => {
      const discovered = actual.tests.find((item) => item.name === test.name && JSON.stringify(item.ranges) === JSON.stringify(test.ranges));
      if (!discovered) throw new Error(`测试用例不存在：${test.name}`);
      return {
        ...test,
        declarationHashes: discovered.ranges.map((range) => hashRange(actual.content, range)),
        sourceRanges: discovered.sourceRanges,
        segmentHashes: discovered.sourceRanges.map((range) => hashRange(actual.content, range)),
      };
    }),
  }));
  return { sha256: actual.sha256, baselineBlob, claims: enrichedClaims };
}

module.exports = { buildTestOwnershipIndex, testInventory, ownerIndex, ownerKey, maskNonCode, callSourceRange, createTestOwnershipRecord };
