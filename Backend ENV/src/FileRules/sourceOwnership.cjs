"use strict";

const fs = require("node:fs");
const { readDocumentFile } = require("../shared/documentFiles.cjs");
const path = require("node:path");

const SOURCE_FILE_RE = /\.(?:[cm]?[jt]sx?|css)$/;

function patternRegex(pattern) {
  const marker = "__DOUBLE_STAR__";
  const escaped = String(pattern || "")
    .replace(/\\/g, "/")
    .replace(/[.+?^${}()|[\]\\]/g, "\\$&")
    .replace(/\*\*/g, marker)
    .replace(/\*/g, "[^/]*")
    .replaceAll(marker, ".*");
  return new RegExp(`^${escaped}$`);
}

function isSymlinkPath(absolute) {
  try {
    return fs.lstatSync(absolute).isSymbolicLink();
  } catch {
    return false;
  }
}

function listSourceFiles(projectDir) {
  const files = [];
  const walk = (relativeDir) => {
    const absoluteDir = path.join(projectDir, relativeDir);
    if (!fs.existsSync(absoluteDir) || isSymlinkPath(absoluteDir)) return;
    for (const entry of fs.readdirSync(absoluteDir, { withFileTypes: true })) {
      if (entry.isSymbolicLink()) continue;
      const relative = path.posix.join(relativeDir.replace(/\\/g, "/"), entry.name);
      if (entry.isDirectory()) walk(relative);
      else if (SOURCE_FILE_RE.test(entry.name)) files.push(relative);
    }
  };
  // 根 src 只为诊断历史遗留文件；合法源码根必须属于一个 Environment。
  walk("src");
  for (const entry of fs.readdirSync(projectDir, { withFileTypes: true })) {
    if (!entry.isDirectory() || !/ ENV$/.test(entry.name)) continue;
    walk(`${entry.name}/src`);
  }
  return files.sort();
}

/**
 * F-03：项目自有源码树（根 src 与各 Environment/src）禁止符号链接。枚举遇到的任何
 * symlink（文件、目录、断链）都是硬布局诊断；不遍历、不计数其目标。返回相对路径供
 * buildSourceOwnershipIndex 产出可定位诊断。
 */
function listSourceSymlinks(projectDir) {
  const links = [];
  const walk = (relativeDir) => {
    const absoluteDir = path.join(projectDir, relativeDir);
    if (isSymlinkPath(absoluteDir)) { links.push(relativeDir.replace(/\\/g, "/")); return; }
    if (!fs.existsSync(absoluteDir)) return;
    for (const entry of fs.readdirSync(absoluteDir, { withFileTypes: true })) {
      const relative = path.posix.join(relativeDir.replace(/\\/g, "/"), entry.name);
      if (entry.isSymbolicLink()) links.push(relative);
      else if (entry.isDirectory()) walk(relative);
    }
  };
  walk("src");
  for (const entry of fs.readdirSync(projectDir, { withFileTypes: true })) {
    if (!entry.isDirectory() || !/ ENV$/.test(entry.name)) continue;
    walk(`${entry.name}/src`);
  }
  return links.sort();
}

function canonicalPath(projectDir, file) {
  const absolute = path.resolve(projectDir, file);
  try {
    return fs.realpathSync(absolute);
  } catch {
    return absolute;
  }
}

function environmentName(file) {
  const match = String(file || "").match(/^([^/]+ ENV)\/src\//);
  return match ? match[1] : "";
}

function sourceScope(file) {
  const match = String(file || "").match(/^([^/]+ ENV)\/src\/([^/]+)(?:\/(.*))?$/);
  if (!match) return { environment: "", kind: "invalid", domain: "" };
  const [, environment, first, rest] = match;
  if (!rest) return { environment, kind: "public", domain: "" };
  if (first === "shared") return { environment, kind: "shared", domain: "" };
  return { environment, kind: "domain", domain: first };
}

function sourceLineCount(projectDir, file) {
  const text = readDocumentFile(path.join(projectDir, file), "utf8");
  if (!text.length) return 0;
  const normalized = text.replace(/\r\n?/g, "\n");
  return normalized.split("\n").length - (normalized.endsWith("\n") ? 1 : 0);
}

function ownerRecords(environments) {
  const owners = [];
  for (const environment of environments) {
    for (const domain of environment.parts?.domains || []) {
      owners.push({
        environment,
        domain,
        document: domain,
        ownerId: `${domain.name}.md`,
      });
      for (const document of domain.documents || []) {
        owners.push({ environment, domain, document, ownerId: document.id });
      }
    }
  }
  return owners;
}

/**
 * 建立唯一的源码归属索引。只有内部设计可以成为 owner，Domain 主文档不能认领源码；一个
 * owner 可认领多个源码，但一个真实源码只能出现一次。
 */
function buildSourceOwnershipIndex(projectDir, environments, options = {}) {
  const sourceFiles = listSourceFiles(projectDir);
  const claimsByCanonicalPath = new Map();
  const coveredCanonicalPaths = new Set();
  const errors = [];
  const declaredDomains = new Map(
    environments.map((environment) => [
      environment.name,
      new Set((environment.parts?.domains || []).map((domain) => domain.name)),
    ]),
  );
  for (const file of sourceFiles) {
    if (file.startsWith("src/")) {
      errors.push(`源码缺少 Environment 归属：${file}；必须迁入 <Environment>/src/`);
    }
    if (/\.(?:test|spec)\.[^/]+$/.test(file)) {
      errors.push(`测试文件不得位于 src/：${file}`);
    }
    const scope = sourceScope(file);
    if (scope.kind === "public") errors.push(`源码不得位于 src 根部：${file}；必须位于 Domain 或 shared 目录`);
    if (options.enforceDomainLayout && scope.kind === "domain" && !declaredDomains.get(scope.environment)?.has(scope.domain)) {
      errors.push(`源码不属于已声明 Domain：${file}（首级目录 ${scope.domain}）`);
    }
  }
  for (const link of listSourceSymlinks(projectDir)) {
    errors.push(`源码树禁止符号链接：${link}`);
  }
  for (const environment of environments) {
    const dir = path.join(projectDir, environment.name, "src");
    if (!fs.existsSync(dir)) continue;
    for (const entry of fs.readdirSync(dir, {withFileTypes:true})) {
      if (options.enforceDomainLayout && entry.isDirectory() && entry.name !== "shared" && !declaredDomains.get(environment.name)?.has(entry.name)) {
        const diagnostic = `src 一级目录必须是 Domain 或 shared：${environment.name}/src/${entry.name}`;
        errors.push(diagnostic);
      }
    }
  }
  const appDir = path.join(projectDir, "UI ENV", "app");
  const checkAdapters = dir => {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, {withFileTypes:true})) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) checkAdapters(file);
      else if (/\.[cm]?[jt]sx?$/.test(entry.name)) {
        const source = readDocumentFile(file, "utf8");
        const rest = source.replace(/import\s+[\s\S]*?;|export\s*\{[^}]*\}\s*from\s*["'][^"']+["']\s*;|export\s+const\s+(?:dynamic|runtime|revalidate|maxDuration)\s*=\s*(?:["'][^"']+["']|\d+)\s*;/g, "").trim();
        if (rest) errors.push(`框架入口必须是薄转发清单：${path.relative(projectDir,file)}`);
      }
    }
  };
  checkAdapters(appDir);
  const owners = ownerRecords(environments);

  for (const record of owners) {
    const { environment, domain, document, ownerId } = record;
    const resolved = [];
    const pending = [];
    document.sourceClaims = [];
    errors.push(...(document.sourceChangeErrors || []).map(message => `${environment.name}/${domain.name}/${ownerId}: ${message}`));
    if (document === domain && (document.implementationFiles || []).length) {
      errors.push(`Domain 主文件不得认领源码：${environment.name}/${domain.name}/${ownerId}；请移入内部设计`);
      document.resolvedImplementationFiles = [];
      document.resolvedImplementationFileStats = [];
      continue;
    }
    for (const pattern of document.implementationFiles || []) {
      if (!/^[^/]+ ENV\/src\//.test(pattern)) {
        errors.push(`${environment.name}/${domain.name}/${ownerId}: 实现文件必须位于 Environment/src/：${pattern}`);
        continue;
      }
      const scope = sourceScope(pattern);
      if (pattern.includes("\\") || pattern.includes("\0") || path.posix.normalize(pattern) !== pattern || path.isAbsolute(pattern)) {
        errors.push(`非法实现路径：${pattern}`); continue;
      }
      if (scope.environment !== environment.name) {
        errors.push(`源码跨 Environment 认领：${pattern} 属于 ${scope.environment || "无 Environment"}，不能由 ${environment.name}/${domain.name}/${ownerId} 认领`); continue;
      }
      if (scope.kind === "invalid" || scope.kind === "public") {
        errors.push(`源码不得位于 src 根部：${pattern}；必须位于 Domain 或 shared 目录`); continue;
      }
      if (scope.kind === "domain" && scope.domain !== domain.name) {
        errors.push(`源码跨 Domain 认领：${pattern} 属于 ${scope.domain}，不能由 ${environment.name}/${domain.name}/${ownerId} 认领`); continue;
      }
      if (!pattern.includes("*") && isSymlinkPath(path.join(projectDir, pattern))) {
        errors.push(`${environment.name}/${domain.name}/${ownerId}: 精确认领目标为符号链接，fail-closed：${pattern}`); continue;
      }
      const matcher = patternRegex(pattern);
      const matches = sourceFiles.filter((file) => matcher.test(file));
      if (!matches.length && !pattern.includes("*") && fs.existsSync(path.join(projectDir, pattern))) {
        matches.push(pattern);
      }
      if (!matches.length) {
        errors.push(`${environment.name}/${domain.name}/${ownerId}: 实现文件不存在：${pattern}`);
        pending.push({ path: pattern, status: "pending", kind: pattern.includes("*") ? "pattern" : "file", lineCount: null });
        const key = pattern.includes("*") ? `pattern:${pattern}` : canonicalPath(projectDir, pattern);
        const claims = claimsByCanonicalPath.get(key) || [];
        claims.push({ file: pattern, owner: `${environment.name}/${domain.name}/${ownerId}`, pattern });
        claimsByCanonicalPath.set(key, claims);
      }
      for (const file of matches) {
        if (!resolved.includes(file)) resolved.push(file);
        const sourceEnvironment = environmentName(file);
        if (!sourceEnvironment || sourceEnvironment !== environment.name) {
          errors.push(
            `源码跨 Environment 认领：${file} 属于 ${sourceEnvironment || "无 Environment"}，不能由 ${environment.name}/${domain.name}/${ownerId} 认领`,
          );
        }
        const scope = sourceScope(file);
        if (scope.kind === "domain" && scope.domain !== domain.name) {
          errors.push(`源码跨 Domain 认领：${file} 属于 ${scope.domain}，不能由 ${environment.name}/${domain.name}/${ownerId} 认领`);
        }
        const canonical = canonicalPath(projectDir, file);
        coveredCanonicalPaths.add(canonical);
        const claims = claimsByCanonicalPath.get(canonical) || [];
        claims.push({
          file,
          owner: `${environment.name}/${domain.name}/${ownerId}`,
          pattern,
        });
        claimsByCanonicalPath.set(canonical, claims);
      }
    }
    const fileStats = resolved
      .map((file) => ({ file, lineCount: sourceLineCount(projectDir, file) }))
      .sort((a, b) => b.lineCount - a.lineCount || a.file.localeCompare(b.file));
    document.sourceClaims = [
      ...fileStats.map(({ file, lineCount }) => ({path: file, status: "existing", kind: "file", lineCount})),
      ...new Map(pending.map(claim => [claim.path, claim])).values(),
    ];
    document.resolvedImplementationFiles = fileStats.map(({ file }) => file);
    document.resolvedImplementationFileStats = fileStats.map(({ file, lineCount }) => ({
      path: file,
      lineCount,
    }));
  }

  for (const record of owners) {
    for (const pending of record.document.sourceClaims || []) {
      if (pending.status !== "pending" || pending.kind !== "file") continue;
      const key = canonicalPath(projectDir, pending.path);
      for (const other of owners) {
        for (const pattern of other.document.implementationFiles || []) {
          if (!pattern.includes("*") || !patternRegex(pattern).test(pending.path)) continue;
          if (sourceScope(pattern).environment !== other.environment.name || (sourceScope(pattern).kind === "domain" && sourceScope(pattern).domain !== other.domain.name)) continue;
          const claims = claimsByCanonicalPath.get(key) || [];
          const owner = `${other.environment.name}/${other.domain.name}/${other.ownerId}`;
          if (!claims.some(claim => claim.owner === owner && claim.pattern === pattern)) claims.push({file:pending.path,owner,pattern});
          claimsByCanonicalPath.set(key, claims);
        }
      }
    }
  }
  validateChangePlans(projectDir, owners, errors);

  for (const claims of claimsByCanonicalPath.values()) {
    if (claims.length <= 1) continue;
    errors.push(
      `源码重复认领：${claims[0].file} ← ${claims
        .map((claim) => `${claim.owner}（${claim.pattern}）`)
        .join("、")}`,
    );
  }

  return { sourceFiles, owners, claimsByCanonicalPath, coveredCanonicalPaths, errors };
}


function validateChangePlans(projectDir, owners, errors) {
  const designOwners = new Map(owners.filter(record => record.document !== record.domain).map(record => [`_docs/${record.document.path}`, record]));
  const ids = new Set();
  const targets = new Map();
  function validPath(file, record) {
    const scope = sourceScope(file);
    return typeof file === "string" && !file.includes("*") && !file.includes("\\") && !file.includes("\0") && path.posix.normalize(file) === file &&
      scope.environment === record.environment.name && (scope.kind === "shared" || (scope.kind === "domain" && scope.domain === record.domain.name));
  }
  function owned(file, record) { return (record.document.implementationFiles || []).some(pattern => patternRegex(pattern).test(file)); }
  for (const record of owners) {
    for (const change of record.document.sourceChanges || []) {
      const label = `${record.environment.name}/${record.domain.name}/${record.ownerId} 源码变更 ${change.id}`;
      if (ids.has(change.id)) errors.push(`${label}: 重复 id`);
      ids.add(change.id);
      if (!validPath(change.path, record) || (!(change.status === "completed" && ["delete", "move"].includes(change.action)) && change.status !== "cancelled" && !owned(change.path, record))) { errors.push(`${label}: 源路径非法或未由当前设计认领：${change.path}`); continue; }
      const sourceExists = fs.existsSync(path.join(projectDir, change.path));
      if (change.action === "move") {
        const targetOwner = designOwners.get(change.targetDesign);
        if (!targetOwner || !validPath(change.target, targetOwner) || !owned(change.target, targetOwner)) { errors.push(`${label}: 移动目标非法或目标设计未认领：${change.target}`); continue; }
        if (change.path === change.target) errors.push(`${label}: 移动源目标相同`);
        if (change.status !== "cancelled") {
          const key = canonicalPath(projectDir, change.target);
          if (targets.has(key)) errors.push(`${label}: 移动目标与 ${targets.get(key)} 冲突`);
          targets.set(key, change.id);
        }
        const targetExists = fs.existsSync(path.join(projectDir, change.target));
        if (change.status === "completed" && (sourceExists || !targetExists)) errors.push(`${label}: completed 与实际移动状态不一致`);
        if ((change.status === "pending" || change.status === "in-progress") && targetExists) errors.push(`${label}: 移动目标已存在，不能覆盖`);
      } else if (change.status === "completed") {
        if (change.action === "delete" && sourceExists) errors.push(`${label}: completed 删除的文件仍存在`);
        if (["create", "modify", "keep"].includes(change.action) && !sourceExists) errors.push(`${label}: completed 的文件不存在`);
      }
    }
  }
}

module.exports = {
  buildSourceOwnershipIndex,
  canonicalPath,
  environmentName,
  sourceScope,
  listSourceFiles,
  patternRegex,
  sourceLineCount,
};
