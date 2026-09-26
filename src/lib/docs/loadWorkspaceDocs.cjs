"use strict";

const fs = require("node:fs");
const path = require("node:path");

/**
 * CJS 侧给 API 用：读项目详情 + 各 ENV 围栏外 Markdown。
 * 解析逻辑与 parseDocParts.ts 保持同语义（此处内联，避免 API 里混 TS import 路径问题）。
 */

const FLOW_FENCE_RE = /```controlled-flow\s*\n[\s\S]*?```/gi;

const DOMAIN_META_HEADINGS = new Set(["状态", "边界", "简介", "公开接口"]);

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

function parsePhases(text) {
  const lines = String(text || "").split(/\r?\n/);
  const head = [];
  const phases = [];
  let current = null;
  for (const line of lines) {
    if (/^%%\s/.test(line)) continue;
    const match = line.match(PHASE_HEADING_RE);
    if (match) {
      current = { title: match[1], body: "" };
      phases.push(current);
      continue;
    }
    if (current) current.body += (current.body ? "\n" : "") + line;
    else head.push(line);
  }
  return {
    headText: head.join("\n").trim(),
    phases: phases.map((p) => ({ title: p.title, body: p.body.trim() })),
  };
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

function parseIfacePhases(text) {
  const lines = String(text || "").split(/\r?\n/);
  const head = [];
  const phases = [];
  let current = null;
  for (const line of lines) {
    const match = line.match(IFACE_PHASE_HEADING_RE);
    if (match) {
      current = { title: match[1], body: "" };
      phases.push(current);
      continue;
    }
    if (current) current.body += (current.body ? "\n" : "") + line;
    else head.push(line);
  }
  return {
    headText: head.join("\n").trim(),
    phases: phases.map((p) => ({ title: p.title, body: p.body.trim() })),
  };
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
      const mermaidSource =
        (raw.match(/```mermaid\s*\n([\s\S]*?)```/) || [])[1]?.trim() || "";
      const withoutMermaid = raw.replace(/```mermaid[\s\S]*?```/g, "");
      const pseudo =
        (withoutMermaid.match(/```pseudocode\s*\n([\s\S]*?)```/) || [])[1]
          ?.replace(/\s+$/, "") || "";
      const afterCode = withoutMermaid.replace(/```pseudocode[\s\S]*?```/g, "");
      const split = parseIfacePhases(afterCode);
      return {
        sig,
        desc: oneSentence(split.headText),
        pseudo,
        mermaidSource,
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
  methodKey,
  bareMethodName,
} = require("./structureMeta.cjs");
const {
  extractDomainDocs,
  extractDomainMethodBodies,
} = require("./extractMethodBodies.cjs");
const { generateInterfaceMermaid, stepsToPseudo } = require("./generateInterfaceMermaid.cjs");

function typesFileForEnv(docsDir, envFile) {
  const stem = String(envFile || "").replace(/\.md$/i, "");
  if (!stem) return "";
  return path.join(docsDir, stem, "types.md");
}

function loadEnvTypes(docsDir, envFile, envName) {
  const full = typesFileForEnv(docsDir, envFile);
  if (!full || !fs.existsSync(full)) return {};
  return parseEnvTypesMarkdown(fs.readFileSync(full, "utf8"), envName);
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
    const methodSteps = Object.create(null);
    for (const d of docs.domains) {
      for (const iface of d.interfaces) {
        methodSteps[methodKey(d.name, iface.name)] = (iface.steps || []).slice();
      }
    }
    const domainNames = docs.domains.map((d) => d.name);
    parts.domains = docs.domains.map((d) => ({
      name: d.name,
      desc: d.desc,
      state: d.state,
      fields: d.fields || [],
      intro: [d.desc, d.state ? `### 字段\n\n${d.state}` : ""]
        .filter(Boolean)
        .join("\n\n"),
      interfaces: d.interfaces.map((iface) => {
        const key = methodKey(d.name, iface.name);
        const mp = phasesToDocPhases(
          (meta && meta.methodPhases && meta.methodPhases[key]) || [],
        );
        const steps = iface.steps || [];
        return {
          sig: iface.sig,
          desc: iface.desc,
          pseudo: stepsToPseudo(steps),
          phases: mp,
          mermaidSource: generateInterfaceMermaid({
            method: iface.name,
            domain: d.name,
            domains: domainNames,
            event: iface.event || "",
            steps,
            bodyLines: iface.bodyLines || [],
            phases: mp,
            methodSteps,
            expand: true,
          }),
        };
      }),
    }));
  } else {
    // 兼容旧 Markdown Domain（过渡）
    for (const d of parts.domains || []) {
      for (const iface of d.interfaces || []) {
        const meth =
          bareMethodName(iface.sig) ||
          String(iface.sig || "").replace(/\(.*$/, "");
        const key = methodKey(d.name, meth);
        const mp = phasesToDocPhases(
          (meta && meta.methodPhases && meta.methodPhases[key]) || [],
        );
        if (mp.length) iface.phases = mp;
        const bodies = extractDomainMethodBodies(envRaw || "");
        iface.mermaidSource = generateInterfaceMermaid({
          method: meth,
          bodyLines: bodies[key] || [],
          phases: iface.phases || mp,
        });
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
    preTests: sectionAfter(headText, "项目前测试"),
    phases,
    domains: rawDomains.map(({ name, body }) => {
      const { intro, interfaces } = parseDomainBody(body);
      return { name, intro, interfaces };
    }),
  };
}

function listLinkedEnvironments(projectRaw) {
  const links = [
    ...String(projectRaw || "").matchAll(
      /%%\s*@link-environment\s+"([^"]+)"\s+\[\[([^\]]+)\]\]/g,
    ),
  ];
  return links.map(([, name, file]) => ({ name, file }));
}

function siblingTestDir(docsDir) {
  return path.join(docsDir, "test");
}

function readSiblingTest(docsDir, fileName) {
  const full = path.join(siblingTestDir(docsDir), fileName);
  if (!fs.existsSync(full)) return "";
  return fs.readFileSync(full, "utf8");
}

function pickProjectDoc(docsDir) {
  const candidates = ["__Project.md", "__Requirements.md", "__Plan.md"];
  for (const name of candidates) {
    const full = path.join(docsDir, name);
    if (!fs.existsSync(full)) continue;
    const raw = fs.readFileSync(full, "utf8");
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
      path: "docs/" + name,
      testPath: testRaw ? "docs/test/__Project.md" : "",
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
function loadWorkspaceDocs(docsDir) {
  const projectPath = path.join(docsDir, "__Project.md");
  const projectRaw = fs.existsSync(projectPath)
    ? fs.readFileSync(projectPath, "utf8")
    : "";
  const projectDoc = pickProjectDoc(docsDir);
  const environments = [];
  for (const { name, file } of listLinkedEnvironments(projectRaw)) {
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
    const raw = fs.readFileSync(envPath, "utf8");
    const markdown = stripControlledFlowFence(raw);
    const testRaw = readSiblingTest(docsDir, file);
    const meta = extractStructureMeta(testRaw);
    const parts = applyStructureMetaToEnv(
      parseEnvMarkdownParts(raw),
      name,
      meta,
      raw,
    );
    environments.push({
      name,
      file,
      testPath: testRaw ? "docs/test/" + file : "",
      markdown,
      parts,
      types: loadEnvTypes(docsDir, file, name),
    });
  }
  return { projectDoc, environments };
}

module.exports = {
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
};
