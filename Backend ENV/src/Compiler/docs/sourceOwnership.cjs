"use strict";

const fs = require("node:fs");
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

function listSourceFiles(projectDir) {
  const files = [];
  const walk = (relativeDir) => {
    const absoluteDir = path.join(projectDir, relativeDir);
    if (!fs.existsSync(absoluteDir)) return;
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
  if (environment === "UI ENV" && first === "app") {
    return { environment, kind: "framework", domain: "Layout" };
  }
  return { environment, kind: "domain", domain: first };
}

function sourceLineCount(projectDir, file) {
  const text = fs.readFileSync(path.join(projectDir, file), "utf8");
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
 * 建立唯一的源码归属索引。Domain 主文档与内部设计是同级 owner；一个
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
    if (options.enforceDomainLayout && scope.kind === "domain" && !declaredDomains.get(scope.environment)?.has(scope.domain)) {
      errors.push(`源码不属于已声明 Domain：${file}（首级目录 ${scope.domain}）`);
    }
  }
  const owners = ownerRecords(environments);

  for (const record of owners) {
    const { environment, domain, document, ownerId } = record;
    const resolved = [];
    for (const pattern of document.implementationFiles || []) {
      if (!/^[^/]+ ENV\/src\//.test(pattern)) {
        errors.push(`${environment.name}/${domain.name}/${ownerId}: 实现文件必须位于 Environment/src/：${pattern}`);
        continue;
      }
      const matcher = patternRegex(pattern);
      const matches = sourceFiles.filter((file) => matcher.test(file));
      if (!matches.length && !pattern.includes("*") && fs.existsSync(path.join(projectDir, pattern))) {
        matches.push(pattern);
      }
      if (!matches.length) {
        errors.push(`${environment.name}/${domain.name}/${ownerId}: 实现文件不存在：${pattern}`);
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
        const isDomainMain = document === domain;
        if (scope.kind === "public" && !isDomainMain) {
          errors.push(`内部设计不得认领 Environment 公共源码：${file} ← ${environment.name}/${domain.name}/${ownerId}`);
        } else if (scope.kind === "framework") {
          if (!(isDomainMain && environment.name === "UI ENV" && domain.name === "Layout")) {
            errors.push(`UI 框架入口只能由 UI ENV/Layout 主文件认领：${file} ← ${environment.name}/${domain.name}/${ownerId}`);
          }
        } else if (scope.kind === "domain" && scope.domain !== domain.name) {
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
    document.resolvedImplementationFiles = fileStats.map(({ file }) => file);
    document.resolvedImplementationFileStats = fileStats.map(({ file, lineCount }) => ({
      path: file,
      lineCount,
    }));
  }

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

module.exports = {
  buildSourceOwnershipIndex,
  canonicalPath,
  environmentName,
  sourceScope,
  listSourceFiles,
  patternRegex,
  sourceLineCount,
};
