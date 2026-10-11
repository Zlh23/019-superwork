"use strict";

const fs = require("node:fs");
const { readCompilationFile, withCompilationFiles } = require("../shared/compilationFiles.cjs");
const { isPendingDocument } = require("./structureMeta.cjs");
const path = require("node:path");
const { buildSourceOwnershipIndex } = require("../FileRules/sourceOwnership.cjs");

/**
 * CJS 侧给 API 用：读项目详情 + 各 ENV 围栏外 Markdown。
 * 唯一文档解析实现；parseDocParts.ts 只维护静态数据契约。
 */

const FLOW_FENCE_RE = /```controlled-flow\s*\n[\s\S]*?```/gi;

const DOMAIN_META_HEADINGS = new Set([
  "状态",
  "边界",
  "简介",
  "to do",
  "todo",
  "历史",
  "公开接口",
]);

const PHASE_HEADING_RE =
  /^##\s+(前期目标|项目完成|Phase\s+\d+\s+—.*)$/;

const IFACE_PHASE_HEADING_RE =
  /^####\s+(前期目标|项目完成|Phase\s+\d+\s+—.*)$/;

const DOMAIN_HEADING_RE = /^##\s+Domain\s+(\S+)\s*$/;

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

function oneSentence(text) {
  const line =
    String(text || "")
      .trim()
      .split(/\n+/)
      .map((part) => part.trim())
      .find(Boolean) || "";
  const match =
    line.match(/^.*?[。！？]/) || line.match(/^.*?[.!?](?=\s|$)/);
  return ((match && match[0]) || line).trim();
}


function extractDomainSections(prose) {
  const lines = String(prose || "").split(/\r?\n/);
  const envLines = [];
  const rawDomains = [];
  let current = null;
  for (const line of lines) {
    const domainMatch = line.match(DOMAIN_HEADING_RE);
    if (domainMatch) {
      current = { name: domainMatch[1], body: "" };
      rawDomains.push(current);
      continue;
    }
    if (current && /^##\s+/.test(line)) {
      current = null;
      envLines.push(line);
      continue;
    }
    if (current) current.body += (current.body ? "\n" : "") + line;
    else envLines.push(line);
  }
  return {
    envText: envLines.join("\n").trim(),
    rawDomains: rawDomains.map((d) => ({
      name: d.name,
      body: d.body.trim(),
    })),
  };
}

function parseDomainBody(body) {
  const lines = String(body || "").split(/\r?\n/);
  const introLines = [];
  const interfaces = [];
  let current = null;

  for (const line of lines) {
    const h3 = line.match(/^###\s+(.+)$/);
    if (h3) {
      const title = h3[1].trim();
      if (DOMAIN_META_HEADINGS.has(title)) {
        current = null;
        introLines.push(line);
        continue;
      }
      current = { sig: title, raw: "" };
      interfaces.push(current);
      continue;
    }
    if (current) current.raw += (current.raw ? "\n" : "") + line;
    else introLines.push(line);
  }

  return {
    intro: introLines.join("\n").trim(),
    interfaces: interfaces.map(({ sig, raw }) => {
      const withoutMermaid = raw.replace(/```mermaid[\s\S]*?```/g, "");
      const pseudo =
        (withoutMermaid.match(/```pseudocode\s*\n([\s\S]*?)```/) || [])[1]
          ?.replace(/\s+$/, "") || "";
      const afterCode = withoutMermaid.replace(/```pseudocode[\s\S]*?```/g, "");
      const split = splitPhases(afterCode, IFACE_PHASE_HEADING_RE);
      return {
        sig,
        desc: oneSentence(split.headText),
        pseudo,
        phases: split.phases,
      };
    }),
  };
}

const { parseEnvTypesMarkdown } = require("./parseEnvTypes.cjs");
const {
  extractStructureMeta,
  phasesToDocPhases,
  pretestsToMarkdown,
  interfaceKey,
  bareInterfaceName,
} = require("./structureMeta.cjs");
const {
  extractDomainDocs,
  extractDomainInterfaceBodies,
} = require("./extractInterfaceBodies.cjs");
const { stepsToPseudo } = require("./stepsToPseudo.cjs");

/**
 * Environment 文档所在目录（相对 docsDir）。
 * - 新：`_UI-ENV/_UI-ENV.md` → `_UI-ENV`
 * - 旧：`_UI-ENV.md`（docs 根）→ `_UI-ENV`
 */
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

/** Domain 文档：优先 <EnvDir>/<Domain>/<Domain>.md；兼容旧 <EnvDir>/<Domain>.md */
function domainImplFile(docsDir, envFile, domainName) {
  const envDir = envDirForFile(envFile);
  const domain = String(domainName || "").trim();
  if (!envDir || !domain) return "";
  const nested = path.join(docsDir, envDir, domain, `${domain}.md`);
  if (fs.existsSync(nested)) return nested;
  return path.join(docsDir, envDir, `${domain}.md`);
}

function loadDomainImplMarkdown(docsDir, envFile, domainName) {
  const full = domainImplFile(docsDir, envFile, domainName);
  if (!full || !fs.existsSync(full)) return "";
  return readCompilationFile(full, "utf8").trim();
}

/**
 * Domain 目录中的内部设计文档。每份 Markdown 是一个设计单位，并可对应公开 Interface。
 */
function implementedInterfaces(markdown) {
  const interfaces = [];
  for (const match of String(markdown || "").matchAll(/^(?:实现|认领)\s*(?:Interface|Stage\s+Behavior)\s*[：:]\s*(.+)$/gim)) {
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

function attachResolvedImplementationFiles(docsDir, environments) {
  const projectDir = path.dirname(fs.realpathSync(path.resolve(docsDir)));
  return buildSourceOwnershipIndex(projectDir, environments);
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
      if (level === 2 && title === "简要描述" && !root.children.length) continue;
      while (stack.length > 1 && stack.at(-1).level >= level) stack.pop();
      const node = {title, markdown: "", children: []};
      stack.at(-1).node.children.push(node);
      stack.push({level, node});
      continue;
    }
    if (skipPseudo || /^(?:(?:实现|认领)\s*Interface|实现文件|实现\s*Skill)\s*[：:]/i.test(line)) continue;
    if (/^ {0,3}\[[^\]]+\]:\s*\S/.test(line)) { definitions.push(line); continue; }
    stack.at(-1).node.markdown += line + "\n";
  }
  const finish = node => {
    node.markdown = node.markdown.trim();
    if (node.markdown && definitions.length) node.markdown += "\n\n" + definitions.join("\n");
    node.children.forEach(finish);
  };
  finish(root);
  return {intro: root.markdown, sections: root.children};
}

function loadDomainDocuments(docsDir, envFile, domainName) {
  const mainFile = domainImplFile(docsDir, envFile, domainName);
  const dir = mainFile ? path.dirname(mainFile) : "";
  if (!dir || !fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.md$/i.test(entry.name))
    .filter((entry) => {
      const lower = entry.name.toLowerCase();
      // view.md 是图面权威索引，不是实现设计单位。
      return ![`${String(domainName).toLowerCase()}.md`, "types.md", "view.md"].includes(lower);
    })
    .map((entry) => {
      const markdown = readCompilationFile(path.join(dir, entry.name), "utf8").trim();
      const title =
        markdown.match(/^#\s+(.+)$/m)?.[1]?.trim() ||
        path.basename(entry.name, path.extname(entry.name));
      return {
        id: entry.name,
        title,
        path: path.relative(docsDir, path.join(dir, entry.name)).replace(/\\/g, "/"),
        markdown,
        reading: projectDesignReading(markdown),
        pending: isPendingDocument(markdown),
        implementedInterfaces: implementedInterfaces(markdown),
        implementationFiles: implementationFiles(markdown),
        implementationSkills: implementationSkills(markdown),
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

/** Domain 主文件概览：简介 / to do / 历史 / 边界（兼容旧「状态」→to do）。 */
function extractDomainOverview(markdown) {
  const prose = stripControlledFlowFence(markdown);
  const lines = String(prose || "").split(/\r?\n/);
  const out = [];
  let active = false;
  const overviewHeadings = new Set([
    "简介",
    "to do",
    "todo",
    "to-do",
    "TODO",
    "历史",
    "History",
    "边界",
    "状态", // 旧名，UI 归到 to do
    "测试",
    "Tests",
    "验证",
  ]);
  for (const line of lines) {
    const heading = line.match(/^##\s+(.+)$/)?.[1]?.trim();
    if (heading) {
      if (overviewHeadings.has(heading)) {
        active = true;
        // 归一化标题，便于前端 parseOverviewSections
        if (heading === "状态") out.push("## to do");
        else if (/^todo$/i.test(heading) || heading === "to-do") out.push("## to do");
        else if (/^history$/i.test(heading)) out.push("## 历史");
        else if (/^tests$/i.test(heading) || heading === "验证") out.push("## 测试");
        else out.push(`## ${heading}`);
      } else {
        active = false;
      }
      continue;
    }
    if (active) out.push(line);
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

function attachDomainImplDocs(parts, docsDir, envFile, parentPending = false) {
  const dir = path.join(docsDir, envDirForFile(envFile));
  if (fs.existsSync(dir)) for (const ent of fs.readdirSync(dir, {withFileTypes:true})) {
    if (!ent.isDirectory() || (parts.domains || []).some(d => d.name === ent.name)) continue;
    const main = path.join(dir, ent.name, `${ent.name}.md`);
    if (fs.existsSync(main) && (parentPending || isPendingDocument(readCompilationFile(main,"utf8")))) {
      (parts.domains ||= []).push({name:ent.name, intro:"", interfaces:[], fields:[]});
    }
  }
  for (const d of parts.domains || []) {
    d.implMarkdown = loadDomainImplMarkdown(docsDir, envFile, d.name);
    d.pending = parentPending || isPendingDocument(d.implMarkdown);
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
  } else {
    // 兼容旧 Markdown Domain（过渡）
    for (const d of parts.domains || []) {
      for (const iface of d.interfaces || []) {
        const meth =
          bareInterfaceName(iface.sig) ||
          String(iface.sig || "").replace(/\(.*$/, "");
        const key = interfaceKey(d.name, meth);
        const mp = phasesToDocPhases(
          (meta && meta.interfacePhases && meta.interfacePhases[key]) || [],
        );
        if (mp.length) iface.phases = mp;
        const bodies = extractDomainInterfaceBodies(envRaw || "");
        const bodyLines = bodies[key] || [];
        if (!iface.pseudo && bodyLines.length) {
          iface.pseudo = bodyLines.join("\n");
        }
      }
    }
  }
  return parts;
}

function parseEnvMarkdownParts(md) {
  const prose = stripControlledFlowFence(md);
  const { envText, rawDomains } = extractDomainSections(prose);
  const { headText, phases } = parsePhases(envText);
  return {
    intro: introFromHead(headText),
    composition: sectionAfter(headText, "组成"),
    preTests: sectionAfter(headText, "就绪检查") || sectionAfter(headText, "项目前测试"),
    phases,
    domains: rawDomains.map(({ name, body }) => {
      const { intro, interfaces } = parseDomainBody(body);
      return { name, intro, interfaces };
    }),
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
    const markdown =
      name === "__Project.md" ? stripControlledFlowFence(raw) : raw.trim();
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
      pending: isPendingDocument(raw),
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

  // 与图同一 CallStructure：文档面板展示调用树投影
  let callStructure = compiled?.ir?.callStructure || null;
  if (!compiled) try {
    const { loadProjectSource } = require("./loadProjectSource.cjs");
    const Flow = require("../Compiler/flow.cjs");
    const source = loadProjectSource(docsDir);
    const ir = Flow.parseFlow(source);
    callStructure = ir.callStructure || null;
  } catch {
    callStructure = null;
  }

  const environments = [];
  const humanNames = new Set();
  for (const m of projectRaw.matchAll(/^declare human(?:\s+([A-Za-z_]\w*))?\s*$/gm)) {
    humanNames.add((m[1] || "Human").trim());
  }
  for (const { name, file } of listLinkedEnvironments(projectRaw, docsDir)) {
    // Human 是内置特殊 actor：文档可挂 event，但不进 Environment 面板
    if (humanNames.has(name)) continue;
    const envPath = path.join(docsDir, file);
    if (!fs.existsSync(envPath)) {
      environments.push({
        name,
        file,
        markdown: "",
        parts: parseEnvMarkdownParts(""),
        types: {},
        error: "缺少文件",
      });
      continue;
    }
    const raw = readCompilationFile(envPath, "utf8");
    const markdown = stripControlledFlowFence(raw);
    const testRaw = readSiblingTest(docsDir, file);
    const meta = extractStructureMeta(testRaw);
    // Environment 壳 + Domain/<Domain>.md 的 domain 块合并后再抽 Domain 面板
    const { extractFlow } = require("../Compiler/flow/internal/shared.cjs");
    const {
      loadDomainFlowsForEnv,
      mergeEnvWithDomainImpls,
    } = require("./loadProjectSource.cjs");
    const envFlow = isPendingDocument(raw) ? `declare environment ${name}` : extractFlow(raw) || "";
    const domainFlows = isPendingDocument(raw) ? [] : loadDomainFlowsForEnv(docsDir, file);
    const mergedFlow = mergeEnvWithDomainImpls(envFlow, domainFlows);
    const mergedRaw =
      "```controlled-flow\n" +
      mergedFlow +
      "\n```\n\n" +
      markdown;
    const parts = applyStructureMetaToEnv(
      parseEnvMarkdownParts(mergedRaw),
      name,
      meta,
      mergedRaw,
    );
    attachDomainImplDocs(parts, docsDir, file, isPendingDocument(raw));
    if (callStructure && parts.domains) {
      const { callTreeSummary } = require("../Compiler/flow/internal/callStructure.cjs");
      for (const d of parts.domains) {
        for (const iface of d.interfaces || []) {
          const bare =
            String(iface.name || iface.sig || "")
              .replace(/\(.*$/, "")
              .trim() || "";
          if (!bare) continue;
          iface.callTree = callTreeSummary(callStructure, d.name, bare);
        }
      }
    }
    environments.push({
      name,
      file,
      pending: isPendingDocument(raw),
      testPath: testRaw ? "_docs/test/" + file : "",
      markdown,
      parts,
      types: loadEnvTypes(docsDir, file, name),
    });
  }
  const { projectNoteSegments } = require("../Compiler/flow/internal/projectNoteSegments.cjs");
  for (const env of environments) for (const domain of env.parts.domains || []) {
    for (const iface of domain.interfaces || []) {
      if (!iface.steps?.length && iface.pseudo) {
        iface.steps = iface.pseudo.split("\n").map(line => line.trim()).filter(Boolean).map(text => ({kind: text.startsWith("$") ? "pseudo" : "note", text: text.replace(/^\$\s*/, "")}));
      }
      iface.segmentation = projectNoteSegments(iface.steps || []);
    }
  }
  attachResolvedImplementationFiles(docsDir, environments);
  return { projectDoc, environments, callStructure, testTree: buildTestTree(projectDoc, environments) };
}

module.exports = {
  buildTestTree,
  stripControlledFlowFence,
  parsePhases,
  extractDomainSections,
  parseDomainBody,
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
  attachResolvedImplementationFiles,
  extractImplementationContract,
  extractDomainOverview,
  IMPLEMENTATION_CONTRACT_HEADINGS,
  domainImplFile,
  envDirForFile,
};
