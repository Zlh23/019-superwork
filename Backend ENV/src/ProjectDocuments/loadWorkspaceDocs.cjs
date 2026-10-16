"use strict";

const fs = require("node:fs");
const { readCompilationFile, withCompilationFiles } = require("../shared/compilationFiles.cjs");
const path = require("node:path");

/**
 * CJS 侧给 API 用：读项目详情 + 各 ENV 围栏外 Markdown。
 * 唯一文档解析实现；parseDocParts.ts 只维护静态数据契约。
 */

const FLOW_FENCE_RE = /```controlled-flow\s*\n[\s\S]*?```/gi;

const ANNOTATION_FENCE_INFO = "workspace-annotations";
const ANNOTATION_FENCE_OPEN_RE = /^ {0,3}(`{3,}|~{3,})([^\n]*)$/;
const ANNOTATION_FENCE_CLOSE_RE = /^ {0,3}(`{3,}|~{3,})[ \t]*$/;

/**
 * 阅读投影：移除顶层功能 workspace-annotations YAML 存储围栏（CommonMark 单层配对，
 * info string 去除首尾空白后必须完全等于 workspace-annotations；带额外 token 的
 * `workspace-annotations example` 不是存储块）。被外层围栏保护的嵌套示例、未闭合示例
 * 与其他围栏原样保留；只作用于阅读投影，不修改源文件。
 */
function stripAnnotationStorageFences(md) {
  const text = String(md || "");
  const removals = [];
  let open = null;
  let offset = 0;
  for (const line of text.split(/(?<=\n)/)) {
    const body = line.replace(/\r?\n$/, "");
    const lineStart = offset;
    const lineEnd = offset + line.length;
    if (open) {
      const close = body.match(ANNOTATION_FENCE_CLOSE_RE);
      if (close && close[1][0] === open.char && close[1].length >= open.len) {
        if (open.info === ANNOTATION_FENCE_INFO) removals.push([open.start, lineEnd]);
        open = null;
      }
      offset = lineEnd;
      continue;
    }
    const openMatch = body.match(ANNOTATION_FENCE_OPEN_RE);
    if (openMatch) {
      const info = (openMatch[2] || "").trim();
      open = { char: openMatch[1][0], len: openMatch[1].length, start: lineStart, info };
    }
    offset = lineEnd;
  }
  if (!removals.length) return text;
  let out = "";
  let cursor = 0;
  for (const [start, end] of removals) {
    out += text.slice(cursor, start);
    cursor = end;
  }
  out += text.slice(cursor);
  return out.replace(/\n{3,}/g, "\n\n");
}

const PHASE_HEADING_RE =
  /^##\s+(前期目标|项目完成|Phase\s+\d+\s+—.*)$/;

const IFACE_PHASE_HEADING_RE =
  /^####\s+(前期目标|项目完成|Phase\s+\d+\s+—.*)$/;


function stripControlledFlowFence(md) {
  return String(md || "")
    .replace(FLOW_FENCE_RE, "")
    .replace(/```flow-tests[^\n]*\r?\n[\s\S]*?```/gi, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function splitPhases(text, headingPattern, skipComments = false) {
  const head = [], phases = [];
  let current = null;
  for (const line of String(text || "").split(/\r?\n/)) {
    if (skipComments && /^%%\s/.test(line)) continue;
    const match = line.match(headingPattern);
    if (match) {
      current = { title: match[1], body: "" };
      phases.push(current);
    } else if (current) current.body += (current.body ? "\n" : "") + line;
    else head.push(line);
  }
  return { headText: head.join("\n").trim(), phases: phases.map(p => ({title:p.title, body:p.body.trim()})) };
}

function parsePhases(text) {
  return splitPhases(text, PHASE_HEADING_RE, true);
}

function sectionAfter(head, title) {
  const parts = String(head || "").split(/^##\s+/m);
  for (const part of parts.slice(1)) {
    const lines = part.split("\n");
    const t = (lines.shift() || "").trim();
    if (t === title) return lines.join("\n").trim();
  }
  return "";
}

function introFromHead(head) {
  const parts = String(head || "").split(/^##\s+/m);
  const intro = (parts[0] || "")
    .replace(/^#\s+.+\n+/m, "")
    .replace(/^##\s*简介\s*\n+/m, "")
    .trim();
  return intro || "缺少中文简介";
}

const { parseEnvTypesMarkdown } = require("./parseEnvTypes.cjs");
const {
  extractStructureMeta,
  phasesToDocPhases,
  pretestsToMarkdown,
  interfaceKey,
} = require("./structureMeta.cjs");
const { extractDomainDocs } = require("./extractInterfaceBodies.cjs");
const { stepsToPseudo } = require("./stepsToPseudo.cjs");
const { extractPseudoBody } = require("./loadProjectSource.cjs");

/** Environment 文档所在目录（相对 docsDir）。 */
function envDirForFile(envFile) {
  const normalized = String(envFile || "").replace(/\\/g, "/").replace(/^\.\//, "");
  if (!normalized) return "";
  const dir = path.dirname(normalized);
  if (dir && dir !== ".") return dir;
  return normalized.replace(/\.md$/i, "");
}

function typesFileForEnv(docsDir, envFile) {
  const envDir = envDirForFile(envFile);
  if (!envDir) return "";
  return path.join(docsDir, envDir, "types.md");
}

/** Domain 文档：<EnvDir>/<Domain>/<Domain>.md */
function domainImplFile(docsDir, envFile, domainName) {
  const envDir = envDirForFile(envFile);
  const domain = String(domainName || "").trim();
  if (!envDir || !domain) return "";
  return path.join(docsDir, envDir, domain, `${domain}.md`);
}

function loadDomainImplMarkdown(docsDir, envFile, domainName) {
  const full = domainImplFile(docsDir, envFile, domainName);
  if (!full || !fs.existsSync(full)) return "";
  return stripAnnotationStorageFences(readCompilationFile(full, "utf8")).trim();
}

/**
 * Domain 目录中的内部设计文档。每份 Markdown 是一个设计单位，并可对应公开 Interface。
 */
function implementedInterfaces(markdown) {
  const interfaces = [];
  for (const match of String(markdown || "").matchAll(/^实现\s*(?:Interface|Stage\s+Behavior)\s*[：:]\s*(.+)$/gim)) {
    for (const token of match[1].split(/[、,，]/)) {
      const sig = token.replace(/`/g, "").trim();
      if (sig && !interfaces.includes(sig)) interfaces.push(sig);
    }
  }
  return interfaces;
}

function implementationFiles(markdown) {
  const files = [];
  for (const match of String(markdown || "").matchAll(/^实现文件\s*[：:]\s*(.+)$/gim)) {
    for (const token of match[1].split(/[、,，]/)) {
      const file = token.replace(/`/g, "").trim();
      if (file) files.push(file);
    }
  }
  return files;
}

function implementationSkills(markdown) {
  const skills = [];
  for (const match of String(markdown || "").matchAll(/^实现\s*Skill\s*[：:]\s*(.+)$/gim)) {
    for (const token of match[1].split(/[、,，]/)) {
      const skill = token.replace(/`/g, "").trim();
      if (skill && !skills.includes(skill)) skills.push(skill);
    }
  }
  return skills;
}

/** Internal design reading projection: prose first, nested titled topics after it. */
function buildTestTree(projectDoc, environments) {
  function rows(phases) {
    return (phases || []).flatMap(phase => (phase.rows || phase.aiRows || []).map(row => ({
      title: row.title || row.note || phase.title || "测试", input: row.in || "", expected: row.out || "", note: row.note || "",
      status: row.status || (row.pass ? "pass" : "pending"),
    })));
  }
  function verification(markdown) {
    const result = [];
    let inTable = false;
    for (const line of (markdown || "").split(/\r?\n/)) {
      if (/^##.*(?:Verification|验证|测试)/i.test(line)) { inTable = true; continue; }
      if (/^##/.test(line)) inTable = false;
      if (!inTable || !line.startsWith("|")) continue;
      const cells = line.split("|").slice(1,-1).map(cell => cell.trim());
      if (cells.length < 4 || /^(Test|测试|[-: ]+)$/i.test(cells[0])) continue;
      result.push({title:cells[0],input:cells[1],expected:cells[2],note:cells.slice(3).join(" | "),status:/\[x\]/i.test(cells[3]) ? "pass" : /失败|fail/i.test(cells[3]) ? "fail" : "pending"});
    }
    return result;
  }
  function node(title, tests, children, source, focus) {
    const unique = [...new Map(tests.map(test => [JSON.stringify(test), test])).values()];
    return {title, source, focus, tests:unique, children,
      total:unique.length + children.reduce((sum,child)=>sum+child.total,0),
      passed:unique.filter(test=>test.status === "pass").length + children.reduce((sum,child)=>sum+child.passed,0)};
  }
  const children = environments.map(env => node(env.name, [...rows(env.parts.phases), ...verification(env.markdown)], env.parts.domains.map(domain => node(domain.name, verification(domain.implMarkdown), domain.interfaces.map(iface => node(iface.sig, rows(iface.phases), [], env.file, {envName:env.name,domain:domain.name,interface:iface.sig})), env.file, {envName:env.name,domain:domain.name})), env.file, {envName:env.name}));
  return node("项目", [...rows(projectDoc?.phases), ...verification(projectDoc?.markdown)], children, projectDoc?.path || "", null);
}

function projectDesignReading(markdown) {
  const root = {markdown: "", children: []};
  const stack = [{level: 1, node: root}];
  const definitions = [];
  let fence = null, skipPseudo = false;
  for (const line of String(markdown || "").split(/\r?\n/)) {
    const marker = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
    if (fence) {
      if (!skipPseudo) stack.at(-1).node.markdown += line + "\n";
      if (marker && marker[1][0] === fence[0] && marker[1].length >= fence.length && !marker[2].trim()) fence = null;
      continue;
    }
    if (marker) {
      fence = marker[1];
      if (!skipPseudo) stack.at(-1).node.markdown += line + "\n";
      continue;
    }
    const heading = line.match(/^ {0,3}(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (heading) {
      const level = heading[1].length, title = heading[2];
      if (level === 1) continue;
      if (level === 2) skipPseudo = title === "伪代码";
      if (skipPseudo) continue;
      while (stack.length > 1 && stack.at(-1).level >= level) stack.pop();
      const node = {title, markdown: "", children: []};
      stack.at(-1).node.children.push(node);
      stack.push({level, node});
      continue;
    }
    if (skipPseudo || /^(?:实现\s*(?:Interface|Stage\s+Behavior)|实现文件|实现\s*Skill)\s*[：:]/i.test(line)) continue;
    if (/^ {0,3}\[[^\]]+\]:\s*\S/.test(line)) { definitions.push(line); continue; }
    stack.at(-1).node.markdown += line + "\n";
  }
  const finish = node => {
    node.markdown = node.markdown.trim();
    if (node.markdown && definitions.length) node.markdown += "\n\n" + definitions.join("\n");
    node.children.forEach(finish);
  };
  finish(root);
  // Aspect reading contains Feature cards only; introductory prose is not a card.
  const features = root.children.filter(feature => !/^(?:简介|intro|introduction)$/i.test(feature.title));
  return {features};
}

const { parseSourceChanges } = require("./sourceChanges.cjs");

function loadDomainDocuments(docsDir, envFile, domainName) {
  const mainFile = domainImplFile(docsDir, envFile, domainName);
  const dir = mainFile ? path.dirname(mainFile) : "";
  if (!dir || !fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.md$/i.test(entry.name))
    .filter((entry) => {
      const lower = entry.name.toLowerCase();
      // Retain the legacy filename exclusion; Diagram navigation now lives in Diagram.md.
      return ![`${String(domainName).toLowerCase()}.md`, "types.md", "view.md"].includes(lower);
    })
    .map((entry) => {
      const markdown = stripAnnotationStorageFences(readCompilationFile(path.join(dir, entry.name), "utf8")).trim();
      const title =
        markdown.match(/^#\s+(.+)$/m)?.[1]?.trim() ||
        path.basename(entry.name, path.extname(entry.name));
      return {
        id: entry.name,
        title,
        path: path.relative(docsDir, path.join(dir, entry.name)).replace(/\\/g, "/"),
        markdown,
        reading: projectDesignReading(markdown),
        implementedInterfaces: implementedInterfaces(markdown),
        implementationFiles: implementationFiles(markdown),
        implementationSkills: implementationSkills(markdown),
        ...parseSourceChanges(markdown),
      };
    })
    .filter((doc) => doc.markdown)
    .sort((a, b) => {
      const ownerOrder = Number(b.implementedInterfaces.length > 0) - Number(a.implementedInterfaces.length > 0);
      return ownerOrder || a.title.localeCompare(b.title, "zh-CN");
    });
}

const IMPLEMENTATION_CONTRACT_HEADINGS = [
  "目标与不变量",
  "内部模型",
  "执行管线",
  "策略与约束",
  "Interface 落地",
];

/** Domain 内部设计，不是 Interface 步骤，也不声明新的可调用实体。 */
function extractImplementationContract(markdown) {
  const prose = stripControlledFlowFence(markdown);
  const lines = String(prose || "").split(/\r?\n/);
  const out = [];
  let active = false;
  for (const line of lines) {
    if (/^##\s+实现契约\s*$/.test(line)) {
      active = true;
      continue;
    }
    if (active && /^##\s+/.test(line)) break;
    if (active) out.push(line);
  }
  const markdownOut = out.join("\n").trim();
  const sections = {};
  let current = "";
  for (const line of out) {
    const heading = line.match(/^###\s+(.+)$/)?.[1]?.trim();
    if (heading) {
      current = heading;
      sections[current] = "";
    } else if (current) {
      sections[current] += (sections[current] ? "\n" : "") + line;
    }
  }
  for (const key of Object.keys(sections)) sections[key] = sections[key].trim();
  return { markdown: markdownOut, sections };
}

/** Domain 主文件概览：简介、边界与测试说明。 */
function extractDomainOverview(markdown) {
  const prose = stripControlledFlowFence(markdown);
  const lines = String(prose || "").split(/\r?\n/);
  const out = [];
  let active = false;
  const overviewHeadings = new Set([
    "简介",
    "边界",
    "测试",
  ]);
  for (const line of lines) {
    const heading = line.match(/^##\s+(.+)$/)?.[1]?.trim();
    if (heading) {
      if (overviewHeadings.has(heading)) {
        active = true;
        // 归一化标题，便于前端 parseOverviewSections
        out.push(`## ${heading}`);
      } else {
        active = false;
      }
      continue;
    }
    if (active) out.push(line);
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

function attachDomainImplDocs(parts, docsDir, envFile) {
  for (const d of parts.domains || []) {
    d.implMarkdown = loadDomainImplMarkdown(docsDir, envFile, d.name);
    d.implementationFiles = implementationFiles(d.implMarkdown);
    d.implementationSkills = implementationSkills(d.implMarkdown);
    d.overviewMarkdown = extractDomainOverview(d.implMarkdown);
    d.implementationContract = extractImplementationContract(d.implMarkdown);
    d.documents = loadDomainDocuments(docsDir, envFile, d.name);
  }
  return parts;
}

function loadEnvTypes(docsDir, envFile, envName) {
  const full = typesFileForEnv(docsDir, envFile);
  if (!full || !fs.existsSync(full)) return {};
  const types=parseEnvTypesMarkdown(readCompilationFile(full,"utf8"),envName);
  const dir=path.dirname(full);
  for(const entry of fs.readdirSync(dir,{withFileTypes:true})) {
    if(!entry.isDirectory())continue;
    const local=path.join(dir,entry.name,"types.md");
    if(!fs.existsSync(local))continue;
    for(const [name,type] of Object.entries(parseEnvTypesMarkdown(readCompilationFile(local,"utf8"),envName)))if(!types[name])types[name]=type;
  }
  return types;
}

function applyStructureMetaToEnv(parts, envName, meta, envRaw) {
  const flowPhases = phasesToDocPhases(
    (meta && meta.envPhases && meta.envPhases[envName]) || [],
  );
  if (flowPhases.length) parts.phases = flowPhases;
  const pre = pretestsToMarkdown(
    (meta && meta.envPretests && meta.envPretests[envName]) || [],
  );
  if (pre) parts.preTests = pre;

  const docs = extractDomainDocs(envRaw || "");
  if (docs.envDesc) parts.intro = docs.envDesc;
  if (docs.composition) parts.composition = docs.composition;

  // Domain 全量来自 controlled-flow（围栏外不再写 ## Domain）
  if (docs.domains.length) {
    parts.domains = docs.domains.map((d) => ({
      name: d.name,
      desc: d.desc,
      state: d.state,
      fields: d.fields || [],
      intro: [d.desc, d.state ? `### 字段\n\n${d.state}` : ""]
        .filter(Boolean)
        .join("\n\n"),
      interfaces: d.interfaces.map((iface) => {
        const key = interfaceKey(d.name, iface.name);
        const mp = phasesToDocPhases(
          (meta && meta.interfacePhases && meta.interfacePhases[key]) || [],
        );
        const steps = iface.steps || [];
        return {
          sig: iface.sig,
          declarationKind: iface.declarationKind || "interface",
          desc: iface.desc,
          event: iface.event || "",
          pseudo: stepsToPseudo(steps),
          steps: steps.map((s) => ({
            kind: s.kind,
            text: s.text,
            sourceFile: s.sourceFile || "",
            depth: s.depth,
          })),
          phases: mp,
        };
      }),
    }));
  }
  return parts;
}

function parseEnvMarkdownParts(md) {
  const { headText, phases } = parsePhases(stripControlledFlowFence(md));
  return {
    intro: introFromHead(headText),
    composition: sectionAfter(headText, "组成"),
    preTests: sectionAfter(headText, "就绪检查") || sectionAfter(headText, "项目前测试"),
    phases,
    domains: [],
  };
}

function listLinkedEnvironments(projectRaw, docsDir) {
  const {
    listProjectEnvironments,
  } = require("./loadProjectSource.cjs");
  return listProjectEnvironments(projectRaw, docsDir || "");
}

function siblingTestDir(docsDir) {
  return path.join(docsDir, "test");
}

function readSiblingTest(docsDir, fileName) {
  // 测试文件仍按「ENV 说明文件名」放在 _docs/test/（可用 basename）
  const base = path.basename(String(fileName || ""));
  const full = path.join(siblingTestDir(docsDir), base);
  if (!fs.existsSync(full)) return "";
  return readCompilationFile(full, "utf8");
}

function pickProjectDoc(docsDir) {
  const candidates = ["__Project.md", "__Requirements.md", "__Plan.md"];
  for (const name of candidates) {
    const full = path.join(docsDir, name);
    if (!fs.existsSync(full)) continue;
    const raw = readCompilationFile(full, "utf8");
    const rawReading = stripAnnotationStorageFences(raw);
    const markdown =
      name === "__Project.md" ? stripControlledFlowFence(rawReading) : rawReading.trim();
    if (!markdown && name === "__Project.md") {
      // 仍可能只有围栏
    } else if (!markdown) continue;
    const { headText, phases: mdPhases } = parsePhases(markdown || "");
    const testRaw =
      name === "__Project.md"
        ? readSiblingTest(docsDir, "__Project.md")
        : "";
    const meta = extractStructureMeta(testRaw || raw);
    const flowPhases = phasesToDocPhases(meta.projectPhases || []);
    return {
      path: "_docs/" + name,
      testPath: testRaw ? "_docs/test/__Project.md" : "",
      markdown: markdown || "",
      headText: headText || markdown || "",
      phases: flowPhases.length ? flowPhases : mdPhases,
    };
  }
  return {
    path: "",
    testPath: "",
    markdown: "",
    headText: "缺少项目详情文档",
    phases: [],
  };
}

/** 内部设计伪代码签名：包装方式与 FileRules 既有校验一致（declare environment / 缩进 domain / 缩进伪代码块）。 */
function collectDesignPseudoSignatures(envName, domainName, pseudoMarkdown) {
  const pseudo = extractPseudoBody(pseudoMarkdown || "");
  if (!pseudo) return [];
  const parsed = extractDomainDocs(
    "```controlled-flow\n" +
    `declare environment ${envName}\n  domain ${domainName}\n` +
    pseudo.split("\n").map((line) => `    ${line}`).join("\n") +
    "\n```",
  );
  return (parsed.domains?.[0]?.interfaces || []).map((iface) => iface.sig);
}

/**
 * @param {string} docsDir
 * @returns {{ projectDoc: object, environments: object[] }}
 */
function loadWorkspaceDocs(docsDir, compiled) {
  return withCompilationFiles(() => loadWorkspaceDocsFromFiles(docsDir, compiled));
}

function loadWorkspaceDocsFromFiles(docsDir, compiled) {
  const projectPath = path.join(docsDir, "__Project.md");
  const projectRaw = fs.existsSync(projectPath)
    ? readCompilationFile(projectPath, "utf8")
    : "";
  const projectDoc = pickProjectDoc(docsDir);

  // Compiler 派生的调用关系由 Workspace 在本次请求中补入；文档读取不触发编译。
  const callStructure = compiled?.ir?.callStructure || null;

  const environments = [];
  // Backend 内部解析事实：原始 Environment 声明（不经过 merge）与各内部设计伪代码签名。
  const documentFacts = { environmentDeclarations: [], designPseudoInterfaces: [] };
  const humanNames = new Set();
  for (const m of projectRaw.matchAll(/^declare human(?:\s+([A-Za-z_]\w*))?\s*$/gm)) {
    humanNames.add((m[1] || "Human").trim());
  }
  for (const { name, file } of listLinkedEnvironments(projectRaw, docsDir)) {
    // Human 是内置特殊 actor：文档可挂 event，但不进 Environment 面板
    if (humanNames.has(name)) continue;
    const envPath = path.join(docsDir, file);
    if (!fs.existsSync(envPath)) {
      documentFacts.environmentDeclarations.push({ environment: name, file, domains: [] });
      environments.push({
        name,
        file,
        markdown: "",
        parts: { intro: "缺少中文简介", composition: "", preTests: "", phases: [], domains: [] },
        types: {},
        error: "缺少文件",
      });
      continue;
    }
    const raw = readCompilationFile(envPath, "utf8");
    const declared = extractDomainDocs(raw);
    documentFacts.environmentDeclarations.push({
      environment: name,
      file,
      domains: (declared.domains || []).map((d) => ({
        name: d.name,
        fields: d.fields || [],
        interfaces: (d.interfaces || []).map((iface) => ({
          name: iface.name,
          sig: iface.sig,
          steps: (iface.steps || []).map((s) => ({
            kind: s.kind,
            text: s.text,
            sourceFile: s.sourceFile || "",
            depth: s.depth,
          })),
        })),
      })),
    });
    const markdown = stripControlledFlowFence(stripAnnotationStorageFences(raw));
    const testRaw = readSiblingTest(docsDir, file);
    const meta = extractStructureMeta(testRaw);
    // Environment 壳 + Domain/<Domain>.md 的 domain 块合并后再抽 Domain 面板
    const { extractFlow } = require("../shared/controlledFlowText.cjs");
    const {
      loadDomainFlowsForEnv,
      mergeEnvWithDomainImpls,
    } = require("./loadProjectSource.cjs");
    const envFlow = extractFlow(raw) || "";
    const domainFlows = loadDomainFlowsForEnv(docsDir, file);
    const mergedFlow = mergeEnvWithDomainImpls(envFlow, domainFlows);
    const parts = applyStructureMetaToEnv(
      parseEnvMarkdownParts(markdown),
      name,
      meta,
      "```controlled-flow\n" + mergedFlow + "\n```",
    );
    attachDomainImplDocs(parts, docsDir, file);
    for (const domain of parts.domains || []) {
      for (const document of domain.documents || []) {
        documentFacts.designPseudoInterfaces.push({
          environment: name,
          domain: domain.name,
          documentId: document.id,
          signatures: collectDesignPseudoSignatures(name, domain.name, document.markdown),
        });
      }
    }
    environments.push({
      name,
      file,
      testPath: testRaw ? "_docs/test/" + file : "",
      markdown,
      parts,
      types: loadEnvTypes(docsDir, file, name),
    });
  }
  return { projectDoc, environments, callStructure, documentFacts, testTree: buildTestTree(projectDoc, environments) };
}

module.exports = {
  buildTestTree,
  stripControlledFlowFence,
  stripAnnotationStorageFences,
  parsePhases,
  parseEnvMarkdownParts,
  applyStructureMetaToEnv,
  listLinkedEnvironments,
  siblingTestDir,
  readSiblingTest,
  pickProjectDoc,
  loadWorkspaceDocs,
  parseEnvTypesMarkdown,
  loadEnvTypes,
  loadDomainImplMarkdown,
  loadDomainDocuments,
  projectDesignReading,
  implementedInterfaces,
  implementationFiles,
  implementationSkills,
  extractImplementationContract,
  extractDomainOverview,
  IMPLEMENTATION_CONTRACT_HEADINGS,
  domainImplFile,
  envDirForFile,
};
