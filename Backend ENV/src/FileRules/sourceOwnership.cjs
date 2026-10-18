"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { readDocumentFile } = require("../shared/documentFiles.cjs");

const SOURCE_FILE_RE = /\.(?:[cm]?[jt]sx?|css|md)$/;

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

function hasSymlinkAncestor(projectDir, relativeDir, links) {
  const segments = relativeDir.split("/");
  let current = "";
  for (const segment of segments) {
    current = current ? `${current}/${segment}` : segment;
    const absolute = path.join(projectDir, current);
    if (isSymlink(absolute)) {
      links.push(current);
      return true;
    }
  }
  return false;
}

function readWorkspaceEnvironments(projectDir) {
  const projectFile = path.join(projectDir, ".Alpha_Workspace", "project.json");
  try {
    const project = JSON.parse(readDocumentFile(projectFile, "utf8"));
    return Array.isArray(project.environments) ? project.environments : [];
  } catch {
    return [];
  }
}

function environmentDirectory(environment) {
  const name = environment?.name;
  if (typeof name !== "string" || !name.trim() || name.includes("\\") || name.includes("\0") ||
      name !== path.posix.basename(name) || name === "." || name === "..") return "";
  if (environment.scope === "demo") return `.Demo/${name}`;
  return name;
}

function sourceInventory(projectDir, environments = readWorkspaceEnvironments(projectDir)) {
  const files = [], links = [];
  if (!hasSymlinkAncestor(projectDir, "src", links)) walk(projectDir, "src", files, links);
  for (const environment of environments) {
    const base = environmentDirectory(environment);
    const sourceRoot = base ? `${base}/src` : "";
    if (sourceRoot && !hasSymlinkAncestor(projectDir, sourceRoot, links)) walk(projectDir, sourceRoot, files, links);
  }
  return { files: files.sort(), links: links.sort() };
}

function sourceEnvironment(file, environments) {
  return environments.filter((environment) => {
    const base = environmentDirectory(environment);
    return base && file.startsWith(`${base}/src/`);
  }).sort((left, right) => environmentDirectory(right).length - environmentDirectory(left).length)[0]?.name || "";
}

function sourceDomain(file, environments) {
  const environment = environments.find((item) => item.name === sourceEnvironment(file, environments));
  const base = environmentDirectory(environment);
  return base ? file.slice(`${base}/src/`.length).split("/")[0] || "" : "";
}

function lineCount(projectDir, file) {
  const text = readDocumentFile(path.join(projectDir, file), "utf8").replace(/\r\n?/g, "\n");
  return text.length ? text.split("\n").length - (text.endsWith("\n") ? 1 : 0) : 0;
}

function hasDirectory(projectDir, relativePath) {
  try { return fs.lstatSync(path.join(projectDir, relativePath)).isDirectory(); }
  catch { return false; }
}

function validateSourceDirectories(projectDir, environments) {
  const warnings=[];
  for(const environment of environments) {
    const base=environmentDirectory(environment);
    if(!base)continue;
    if(!hasDirectory(projectDir,base))warnings.push(`${environment.name}: Environment 目录不存在：${base}`);
    const sourceRoot=`${base}/src`;
    if(!hasDirectory(projectDir,sourceRoot))warnings.push(`${environment.name}: Environment 源码目录不存在：${sourceRoot}`);
    for(const domain of environment.parts?.domains || []) {
      const name=domain.name;
      if(typeof name!=="string" || !name.trim() || name!==path.posix.basename(name) || name==="." || name===".." || name.includes("\\") || name.includes("\0"))continue;
      const domainDirectory=`${sourceRoot}/${name}`;
      if(!hasDirectory(projectDir,domainDirectory))warnings.push(`${environment.name}.${name}: Domain 源码目录不存在：${domainDirectory}`);
    }
  }
  return warnings;
}

function ownerRecords(environments) {
  return environments.flatMap((environment) => (environment.parts?.domains || []).flatMap((domain) =>
    (domain.documents || []).map((document) => ({
      environment, domain, document,
      ownerPath: `${environment.name}.${domain.name}.${document.aspect}`,
    })),
  ));
}

function readSourceOwnership(value, warnings) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    warnings.push("project.json 缺少有效的 sourceOwnership 对象");
    return {};
  }
  return value;
}

function buildSourceOwnershipIndex(projectDir, environments, options = {}) {
  const { files: sourceFiles, links } = sourceInventory(projectDir, environments);
  const warnings = validateSourceDirectories(projectDir,environments);
  const sourceMap = readSourceOwnership(options.sourceOwnership, warnings);
  const owners = ownerRecords(environments);
  const ownerByPath = new Map();
  for (const record of owners) {
    ownerByPath.set(record.ownerPath, record);
  }
  const claimsByPath = new Map();
  const sourceSet = new Set(sourceFiles);

  for (const file of sourceFiles) {
    if (!sourceEnvironment(file, environments)) warnings.push(`源码必须位于已登记 Environment 的 src/：${file}`);
    if (/\.(?:test|spec)\.[^/]+$/.test(file)) warnings.push(`测试文件不得位于 src/：${file}`);
    const domain = sourceDomain(file, environments);
    if (!domain) warnings.push(`源码不得位于 src 根部：${file}；必须位于 Domain 或 shared 目录`);
    if (options.enforceDomainLayout && domain && domain !== "shared" &&
        !environments.some((environment) => environment.parts?.domains?.some((item) => item.name === domain))) {
      warnings.push(`src 一级目录必须属于已声明 Domain：${file}`);
    }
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
    return [ownerPath, []];
  }));
  for (const [file, aspectPaths] of Object.entries(sourceMap)) {
    if (file.includes("\\") || file.includes("\0") || path.posix.normalize(file) !== file || path.posix.isAbsolute(file)) {
      warnings.push(`非法源码路径：${file}`);
      continue;
    }
    if (!sourceSet.has(file)) {
      warnings.push(`源码映射目标不存在或不是受支持的源码文件：${file}`);
      continue;
    }
    if (!Array.isArray(aspectPaths) || aspectPaths.length === 0) {
      warnings.push(`源码必须至少映射到一个 Aspect：${file}`);
      continue;
    }
    const uniqueAspects = new Set();
    for (const aspectPath of aspectPaths) {
      if (typeof aspectPath !== "string" || uniqueAspects.has(aspectPath)) {
        warnings.push(`源码映射中的 Aspect path 无效或重复：${file} → ${String(aspectPath)}`);
        continue;
      }
      uniqueAspects.add(aspectPath);
      const owner = ownerByPath.get(aspectPath);
      if (!owner) {
        warnings.push(`源码映射的 Aspect 不存在：${file} → ${aspectPath}`);
        continue;
      }
      const environment = sourceEnvironment(file, environments);
      if (environment !== owner.environment.name) {
        warnings.push(`源码跨 Environment 认领：${file} → ${aspectPath}`);
        continue;
      }
      const domain = sourceDomain(file, environments);
      if (domain && domain !== owner.domain.name && domain !== "shared") {
        warnings.push(`源码跨 Domain 认领：${file} 属于 ${domain}，不能由 ${aspectPath} 认领`);
        continue;
      }
      filesByOwner.get(owner.ownerPath).push(file);
      const claims = claimsByPath.get(file) || [];
      claims.push(owner.ownerPath);
      claimsByPath.set(file, claims);
    }
  }

  for (const file of sourceFiles) {
    if (!claimsByPath.has(file)) warnings.push(`源码未被任何 Aspect 认领：${file}`);
  }
  for (const [ownerPath, files] of filesByOwner) {
    const record = ownerByPath.get(ownerPath);
    const stats = [...new Set(files)].map((file) => ({ file, lineCount: lineCount(projectDir, file) }))
      .sort((left, right) => right.lineCount - left.lineCount || left.file.localeCompare(right.file));
    record.document.resolvedImplementationFiles = stats.map(({ file }) => file);
    record.document.resolvedImplementationFileStats = stats.map(({ file, lineCount: count }) => ({ path: file, lineCount: count }));
  }

  return { sourceFiles, owners, claimsByPath, warnings };
}

module.exports = { buildSourceOwnershipIndex, listSourceFiles: (projectDir) => sourceInventory(projectDir).files };
