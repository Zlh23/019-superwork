"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { extractFlow, splitIndent } = require("./flow/internal/shared.cjs");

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

/**
 * Environment 文档所在目录（相对 docsDir）。
 * - 新：`_UI-ENV/_UI-ENV.md` → `_UI-ENV`
 * - 旧：`_UI-ENV.md` → `_UI-ENV`
 */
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
function extractImplBodies(domainFlow) {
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

  for (const raw of lines) {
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
      body.push({ rel: depth - ifaceDepth, text: line });
    } else if (iface && depth <= ifaceDepth) {
      flushIface();
    }
  }
  flushIface();
  return result;
}

/**
 * ENV 声明（domain / event / Interface 签名）+ Domain 文件中的 Interface 实现体 → 单一 flow。
 * 若 ENV 尚无 domain 块（旧文档整包写在 ENV），则回退为顺序拼接。
 */
function mergeEnvWithDomainImpls(envFlow, domainFlows) {
  const env = String(envFlow || "").trim();
  const impls = (domainFlows || []).map((s) => String(s || "").trim()).filter(Boolean);
  if (!impls.length) return env;

  const hasDomainDecl = /(^|\n)\s*domain\s+\S+/m.test(env);
  if (!hasDomainDecl) {
    return [env, ...impls].filter(Boolean).join("\n\n");
  }

  /** @type {Map<string, Map<string, Array<{rel:number,text:string}>>>} */
  const allBodies = new Map();
  for (const df of impls) {
    const m = extractImplBodies(df);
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
    out.push(raw);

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
        out.push("");
        continue;
      }
      out.push(" ".repeat(depth + Math.max(1, row.rel)) + row.text);
    }
  }

  return out.join("\n");
}

function extractPseudoBody(markdown) {
  return (
    String(markdown || "").match(/```pseudo(?:code)?\s*\n([\s\S]*?)```/i)?.[1] || ""
  ).trim();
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
      const pseudo = extractPseudoBody(fs.readFileSync(path.join(domainDir, file.name), "utf8"));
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

/**
 * Environment 名 → 文档相对路径约定：
 * - 优先 `_UI-ENV/_UI-ENV.md`
 * - 兼容旧平铺 `_UI-ENV.md`
 */
function envStemFromName(envName) {
  return "_" + String(envName || "").trim().replace(/\s+/g, "-");
}

function resolveEnvDocFile(docsDir, envName) {
  const stem = envStemFromName(envName);
  const nestedRel = `${stem}/${stem}.md`;
  const flatRel = `${stem}.md`;
  if (docsDir) {
    if (fs.existsSync(path.join(docsDir, nestedRel))) return nestedRel;
    if (fs.existsSync(path.join(docsDir, flatRel))) return flatRel;
  }
  return nestedRel;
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
  const raw = fs.readFileSync(projectPath, "utf8");
  const envLinks = listProjectEnvironments(raw, docsDir);
  const bridgeLinks = listProjectBridges(raw);
  const envFlows = [];
  for (const { name: envName, file } of envLinks) {
    const envPath = path.join(docsDir, file);
    if (!fs.existsSync(envPath)) {
      throw new Error("缺少 Environment 文档：" + file + "（" + envName + "）");
    }
    const envFlow = extractFlow(fs.readFileSync(envPath, "utf8"));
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
    const bridgeFlow = extractFlow(fs.readFileSync(bridgePath, "utf8"));
    if (!bridgeFlow) {
      throw new Error("Bridge 文档无 controlled-flow：" + file);
    }
    bridgeFlows.push(bridgeFlow.trim());
  }
  const projectFlow = extractFlow(raw) || "";
  const rest = stripDeclareEnvironmentBlocks(projectFlow).trim();
  const body = [...bridgeFlows, ...envFlows, rest].filter(Boolean).join("\n\n");
  return "```controlled-flow\n" + body + "\n```\n";
}

module.exports = {
  loadProjectSource,
  stripDeclareEnvironmentBlocks,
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
