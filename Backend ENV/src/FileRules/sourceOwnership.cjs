"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { readDocumentFile } = require("../shared/documentFiles.cjs");
const { projectSourceOwnership } = require("./sourceGitBaseline.cjs");

const SOURCE_FILE_RE = /\.(?:[cm]?[jt]sx?|css|md|py|service)$/;

function isSymlink(absolute) {
  try { return fs.lstatSync(absolute).isSymbolicLink(); }
  catch { return false; }
}

function walk(projectDir, relativeDir, files, links) {
  const absoluteDir = path.join(projectDir, relativeDir);
  if (isSymlink(absoluteDir)) { links.push(relativeDir); return; }
  if (!fs.existsSync(absoluteDir)) return;
  for (const entry of fs.readdirSync(absoluteDir, { withFileTypes: true })) {
    const relative = path.posix.join(relativeDir.replace(/\\/g, "/"), entry.name);
    if (entry.isSymbolicLink()) links.push(relative);
    else if (entry.isDirectory()) walk(projectDir, relative, files, links);
    else if (SOURCE_FILE_RE.test(entry.name)) files.push(relative);
  }
}

function walkPythonSources(projectDir, relativeDir, files, links) {
  const absoluteDir = path.join(projectDir, relativeDir);
  if (isSymlink(absoluteDir)) { links.push(relativeDir); return; }
  if (!fs.existsSync(absoluteDir)) return;
  for (const entry of fs.readdirSync(absoluteDir, { withFileTypes: true })) {
    const relative = path.posix.join(relativeDir.replace(/\\/g, "/"), entry.name);
    if (entry.isSymbolicLink()) links.push(relative);
    else if (entry.isDirectory()) {
      if (![".git", ".Alpha_Workspace", "__pycache__", "docs", "tests", "test", ".venv", "venv"].includes(entry.name)) {
        walkPythonSources(projectDir, relative, files, links);
      }
    } else if (entry.isFile() && (/\.py$/i.test(entry.name) || /\.i3\.conf\.example$/i.test(entry.name) || /\.service$/i.test(entry.name))) files.push(relative);
  }
}

function hasSymlinkAncestor(projectDir, relativeDir, links) {
  const segments = relativeDir.split("/");
  let current = "";
  for (const segment of segments) {
    current = current ? `${current}/${segment}` : segment;
    const absolute = path.join(projectDir, current);
    if (isSymlink(absolute)) { links.push(current); return true; }
  }
  return false;
}

function readWorkspaceEnvironments(projectDir) {
  const projectFile = path.join(projectDir, ".Alpha_Workspace", "project.json");
  try {
    const project = JSON.parse(readDocumentFile(projectFile, "utf8"));
    return Array.isArray(project.environments) ? project.environments : [];
  } catch { return []; }
}

function environmentDirectory(environment) {
  const name = environment?.name;
  if (typeof name !== "string" || !name.trim() || name.includes("\\") || name.includes("\0") ||
      name !== path.posix.basename(name) || name === "." || name === "..") return "";
  return name;
}

function sourceInventory(projectDir, environments = readWorkspaceEnvironments(projectDir), { includeSharedRoot = true } = {}) {
  const files = [], links = [];
  if (includeSharedRoot && !hasSymlinkAncestor(projectDir, "src", links)) walk(projectDir, "src", files, links);
  for (const environment of environments) {
    const base = environmentDirectory(environment);
    const sourceRoot = base ? `${base}/src` : "";
    if (sourceRoot && !hasSymlinkAncestor(projectDir, sourceRoot, links)) walk(projectDir, sourceRoot, files, links);
  }
  // Support adopted single-environment Python repositories whose source files
  // remain in their existing package layout instead of being copied into src/.
  if (environments.length === 1) {
    for (const entry of fs.readdirSync(projectDir, { withFileTypes: true })) {
      if (entry.isSymbolicLink()) { links.push(entry.name); continue; }
      if (entry.isDirectory() && ![".git", ".Alpha_Workspace", "docs", "tests", "test", ".venv", "venv"].includes(entry.name)) {
        walkPythonSources(projectDir, entry.name, files, links);
      } else if (entry.isFile() && /\.py$/i.test(entry.name)) files.push(entry.name);
    }
    for (const relative of ["i3pwr.i3.conf.example", "systemd/i3pwr.service"]) {
      const absolute = path.join(projectDir, relative);
      if (fs.existsSync(absolute) && fs.statSync(absolute).isFile()) files.push(relative);
    }
  }
  return { files: files.sort(), links: links.sort() };
}

function sourceEnvironment(file, environments) {
  const match = environments.filter((environment) => {
    const base = environmentDirectory(environment);
    return base && file.startsWith(`${base}/src/`);
  }).sort((left, right) => environmentDirectory(right).length - environmentDirectory(left).length)[0];
  if (match) return match.name;
  return environments.length === 1 && /(?:\.py|\.i3\.conf\.example|\.service)$/i.test(file) && !file.startsWith("tests/") ? environments[0].name : "";
}

function sourceDomain(file, environments) {
  const environment = environments.find((item) => item.name === sourceEnvironment(file, environments));
  const base = environmentDirectory(environment);
  if (base && file.startsWith(`${base}/src/`)) return file.slice(`${base}/src/`.length).split("/")[0] || "";
  return /(?:\.py|\.i3\.conf\.example|\.service)$/i.test(file) ? "shared" : "";
}

function readSource(projectDir, file) {
  const raw = fs.readFileSync(path.join(projectDir, file));
  const content = raw.toString("utf8").replace(/\r\n?/g, "\n");
  return {
    content,
    lineCount: content.length ? content.split("\n").length - (content.endsWith("\n") ? 1 : 0) : 0,
    sha256: createHash("sha256").update(raw).digest("hex"),
  };
}

function hashSourceRange(content, [startLine, endLine]) {
  const lines = content.split("\n");
  return createHash("sha256").update(lines.slice(startLine - 1, endLine).join("\n"), "utf8").digest("hex");
}

function hasDirectory(projectDir, relativePath) {
  try { return fs.lstatSync(path.join(projectDir, relativePath)).isDirectory(); }
  catch { return false; }
}

function validateSourceDirectories(projectDir, environments) {
  const warnings = [];
  for (const environment of environments) {
    const base = environmentDirectory(environment);
    if (!base) continue;
    if (!hasDirectory(projectDir, base)) warnings.push(`${environment.name}: Environment 目录不存在：${base}`);
    const sourceRoot = `${base}/src`;
    if (!hasDirectory(projectDir, sourceRoot)) warnings.push(`${environment.name}: Environment 源码目录不存在：${sourceRoot}`);
    for (const domain of environment.parts?.domains || []) {
      const name = domain.name;
      if (typeof name !== "string" || !name.trim() || name !== path.posix.basename(name) || name === "." || name === ".." || name.includes("\\") || name.includes("\0")) continue;
      const domainDirectory = `${sourceRoot}/${name}`;
      if (!hasDirectory(projectDir, domainDirectory)) warnings.push(`${environment.name}.${name}: Domain 源码目录不存在：${domainDirectory}`);
    }
  }
  return warnings;
}

function ownerRecords(environments) {
  return environments.flatMap((environment) => (environment.parts?.domains || []).flatMap((domain) =>
    [
      ...(domain.documents || []).map((document) => ({ environment, domain, document, ownerPath: `${environment.name}.${domain.name}.${document.aspect}` })),
      ...((domain.externalInterfaces?.length) ? [{ environment, domain, document: { aspect: "外部接口", reading: { featureGroups: [{ title: "外部接口", features: domain.externalInterfaces }] } }, ownerPath: `${environment.name}.${domain.name}` }] : []),
    ],
  ));
}

function ownerAspectPath(claim) {
  return claim?.owner?.aspect || claim?.aspect || "";
}

function featureOwnerKey(aspect, groupTitle, featureSummary) {
  return JSON.stringify([aspect, groupTitle, featureSummary]);
}

function resolveDirectOwner(claim, ownerByPath, environments) {
  if (!claim?.owner || claim.owner.kind !== "feature") return null;
  const aspect = ownerByPath.get(claim.owner.aspect);
  if (!aspect) return null;
  const groupTitle = claim.owner.groupTitle;
  const featureSummary = claim.owner.featureSummary;
  const feature = aspect.document.reading?.featureGroups?.find((group) => group.title === groupTitle)
    ?.features?.find((item) => item.summary === featureSummary);
  const owner = { kind: "feature", aspect: claim.owner.aspect, groupTitle, featureSummary };
  return feature ? { aspect, feature, key: JSON.stringify(owner), label: `Feature「${featureSummary}」` } : null;
}

function readSourceOwnership(value, warnings) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    warnings.push("project.json 缺少有效的 sourceOwnership 对象");
    return {};
  }
  return value;
}

function validRange(range, lineCount) {
  return Array.isArray(range) && range.length === 2 && Number.isSafeInteger(range[0]) && Number.isSafeInteger(range[1]) &&
    range[0] >= 1 && range[1] >= range[0] && range[1] <= lineCount;
}

const FILE_CLAIM_WARNING_PREFIXES = [
  "非法源码路径",
  "源码映射目标不存在或不是受支持的源码文件",
  "源码认领尚未迁移为哈希与行区间格式",
  "源码认领记录无效",
  "源码自上次确认后已变化，请重新检查行区间认领",
  "源码认领代码段自上次确认后已变化，请复核该段",
  "Git 基线行映射需要复核",
  "已认领源码行在工作区中已删除",
  "源码认领 Git 行映射存在歧义",
  "旧版整文件源码摘要发生变化，无法定位到具体代码段",
  "源码认领中的直接归属或行区间无效",
  "源码认领中的 Feature 归属或行区间无效/重复",
  "源码必须由现存 Feature直接认领",
  "源码跨 Environment 认领",
  "源码跨 Domain 认领",
  "源码认领区间必须是文件行范围内的正整数闭区间",
  "源码伪代码子段不得重叠",
  "源码行被多个 Feature重复认领",
  "源码存在未被 Feature认领的行",
  "零行源码不应包含认领区间",
  "源码未被任何 Feature完整认领",
];

function fileClaimWarning(warning) {
  const separator = warning.indexOf("：");
  if (separator < 0) return null;
  const prefix = warning.slice(0, separator);
  if (!FILE_CLAIM_WARNING_PREFIXES.includes(prefix)) return null;
  const detail = warning.slice(separator + 1);
  const end = detail.search(/(?: → | 属于 | 第 \d| 共 \d+ 行|（)/);
  const file = (end < 0 ? detail : detail.slice(0, end)).trim();
  if (!file) return null;

  let issue;
  if (prefix === "源码自上次确认后已变化，请重新检查行区间认领") issue = "文件哈希已变化，需复核认领行段";
  else if (prefix === "Git 基线行映射需要复核") issue = detail.slice(file.length).trim() || "Git 基线映射无效，需复核认领";
  else if (prefix === "已认领源码行在工作区中已删除") issue = detail.slice(file.length).trim() || "已认领源码行已删除，需复核";
  else if (prefix === "源码认领 Git 行映射存在歧义") issue = detail.slice(file.length).trim() || "Git 无法唯一映射认领行，需复核";
  else if (prefix === "源码认领代码段自上次确认后已变化，请复核该段") issue = detail.slice(file.length).trim().replace(/^第 (\d+)-(\d+) 行$/, "代码段第 $1-$2 行已变化，需复核");
  else if (prefix === "旧版整文件源码摘要发生变化，无法定位到具体代码段") issue = "旧版整文件摘要变化，需一次性复核并建立代码段基线";
  else if (prefix === "源码行被多个 Feature重复认领") issue = detail.slice(file.length).trim().replace(/^第 (\d+) 行$/, "第 $1 行重复认领");
  else if (prefix === "源码存在未被 Feature认领的行") issue = detail.slice(file.length).trim().replace(/^第 (\d+)-(\d+) 行$/, "第 $1-$2 行未认领");
  else if (prefix === "源码伪代码子段不得重叠") issue = detail.slice(file.length).trim().replace(/^第 (\d+) 行$/, "第 $1 行伪代码关联重叠");
  else if (prefix === "源码未被任何 Feature完整认领") issue = "文件尚未被完整认领";
  else if (prefix === "源码认领尚未迁移为哈希与行区间格式") issue = "认领记录格式过时";
  else if (prefix === "源码认领记录无效") issue = "认领记录无效";
  else if (prefix === "源码映射目标不存在或不是受支持的源码文件") issue = "映射目标不存在或文件类型不受支持";
  else if (prefix === "源码认领中的直接归属或行区间无效") issue = "认领记录缺少有效的归属或行段";
  else if (prefix === "源码认领中的 Feature 归属或行区间无效/重复") issue = "存在无效或重复的 Feature认领";
  else if (prefix === "源码认领区间必须是文件行范围内的正整数闭区间") issue = `认领行段范围或格式无效${detail.slice(file.length).trim()}`;
  else if (prefix === "源码必须由现存 Feature直接认领") issue = `认领目标不是现存 Feature${detail.slice(file.length).trim()}`;
  else if (prefix === "源码跨 Environment 认领") issue = `认领目标属于其他 Environment${detail.slice(file.length).trim()}`;
  else if (prefix === "源码跨 Domain 认领") issue = `认领目标属于其他 Domain${detail.slice(file.length).trim()}`;
  else issue = `${prefix}${detail.slice(file.length).trim()}`;
  return { file, issue };
}

function groupFileClaimWarnings(warnings) {
  const rows = [];
  const groups = new Map();
  for (const warning of warnings) {
    const parsed = fileClaimWarning(warning);
    if (!parsed) {
      rows.push({ type: "warning", warning });
      continue;
    }
    if (!groups.has(parsed.file)) {
      groups.set(parsed.file, new Set());
      rows.push({ type: "file", file: parsed.file });
    }
    groups.get(parsed.file).add(parsed.issue);
  }
  return rows.map((row) => row.type === "warning"
    ? row.warning
    : `源码文件认领异常：${row.file}；${[...groups.get(row.file)].join("；")}`);
}

function buildSourceOwnershipIndex(projectDir, environments, options = {}) {
  const { files: sourceFiles, links } = sourceInventory(projectDir, environments, options);
  const warnings = validateSourceDirectories(projectDir, environments);
  const sourceMap = readSourceOwnership(options.sourceOwnership, warnings);
  const owners = ownerRecords(environments);
  const ownerByPath = new Map(owners.map((record) => [record.ownerPath, record]));
  const claimsByPath = new Map();
  const sourceSet = new Set(sourceFiles);
  const sourceData = new Map();

  for (const file of sourceFiles) {
    if (!sourceEnvironment(file, environments)) warnings.push(`源码必须位于已登记 Environment 的 src/：${file}`);
    if (/\.(?:test|spec)\.[^/]+$/.test(file)) warnings.push(`测试文件不得位于 src/：${file}`);
    const domain = sourceDomain(file, environments);
    if (!domain) warnings.push(`源码不得位于 src 根部：${file}；必须位于 Domain 或 shared 目录`);
    if (options.enforceDomainLayout && domain && domain !== "shared" &&
        !environments.some((environment) => environment.parts?.domains?.some((item) => item.name === domain))) {
      warnings.push(`src 一级目录必须属于已声明 Domain：${file}`);
    }
    try { sourceData.set(file, readSource(projectDir, file)); }
    catch (error) { warnings.push(`源码读取失败：${file}（${error instanceof Error ? error.message : String(error)}）`); }
  }
  for (const link of links) warnings.push(`源码树禁止符号链接：${link}`);

  const appDir = path.join(projectDir, "UI ENV", "app");
  const checkAdapters = (dir) => {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) checkAdapters(file);
      else if (/\.[cm]?[jt]sx?$/.test(entry.name)) {
        const source = readDocumentFile(file, "utf8");
        const body = source.replace(/import\s+[\s\S]*?;|export\s*\{[^}]*\}\s*from\s*["'][^"']+["']\s*;|export\s+const\s+(?:dynamic|runtime|revalidate|maxDuration)\s*=\s*(?:["'][^"']+["']|\d+)\s*;/g, "").trim();
        if (body) warnings.push(`框架入口必须是薄转发清单：${path.relative(projectDir, file)}`);
      }
    }
  };
  checkAdapters(appDir);

  const filesByOwner = new Map(owners.map(({ document, ownerPath }) => {
    document.resolvedImplementationFiles = [];
    document.resolvedImplementationFileStats = [];
    return [ownerPath, new Map()];
  }));
  const claimedFeatureKeys = new Set();
  for (const [file, record] of Object.entries(sourceMap)) {
    if (file.includes("\\") || file.includes("\0") || path.posix.normalize(file) !== file || path.posix.isAbsolute(file)) {
      warnings.push(`非法源码路径：${file}`);
      continue;
    }
    if (!sourceSet.has(file)) {
      warnings.push(`源码映射目标不存在或不是受支持的源码文件：${file}`);
      continue;
    }
    if (Array.isArray(record)) {
      warnings.push(`源码认领尚未迁移为哈希与行区间格式：${file}`);
      continue;
    }
    if (!record || typeof record !== "object" || typeof record.sha256 !== "string" || !/^[a-f0-9]{64}$/.test(record.sha256) ||
        (record.baselineBlob !== undefined && (typeof record.baselineBlob !== "string" || !/^[a-f0-9]{40,64}$/.test(record.baselineBlob))) ||
        !Array.isArray(record.claims) || record.claims.length === 0) {
      warnings.push(`源码认领记录无效：${file}`);
      continue;
    }
    const data = sourceData.get(file);
    if (!data) continue;
    const segmentHashesAvailable = record.claims.every((claim) => Array.isArray(claim?.segmentHashes) && claim.segmentHashes.length === claim.ranges?.length);
    const gitProjection = record.baselineBlob ? projectSourceOwnership(projectDir, file, record, data.content) : null;
    const gitProjectionValid = gitProjection?.valid === true;
    const legacyFileChanged = !gitProjection && !segmentHashesAvailable && record.sha256 !== data.sha256;
    if (legacyFileChanged) warnings.push(`旧版整文件源码摘要发生变化，无法定位到具体代码段：${file}`);
    if (record.baselineBlob && !gitProjectionValid) warnings.push(`Git 基线行映射需要复核：${file}（${gitProjection?.reason || "基线不可用"}）`);
    if (gitProjectionValid) {
      for (const [startLine, endLine] of gitProjection.pendingRanges) warnings.push(`Git 基线行映射需要复核：${file} 第 ${startLine}-${endLine} 行新增或无法映射`);
      if (gitProjection.deletedClaimLines > 0) warnings.push(`已认领源码行在工作区中已删除：${file} 共 ${gitProjection.deletedClaimLines} 行`);
      if (gitProjection.ambiguousClaimLines > 0) warnings.push(`源码认领 Git 行映射存在歧义：${file} 共 ${gitProjection.ambiguousClaimLines} 行`);
    }
    const ownership = [];
    const allRanges = [];
    const allPseudocodeRanges = [];
    const seenOwners = new Set();
    const featureKeysInFile = new Set();
    let validClaims = true;
    for (const [claimIndex, claim] of record.claims.entries()) {
      if (!claim || !Array.isArray(claim.ranges)) {
        warnings.push(`源码认领中的直接归属或行区间无效：${file}`); validClaims = false; continue;
      }
      const ownerPath = ownerAspectPath(claim);
      const directOwner = resolveDirectOwner(claim, ownerByPath, environments);
      const owner = directOwner?.aspect;
      const identity = JSON.stringify(claim.owner);
      if (!ownerPath || seenOwners.has(identity)) {
        warnings.push(`源码认领中的 Feature 归属或行区间无效/重复：${file}`); validClaims = false; continue;
      }
      seenOwners.add(identity);
      if (!owner) {
        warnings.push(`源码必须由现存 Feature直接认领：${file} → ${ownerPath}`);
        validClaims = false; continue;
      }
      const projectedClaim = gitProjectionValid ? gitProjection.projectedClaims[claimIndex] : claim;
      const rangesForCurrent = projectedClaim?.ranges || [];
      const environment = sourceEnvironment(file, environments);
      if (environment !== owner.environment.name) { warnings.push(`源码跨 Environment 认领：${file} → ${ownerPath}`); validClaims = false; continue; }
      const domain = sourceDomain(file, environments);
      if (domain && domain !== owner.domain.name && domain !== "shared") { warnings.push(`源码跨 Domain 认领：${file} 属于 ${domain}，不能由 ${ownerPath} 认领`); validClaims = false; continue; }
      const baselineLineCount = gitProjectionValid ? gitProjection.baselineLineCount : data.lineCount;
      if (claim.ranges.some((range) => !validRange(range, baselineLineCount))) {
        warnings.push(`源码认领区间必须是文件行范围内的正整数闭区间：${file} → ${ownerPath}`); validClaims = false; continue;
      }
      if (claim.segmentHashes !== undefined && (!Array.isArray(claim.segmentHashes) || claim.segmentHashes.length !== claim.ranges.length || claim.segmentHashes.some((hash) => typeof hash !== "string" || !/^[a-f0-9]{64}$/.test(hash)))) {
        warnings.push(`源码认领代码段摘要无效：${file} → ${ownerPath}`); validClaims = false; continue;
      }
      if (claim.pseudocodeSegments !== undefined && (!Array.isArray(claim.pseudocodeSegments) || claim.pseudocodeSegments.some((segment) =>
        !segment || typeof segment.pseudocode !== "string" || !segment.pseudocode.trim() || !validRange(segment.range, baselineLineCount) ||
        !claim.ranges.some(([start, end]) => segment.range[0] >= start && segment.range[1] <= end)))) {
        warnings.push(`源码伪代码子段必须有非空内容、有效闭区间且完整位于本 Feature的单个认领区间内：${file} → ${ownerPath}`); validClaims = false; continue;
      }
      if (rangesForCurrent.length > 0 && !/\.md$/i.test(file) && directOwner?.feature?.isFuture !== true &&
          (!Array.isArray(claim.pseudocodeSegments) || claim.pseudocodeSegments.length === 0)) {
        warnings.push(`当前 Feature认领的源码段缺少非空伪代码关联：${file} → ${ownerPath}`);
      }
      for (const segment of projectedClaim?.pseudocodeSegments || []) allPseudocodeRanges.push({ startLine: segment.range[0], endLine: segment.range[1] });
      if (rangesForCurrent.length > 0) {
        featureKeysInFile.add(featureOwnerKey(directOwner.aspect.ownerPath, directOwner.aspect.document.reading?.featureGroups?.find(group => group.features.includes(directOwner.feature))?.title || "", directOwner.feature.summary));
      }
      const changedRanges = claim.segmentHashes?.length === claim.ranges.length
        ? gitProjectionValid ? gitProjection.pendingRanges : claim.ranges.filter((range, index) => claim.segmentHashes[index] !== hashSourceRange(data.content, range))
        : [];
      const claimHasSegmentHashes = claim.segmentHashes?.length === claim.ranges.length;
      for (const [startLine, endLine] of rangesForCurrent) allRanges.push({ startLine, endLine, aspect: ownerPath });
      if (!gitProjectionValid) for (const [startLine, endLine] of changedRanges) warnings.push(`源码认领代码段自上次确认后已变化，请复核该段：${file} 第 ${startLine}-${endLine} 行`);
      ownership.push(ownerPath);
      const statsByFile = filesByOwner.get(ownerPath);
      if (statsByFile) {
        const previous = statsByFile.get(file);
        const ranges = [...(previous?.ranges || []), ...rangesForCurrent.map(([start, end]) => [start, end])];
        statsByFile.set(file, {
          path: file,
          lineCount: (previous?.lineCount || 0) + rangesForCurrent.reduce((sum, [start, end]) => sum + end - start + 1, 0),
          fileLineCount: data.lineCount,
          ranges,
          sha256: record.sha256,
          currentSha256: data.sha256,
          hashMatches: gitProjectionValid ? gitProjection.pendingRanges.length === 0 && gitProjection.deletedClaimLines === 0 && gitProjection.ambiguousClaimLines === 0 && gitProjection.baselineHashesMatch : changedRanges.length === 0 && !legacyFileChanged,
          changedRanges: [...(previous?.changedRanges || []), ...changedRanges],
          segmentHashesKnown: (previous?.segmentHashesKnown ?? true) && (gitProjectionValid ? gitProjection.hashesKnown : claimHasSegmentHashes),
          segmentHashMatches: [...(previous?.segmentHashMatches || []), ...(gitProjectionValid ? gitProjection.segmentHashMatches : claim.ranges.map((range, index) =>
            claim.segmentHashes?.[index] === undefined ? record.sha256 === data.sha256 : claim.segmentHashes[index] === hashSourceRange(data.content, range)))],
        });
      }
    }
    allRanges.sort((left, right) => left.startLine - right.startLine || left.endLine - right.endLine);
    allPseudocodeRanges.sort((left, right) => left.startLine - right.startLine || left.endLine - right.endLine);
    for (let index = 1; index < allPseudocodeRanges.length; index += 1) {
      if (allPseudocodeRanges[index].startLine <= allPseudocodeRanges[index - 1].endLine) {
        warnings.push(`源码伪代码子段不得重叠：${file} 第 ${allPseudocodeRanges[index].startLine} 行`); validClaims = false;
      }
    }
    let expectedLine = 1;
    for (const range of allRanges) {
      if (range.startLine !== expectedLine) {
        warnings.push(range.startLine < expectedLine ? `源码行被多个 Feature重复认领：${file} 第 ${range.startLine} 行` : `源码存在未被 Feature认领的行：${file} 第 ${expectedLine}-${range.startLine - 1} 行`);
        validClaims = false;
      }
      expectedLine = Math.max(expectedLine, range.endLine + 1);
    }
    if (expectedLine <= data.lineCount) { warnings.push(`源码存在未被 Feature认领的行：${file} 第 ${expectedLine}-${data.lineCount} 行`); validClaims = false; }
    if (data.lineCount === 0 && allRanges.length !== 0) { warnings.push(`零行源码不应包含认领区间：${file}`); validClaims = false; }
    if (validClaims) {
      claimsByPath.set(file, ownership);
      for (const key of featureKeysInFile) claimedFeatureKeys.add(key);
    }
  }

  for (const file of sourceFiles) {
    if (!claimsByPath.has(file) && !Array.isArray(sourceMap[file])) warnings.push(`源码未被任何 Feature完整认领：${file}`);
  }
  for (const { document, ownerPath } of owners) {
    for (const group of document.reading?.featureGroups || []) {
      for (const feature of group.features || []) {
        if (feature?.isFuture === true) continue;
        const key = featureOwnerKey(ownerPath, group.title, feature?.summary);
        if (!claimedFeatureKeys.has(key)) {
          warnings.push(`${ownerPath}: 当前 Feature「${feature?.summary || "（无摘要）"}」没有对应的源码行段`);
        }
      }
    }
  }
  for (const [ownerPath, files] of filesByOwner) {
    const document = ownerByPath.get(ownerPath).document;
    const stats = [...files.values()].sort((left, right) => right.lineCount - left.lineCount || left.path.localeCompare(right.path));
    document.resolvedImplementationFiles = stats.map(({ path: file }) => file);
    document.resolvedImplementationFileStats = stats;
  }
  return { sourceFiles, owners, claimsByPath, warnings: groupFileClaimWarnings(warnings), sourceData };
}

module.exports = { buildSourceOwnershipIndex, listSourceFiles: (projectDir) => sourceInventory(projectDir).files, readSource, hashSourceRange };
