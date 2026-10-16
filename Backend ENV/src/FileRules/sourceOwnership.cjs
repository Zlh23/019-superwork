"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { readDocumentFile } = require("../shared/documentFiles.cjs");

const SOURCE_FILE_RE = /\.(?:[cm]?[jt]sx?|css)$/;
const SOURCE_MAP = "__SourceMap.json";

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

function sourceInventory(projectDir) {
  const files = [], links = [];
  walk(projectDir, "src", files, links);
  for (const entry of fs.readdirSync(projectDir, { withFileTypes: true })) {
    if (entry.isDirectory() && / ENV$/.test(entry.name)) {
      walk(projectDir, `${entry.name}/src`, files, links);
    }
  }
  return { files: files.sort(), links: links.sort() };
}

function sourceEnvironment(file) {
  return file.match(/^([^/]+ ENV)\/src\//)?.[1] || "";
}

function sourceDomain(file) {
  const match = file.match(/^[^/]+ ENV\/src\/([^/]+)\//);
  return match?.[1] || "";
}

function lineCount(projectDir, file) {
  const text = readDocumentFile(path.join(projectDir, file), "utf8").replace(/\r\n?/g, "\n");
  return text.length ? text.split("\n").length - (text.endsWith("\n") ? 1 : 0) : 0;
}

function ownerRecords(environments) {
  return environments.flatMap((environment) => (environment.parts?.domains || []).flatMap((domain) =>
    (domain.documents || []).map((document) => ({
      environment, domain, document,
      ownerId: `${environment.name}/${domain.name}/${document.id}`,
    })),
  ));
}

function readSourceMap(docsDir, errors) {
  const file = path.join(docsDir, SOURCE_MAP);
  if (!fs.existsSync(file)) {
    errors.push(`缺少源码映射文件：${SOURCE_MAP}`);
    return {};
  }
  try {
    if (isSymlink(file) || !fs.realpathSync(file).startsWith(`${fs.realpathSync(docsDir)}${path.sep}`)) {
      throw new Error("文件路径越界或为符号链接");
    }
    const value = JSON.parse(readDocumentFile(file, "utf8"));
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("顶层必须是对象");
    return value;
  } catch (error) {
    errors.push(`${SOURCE_MAP} 无法读取：${error instanceof Error ? error.message : "JSON 格式错误"}`);
    return {};
  }
}

function buildSourceOwnershipIndex(projectDir, environments, options = {}) {
  const docsDir = options.docsDir || path.join(projectDir, "_docs");
  const { files: sourceFiles, links } = sourceInventory(projectDir);
  const errors = [];
  const sourceMap = readSourceMap(docsDir, errors);
  const owners = ownerRecords(environments);
  const ownerById = new Map(owners.map((record) => [record.ownerId, record]));
  const claimsByPath = new Map();
  const sourceSet = new Set(sourceFiles);

  for (const file of sourceFiles) {
    if (!sourceEnvironment(file)) errors.push(`源码必须位于 <Environment>/src/：${file}`);
    if (/\.(?:test|spec)\.[^/]+$/.test(file)) errors.push(`测试文件不得位于 src/：${file}`);
    const domain = sourceDomain(file);
    if (!domain) errors.push(`源码不得位于 src 根部：${file}；必须位于 Domain 或 shared 目录`);
    if (options.enforceDomainLayout && domain && domain !== "shared" &&
        !environments.some((environment) => environment.parts?.domains?.some((item) => item.name === domain))) {
      errors.push(`src 一级目录必须属于已声明 Domain：${file}`);
    }
  }
  for (const link of links) errors.push(`源码树禁止符号链接：${link}`);

  const appDir = path.join(projectDir, "UI ENV", "app");
  const checkAdapters = (dir) => {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) checkAdapters(file);
      else if (/\.[cm]?[jt]sx?$/.test(entry.name)) {
        const source = readDocumentFile(file, "utf8");
        const body = source.replace(/import\s+[\s\S]*?;|export\s*\{[^}]*\}\s*from\s*["'][^"']+["']\s*;|export\s+const\s+(?:dynamic|runtime|revalidate|maxDuration)\s*=\s*(?:["'][^"']+["']|\d+)\s*;/g, "").trim();
        if (body) errors.push(`框架入口必须是薄转发清单：${path.relative(projectDir, file)}`);
      }
    }
  };
  checkAdapters(appDir);

  const filesByOwner = new Map(owners.map(({ document, ownerId }) => {
    document.resolvedImplementationFiles = [];
    document.resolvedImplementationFileStats = [];
    return [ownerId, []];
  }));
  for (const [file, aspectIds] of Object.entries(sourceMap)) {
    if (file.includes("\\") || file.includes("\0") || path.posix.normalize(file) !== file || path.posix.isAbsolute(file)) {
      errors.push(`非法源码路径：${file}`);
      continue;
    }
    if (!sourceSet.has(file)) {
      errors.push(`源码映射目标不存在或不是受支持的源码文件：${file}`);
      continue;
    }
    if (!Array.isArray(aspectIds) || aspectIds.length === 0) {
      errors.push(`源码必须至少映射到一个 Aspect：${file}`);
      continue;
    }
    const uniqueAspects = new Set();
    for (const aspectId of aspectIds) {
      if (typeof aspectId !== "string" || uniqueAspects.has(aspectId)) {
        errors.push(`源码映射中的 Aspect 无效或重复：${file} → ${String(aspectId)}`);
        continue;
      }
      uniqueAspects.add(aspectId);
      const owner = ownerById.get(aspectId);
      if (!owner) {
        errors.push(`源码映射的 Aspect 不存在：${file} → ${aspectId}`);
        continue;
      }
      const environment = sourceEnvironment(file);
      if (environment !== owner.environment.name) {
        errors.push(`源码跨 Environment 认领：${file} → ${aspectId}`);
        continue;
      }
      const domain = sourceDomain(file);
      if (domain && domain !== owner.domain.name && domain !== "shared") {
        errors.push(`源码跨 Domain 认领：${file} 属于 ${domain}，不能由 ${aspectId} 认领`);
        continue;
      }
      filesByOwner.get(aspectId).push(file);
      const claims = claimsByPath.get(file) || [];
      claims.push(aspectId);
      claimsByPath.set(file, claims);
    }
  }

  for (const file of sourceFiles) {
    if (!claimsByPath.has(file)) errors.push(`源码未被任何 Aspect 认领：${file}`);
  }
  for (const [ownerId, files] of filesByOwner) {
    const record = ownerById.get(ownerId);
    const stats = [...new Set(files)].map((file) => ({ file, lineCount: lineCount(projectDir, file) }))
      .sort((left, right) => right.lineCount - left.lineCount || left.file.localeCompare(right.file));
    record.document.resolvedImplementationFiles = stats.map(({ file }) => file);
    record.document.resolvedImplementationFileStats = stats.map(({ file, lineCount: count }) => ({ path: file, lineCount: count }));
  }

  return { sourceFiles, owners, claimsByPath, errors };
}

module.exports = { buildSourceOwnershipIndex, listSourceFiles: (projectDir) => sourceInventory(projectDir).files };
