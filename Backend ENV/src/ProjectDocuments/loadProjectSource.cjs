"use strict";

const fs = require("node:fs");
const { readCompilationFile } = require("../shared/compilationFiles.cjs");
const path = require("node:path");
const { extractFlow, splitIndent } = require("../shared/controlledFlowText.cjs");
const { sourceLineOrigins, assembleSourceWithMap } = require("./sourceMap.cjs");

const ANNOTATION_FENCE_RE = /^```workspace-annotations[ \t]*\r?\n([\s\S]*?)^```[ \t]*$/gm;

/** 装配输入移除源码批注 YAML fenced block；marker 与紧邻原文保留在源文件中。 */
function stripAnnotationFences(text) {
  return String(text || "").replace(ANNOTATION_FENCE_RE, "").replace(/\n{3,}/g, "\n\n");
}

/** 去掉 Project 里的 declare environment 块（含缩进子行），保留 bind / stage */
function stripDeclareEnvironmentBlocks(flow) {
  const lines = String(flow || "").split("\n");
  const out = [];
  let skipping = false;
  for (const raw of lines) {
    const trimmed = raw.trim();
    const indented = /^\s/.test(raw);
    if (!indented && /^declare environment\s+/.test(trimmed)) {
      skipping = true;
      continue;
    }
    if (skipping) {
      if (!indented && trimmed !== "") skipping = false;
      else continue;
    }
    if (!skipping) out.push(raw);
  }
  return out.join("\n");
}

/** Environment 文档所在目录（相对 docsDir）。 */
function envDirForFile(envFile) {
  const normalized = String(envFile || "").replace(/\\/g, "/").replace(/^\.\//, "");
  if (!normalized) return "";
  const dir = path.dirname(normalized);
  if (dir && dir !== ".") return dir;
  return normalized.replace(/\.md$/i, "");
}

const DOMAIN_RE = /^domain\s+([A-Za-z_]\w*)\s*$/;
const EVENT_RE = /^event\s+/;
const IFACE_RE =
  /^(?:behavior\s+)?([A-Za-z_]\w*)\((.*)\)(?:\s*(?:→|->)\s*(\S+))?(?:\s*\[([^\]]*)\])?\s*\{?\s*$/;

/**
 * 从 Domain 实现文件抽出 Interface 体：domain → iface → [{rel,text}]
 * 忽略 event 行（Event 只在 ENV 声明）。
 */
function extractImplBodies(domainFlow, originLines = []) {
  /** @type {Map<string, Map<string, Array<{rel:number,text:string}>>>} */
  const result = new Map();
  const lines = String(domainFlow || "").split("\n");
  let domain = null;
  let domainDepth = 0;
  let iface = null;
  let ifaceDepth = -1;
  /** @type {Array<{rel:number,text:string}>} */
  let body = [];

  function flushIface() {
    if (domain && iface) {
      if (!result.has(domain)) result.set(domain, new Map());
      result.get(domain).set(iface, body.slice());
    }
    iface = null;
    ifaceDepth = -1;
    body = [];
  }

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex++) {
    const raw = lines[lineIndex];
    const { depth, line } = splitIndent(raw);
    if (!line) {
      if (iface) body.push({ rel: 1, text: "" });
      continue;
    }
    const dm = line.match(DOMAIN_RE);
    if (dm) {
      flushIface();
      domain = dm[1];
      domainDepth = depth;
      continue;
    }
    if (!domain) continue;
    if (EVENT_RE.test(line)) {
      flushIface();
      continue;
    }
    if (line.startsWith("#") && !(iface && depth > ifaceDepth)) {
      continue;
    }
    const im = line.match(IFACE_RE);
    if (im && depth > domainDepth) {
      flushIface();
      iface = im[1];
      ifaceDepth = depth;
      body = [];
      continue;
    }
    if (iface && depth > ifaceDepth) {
      body.push({ rel: depth - ifaceDepth, text: line, origin: originLines[lineIndex] || null });
    } else if (iface && depth <= ifaceDepth) {
      flushIface();
    }
  }
  flushIface();
  return result;
}

/** ENV 声明与 Domain 内部设计中的 Interface 实现体合并为单一 flow。 */
function mergeEnvWithDomainImplsInternal(envFlow, domainFlows, envLineOrigins = []) {
  const env = String(envFlow || "").trim();
  const impls = (domainFlows || []).map((entry) => typeof entry === "string"
    ? { flow: entry, origins: [] }
    : entry).map((entry) => ({ ...entry, flow: String(entry.flow || "").trim() })).filter((entry) => entry.flow);
  if (!impls.length) {
    const origins = envLineOrigins.length ? envLineOrigins : Array(env.split("\n").length).fill(null);
    return { text: env, lines: env.split("\n").map((text, index) => ({ text, origin: origins[index] || null })) };
  }

  /** @type {Map<string, Map<string, Array<{rel:number,text:string}>>>} */
  const allBodies = new Map();
  for (const { flow, origins } of impls) {
    const m = extractImplBodies(flow, origins);
    for (const [dom, ifaces] of m) {
      if (!allBodies.has(dom)) allBodies.set(dom, new Map());
      for (const [name, body] of ifaces) {
        allBodies.get(dom).set(name, body);
      }
    }
  }

  const lines = env.split("\n");
  const out = [];
  let domain = null;
  let domainDepth = 0;

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const { depth, line } = splitIndent(raw);
    out.push({ text: raw, origin: envLineOrigins[i] || null });

    const dm = line && line.match(DOMAIN_RE);
    if (dm) {
      domain = dm[1];
      domainDepth = depth;
      continue;
    }

    const im = line && line.match(IFACE_RE);
    if (!(domain && im && depth > domainDepth)) continue;

    let hasBody = false;
    for (let j = i + 1; j < lines.length; j++) {
      const peek = splitIndent(lines[j]);
      if (!peek.line) continue;
      if (peek.depth > depth) hasBody = true;
      break;
    }
    if (hasBody) continue;

    const body = allBodies.get(domain)?.get(im[1]);
    if (!body || !body.length) continue;
    for (const row of body) {
      if (!row.text) {
        out.push({ text: "", origin: null });
        continue;
      }
      out.push({ text: " ".repeat(depth + Math.max(1, row.rel)) + row.text, origin: row.origin });
    }
  }

  return { text: out.map((entry) => entry.text).join("\n"), lines: out };
}

/** ENV declaration and Domain pseudo implementations, retaining source-line provenance. */
function mergeEnvWithDomainImpls(envFlow, domainFlows) {
  return mergeEnvWithDomainImplsInternal(envFlow, domainFlows).text;
}

function mergeEnvWithDomainImplsMapped(envFlow, envOrigins, domainFlows) {
  return mergeEnvWithDomainImplsInternal(envFlow, domainFlows, envOrigins);
}

function extractPseudoBody(markdown) {
  return (
    String(markdown || "").match(/```pseudo(?:code)?\s*\n([\s\S]*?)```/i)?.[1] || ""
  ).trim();
}

function extractDelimitedFlow(markdown) {
  const raw = String(markdown || "");
  const match = /```controlled-flow[^\n]*\r?\n([\s\S]*?)```/.exec(raw);
  if (!match) return null;
  const groupOffset = match[0].indexOf(match[1]);
  const leading = match[1].length - match[1].trimStart().length;
  const flow = match[1].trim();
  return { flow, startChar: match.index + groupOffset + leading };
}

function loadDomainFlowModelsForEnv(docsDir, envFile) {
  const envDir = envDirForFile(envFile);
  const dir = path.join(docsDir, envDir);
  if (!envDir || !fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) return [];
  const flows = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!ent.isDirectory()) continue;
    const domainDir = path.join(dir, ent.name);
    const bodyLines = [];
    const bodyOrigins = [];
    for (const file of fs.readdirSync(domainDir, { withFileTypes: true })) {
      if (!file.isFile() || !/\.md$/i.test(file.name)) continue;
      if ([`${ent.name}.md`, "types.md", "view.md"].includes(file.name)) continue;
      const abs = path.join(domainDir, file.name);
      const markdown = readCompilationFile(abs, "utf8");
      const match = /```pseudo(?:code)?\s*\n([\s\S]*?)```/i.exec(markdown);
      if (!match) continue;
      const rawBody = match[1];
      const leading = rawBody.length - rawBody.trimStart().length;
      const body = rawBody.trim();
      if (!body) continue;
      const rel = path.relative(docsDir, abs).split(path.sep).join("/");
      const originsForFile = sourceLineOrigins(body, rel, markdown, match.index + match[0].indexOf(rawBody) + leading);
      const lines = body.split("\n");
      bodyLines.push(...lines);
      bodyOrigins.push(...originsForFile);
    }
    if (bodyLines.length) flows.push({
      flow: [`domain ${ent.name}`, ...bodyLines.map((line) => `  ${line}`)].join("\n"),
      origins: [null, ...bodyOrigins],
      domain: ent.name,
    });
  }
  flows.sort((a, b) => a.domain.localeCompare(b.domain));
  return flows;
}

function projectRowsWithoutDeclareEnvironment(flow, origins) {
  const rows = [];
  let skipping = false;
  const lines = String(flow || "").split("\n");
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const trimmed = raw.trim();
    const indented = /^\s/.test(raw);
    if (!indented && /^declare environment\s+/.test(trimmed)) {
      skipping = true;
      continue;
    }
    if (skipping) {
      if (!indented && trimmed !== "") skipping = false;
      else continue;
    }
    rows.push({ text: raw, origin: origins[i] || null });
  }
  while (rows.length && !rows[0].text.trim()) rows.shift();
  while (rows.length && !rows[rows.length - 1].text.trim()) rows.pop();
  if (rows.length) {
    rows[0].text = rows[0].text.trimStart();
    rows[rows.length - 1].text = rows[rows.length - 1].text.trimEnd();
  }
  return rows;
}

function loadProjectSourceModel(docsDir) {
  const projectPath = path.join(docsDir, "__Project.md");
  const projectRaw = readCompilationFile(projectPath, "utf8");
  const envLinks = listProjectEnvironments(projectRaw, docsDir);
  const bridgeLinks = listProjectBridges(projectRaw);
  const blocks = [];

  for (const { name: bridgeName, file } of bridgeLinks) {
    const abs = path.join(docsDir, file);
    if (!fs.existsSync(abs)) throw new Error("缺少 Bridge 文档：" + file + "（" + bridgeName + "）");
    const raw = readCompilationFile(abs, "utf8");
    const extracted = extractDelimitedFlow(raw);
    if (!extracted) throw new Error("Bridge 文档无 controlled-flow：" + file);
    const origins = sourceLineOrigins(extracted.flow, file.replace(/^\.\//, ""), raw, extracted.startChar);
    blocks.push(extracted.flow.split("\n").map((text, index) => ({ text, origin: origins[index] || null })));
  }

  for (const { name: envName, file } of envLinks) {
    const abs = path.join(docsDir, file);
    if (!fs.existsSync(abs)) throw new Error("缺少 Environment 文档：" + file + "（" + envName + "）");
    const raw = readCompilationFile(abs, "utf8");
    const extracted = extractDelimitedFlow(raw);
    if (!extracted) throw new Error("Environment 文档无 controlled-flow：" + file);
    const envOrigins = sourceLineOrigins(extracted.flow, file.replace(/^\.\//, ""), raw, extracted.startChar);
    const merged = mergeEnvWithDomainImplsMapped(extracted.flow, envOrigins, loadDomainFlowModelsForEnv(docsDir, file));
    blocks.push(merged.lines);
  }

  const projectFlow = extractDelimitedFlow(projectRaw);
  const rawProjectFlow = projectFlow?.flow || "";
  const projectOrigins = projectFlow
    ? sourceLineOrigins(projectFlow.flow, "__Project.md", projectRaw, projectFlow.startChar)
    : [];
  const rest = projectRowsWithoutDeclareEnvironment(rawProjectFlow, projectOrigins);
  if (rest.length) blocks.push(rest);

  const lines = [];
  for (const block of blocks.filter((rows) => rows.some((row) => String(row.text || "").trim()))) {
    if (lines.length) lines.push({ text: "", origin: null });
    lines.push(...block);
  }
  const normalizedLines = [];
  for (const line of lines) {
    if (line.text === "" && normalizedLines[normalizedLines.length - 1]?.text === "") continue;
    normalizedLines.push(line);
  }
  const assembled = assembleSourceWithMap(normalizedLines, "```controlled-flow\n", "\n```\n");
  return assembled;
}

/**
 * 读取每个 Domain 的内部设计 `## 伪代码`。Domain 主文件固定不提供 Interface 体。
 */
function loadDomainFlowsForEnv(docsDir, envFile) {
  const envDir = envDirForFile(envFile);
  const dir = path.join(docsDir, envDir);
  if (!envDir || !fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) return [];
  const flows = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!ent.isDirectory()) continue;
    const domainDir = path.join(dir, ent.name);
    const bodies = [];
    for (const file of fs.readdirSync(domainDir, { withFileTypes: true })) {
      if (!file.isFile() || !/\.md$/i.test(file.name)) continue;
      if ([`${ent.name}.md`, "types.md", "view.md"].includes(file.name)) continue;
      const raw = readCompilationFile(path.join(domainDir, file.name), "utf8");
      const pseudo = extractPseudoBody(raw);
      if (pseudo) bodies.push(pseudo);
    }
    if (bodies.length) {
      flows.push([
        `domain ${ent.name}`,
        ...bodies.flatMap((body) => body.split("\n").map((line) => `  ${line}`)),
      ].join("\n"));
    }
  }
  flows.sort((a, b) => {
    const na = (a.match(/^domain\s+(\S+)/m) || [])[1] || "";
    const nb = (b.match(/^domain\s+(\S+)/m) || [])[1] || "";
    return na.localeCompare(nb);
  });
  return flows;
}

/** Environment 名 → 唯一文档相对路径约定：`_UI-ENV/_UI-ENV.md`. */
function envStemFromName(envName) {
  return "_" + String(envName || "").trim().replace(/\s+/g, "-");
}

function resolveEnvDocFile(docsDir, envName) {
  const stem = envStemFromName(envName);
  return `${stem}/${stem}.md`;
}

/** 从 Project 的 declare environment / import bridge 列出要注入的文档（不再要 @link） */
function listProjectEnvironments(projectRaw, docsDir) {
  const flow = extractFlow(projectRaw) || String(projectRaw || "");
  const names = [
    ...flow.matchAll(/^declare environment\s+(.+)$/gm),
  ].map((m) => m[1].trim());
  return names.map((name) => ({
    name,
    file: resolveEnvDocFile(docsDir, name),
  }));
}

function listProjectBridges(projectRaw) {
  const flow = extractFlow(projectRaw) || String(projectRaw || "");
  return [
    ...flow.matchAll(/^import bridge\s+(\S+)\s+\[\[([^\]]+)\]\]/gm),
  ].map(([, name, file]) => ({ name, file: file.trim() }));
}

/**
 * 装配 Project：ENV 声明面 + Domain 实现体合并后再接 Project stage。
 */
function loadProjectSource(docsDir) {
  const projectPath = path.join(docsDir, "__Project.md");
  const raw = readCompilationFile(projectPath, "utf8");
  const envLinks = listProjectEnvironments(raw, docsDir);
  const bridgeLinks = listProjectBridges(raw);
  const envFlows = [];
  for (const { name: envName, file } of envLinks) {
    const envPath = path.join(docsDir, file);
    if (!fs.existsSync(envPath)) {
      throw new Error("缺少 Environment 文档：" + file + "（" + envName + "）");
    }
    const envRaw = readCompilationFile(envPath, "utf8");
    const envFlow = extractFlow(envRaw);
    if (!envFlow) {
      throw new Error("Environment 文档无 controlled-flow：" + file);
    }
    const domainFlows = loadDomainFlowsForEnv(docsDir, file);
    envFlows.push(mergeEnvWithDomainImpls(envFlow.trim(), domainFlows));
  }
  const bridgeFlows = [];
  for (const { name: bridgeName, file } of bridgeLinks) {
    const bridgePath = path.join(docsDir, file);
    if (!fs.existsSync(bridgePath)) {
      throw new Error("缺少 Bridge 文档：" + file + "（" + bridgeName + "）");
    }
    const bridgeFlow = extractFlow(readCompilationFile(bridgePath, "utf8"));
    if (!bridgeFlow) {
      throw new Error("Bridge 文档无 controlled-flow：" + file);
    }
    bridgeFlows.push(bridgeFlow.trim());
  }
  const projectFlow = extractFlow(raw) || "";
  const rest = stripDeclareEnvironmentBlocks(projectFlow).trim();
  const body = stripAnnotationFences([...bridgeFlows, ...envFlows, rest].filter(Boolean).join("\n\n"));
  return "```controlled-flow\n" + body + "\n```\n";
}

module.exports = {
  loadProjectSource,
  loadProjectSourceModel,
  stripDeclareEnvironmentBlocks,
  stripAnnotationFences,
  loadDomainFlowsForEnv,
  envDirForFile,
  envStemFromName,
  resolveEnvDocFile,
  listProjectEnvironments,
  listProjectBridges,
  extractImplBodies,
  mergeEnvWithDomainImpls,
  extractPseudoBody,
};
