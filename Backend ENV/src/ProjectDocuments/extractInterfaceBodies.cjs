"use strict";

/**
 * 从 controlled-flow 抽出 ENV/Domain 面板文案与方法体。
 *
 *   #  …  给人看的说明（可多行；写在 ENV / Domain / 方法的上方）
 *   $  …  伪代码步骤（方法体内；序列图不出）
 *   Other.interface() / Http.cross(...)  调用（序列图 + 接口图）
 */

const {
  extractFlow,
  splitIndent,
} = require("../Compiler/flow/internal/shared.cjs");
const { interfaceKey, bareInterfaceName } = require("./structureMeta.cjs");

/**
 * Domain 说明里的「字段」段：本 Domain 实现时要维护的内部字段（不一定叫状态）。
 * 写法（在 domain 上方的 # 说明里）：
 *   # 字段：
 *   # - name: {{Type}} — 含义
 * 「状态：」作同义标题（兼容旧说法）。
 */

const FIELD_SECTION_RE = /^(?:字段|状态)\s*[：:.]?\s*$/;
const FIELD_LINE_RE =
  /^-\s*([A-Za-z_]\w*)\s*:\s*(\{\{\s*([A-Za-z_]\w*)\s*\}\})\s*(?:[—\-–|:]\s*|\s+)(.+)$/;

const IMPLEMENTATION_FILE_RE = /\s+[：:]\s*([A-Za-z0-9_.-]+\.[A-Za-z0-9_-]+)\s*$/;

function splitImplementationFile(value) {
  const raw = String(value || "").trim();
  const match = raw.match(IMPLEMENTATION_FILE_RE);
  if (!match) return { text: raw, sourceFile: "" };
  return {
    text: raw.slice(0, match.index).trim(),
    sourceFile: match[1],
  };
}

/**
 * @param {string[]} notes
 * @returns {{ desc: string, fields: Array<{ name: string, typeName: string, typeRef: string, meaning: string }>, state: string }}
 */
function splitDomainNotes(notes) {
  /** @type {Array<{ name: string, typeName: string, typeRef: string, meaning: string }>} */
  const fields = [];
  /** @type {string[]} */
  const descParts = [];
  let inFields = false;

  for (const raw of notes || []) {
    const text = String(raw || "").trim();
    if (!text) continue;
    if (FIELD_SECTION_RE.test(text)) {
      inFields = true;
      continue;
    }
    const m = text.match(FIELD_LINE_RE);
    if (m) {
      inFields = true;
      fields.push({
        name: m[1],
        typeRef: m[2].replace(/\s+/g, ""),
        typeName: m[3],
        meaning: (m[4] || "").trim(),
      });
      continue;
    }
    // 旧写法「状态：conn、…」且无结构化字段 → 留在说明里，方便迁移可见
    if (inFields) {
      // 字段段内非列表行：并入说明，结束字段段
      inFields = false;
    }
    descParts.push(text);
  }

  const state = fields.length
    ? [
        "| 字段 | 类型 | 含义 |",
        "| --- | --- | --- |",
        ...fields.map(
          (f) =>
            `| \`${f.name}\` | ${f.typeRef} | ${f.meaning || ""} |`,
        ),
      ].join("\n")
    : "";

  return {
    desc: descParts.join("\n"),
    fields,
    state,
  };
}

function extractDomainDocs(source) {
  const flow = extractFlow(source) || String(source || "");
  /** @type {{ envDesc: string, composition: string, domains: any[], portFaces: string[] }} */
  const out = {
    envDesc: "",
    composition: "",
    domains: [],
    /** `port Bridge FaceDomain` 的朝向 Domain：对外接口，Domain 图不展开其方法体 */
    portFaces: [],
  };

  let inEnv = false;

  /** @type {any} */
  let domain = null;
  let domainDepth = -1;
  let interfaceLevel = -1;

  /** @type {any} */
  let iface = null;
  let interfaceDepth = -1;

  /** @type {Record<string, string>} */
  const pendingEvents = Object.create(null);

  /** 尚未挂上的 # 说明：按出现顺序，挂到下一个同缩进的 domain / 接口 */
  /** @type {Array<{ depth: number, text: string }>} */
  let pendingNotes = [];

  function flushIface() {
    iface = null;
    interfaceDepth = -1;
  }

  function flushDomain() {
    flushIface();
    domain = null;
    domainDepth = -1;
    interfaceLevel = -1;
  }

  function takeNotesAtDepth(depth) {
    const kept = [];
    const taken = [];
    for (const n of pendingNotes) {
      if (n.depth === depth) taken.push(n.text);
      else kept.push(n);
    }
    pendingNotes = kept;
    return taken;
  }

  function appendEnvNote(text) {
    if (!text) return;
    if (/^-\s/.test(text) || text.startsWith("- ")) {
      out.composition = out.composition
        ? out.composition + "\n" + text
        : text;
    } else {
      out.envDesc = out.envDesc ? out.envDesc + "\n" + text : text;
    }
  }

  function pushStep(kind, text, depth) {
    if (!iface || !text) return;
    const parsed = splitImplementationFile(text);
    if (!parsed.text) return;
    const rel = interfaceDepth >= 0 ? depth - interfaceDepth : 1;
    iface.steps.push({
      kind,
      text: parsed.text,
      sourceFile: parsed.sourceFile,
      depth: rel > 0 ? rel : 1,
    });
    iface.bodyLines.push(parsed.text);
  }

  const lines = flow.split(/\n/);
  for (let i = 0; i < lines.length; i++) {
    const { depth, line } = splitIndent(lines[i]);
    if (!line || line.startsWith("%%") || line.startsWith("project:")) continue;

    // # 说明（给人看；挂到下一个 port / domain / 接口）
    if (line.startsWith("#")) {
      const text = line.replace(/^#\s?/, "").trim();
      if (text) pendingNotes.push({ depth, text });
      continue;
    }

    if (line.startsWith("declare environment")) {
      inEnv = true;
      flushDomain();
      pendingNotes = [];
      continue;
    }

    if (line.startsWith("stage ")) {
      inEnv = false;
      flushDomain();
      pendingNotes = [];
      continue;
    }

    // port：此前同层 # 属于 ENV 说明 / 组成；记下朝向 Domain
    const portMatch = line.match(/^port\s+([A-Za-z_]\w*)\s+([A-Za-z_]\w*)\s*$/);
    if (portMatch && inEnv) {
      for (const n of takeNotesAtDepth(depth)) appendEnvNote(n);
      const face = portMatch[2];
      if (face && !out.portFaces.includes(face)) out.portFaces.push(face);
      continue;
    }
    if (/^port\s+/.test(line) && inEnv) {
      for (const n of takeNotesAtDepth(depth)) appendEnvNote(n);
      continue;
    }

    const domMatch = line.match(/^(?:domain|module|export)\s+([A-Za-z_]\w*)\s*$/);
    if (domMatch && inEnv) {
      flushDomain();
      const notes = takeNotesAtDepth(depth);
      const split = splitDomainNotes(notes);
      domain = {
        name: domMatch[1],
        desc: split.desc,
        state: split.state,
        fields: split.fields,
        interfaces: [],
      };
      domainDepth = depth;
      out.domains.push(domain);
      continue;
    }

    const evMatch = line.match(
      /^event\s+(\S+)\s*(?:→|->)\s*([A-Za-z_]\w*)\(\)\s*$/,
    );
    if (evMatch && domain && depth > domainDepth) {
      pendingEvents[interfaceKey(domain.name, evMatch[2])] = evMatch[1];
      continue;
    }

    const declarationKind = line.startsWith("behavior ") ? "stage-behavior" : "interface";
    const methMatch = line.replace(/^behavior\s+/, "").match(
      /^([A-Za-z_]\w*)\((.*)\)(?:\s*(?:→|->)\s*(\S+))?(?:\s*\[([^\]]*)\])?\s*\{?\s*$/,
    );
    if (methMatch && domain && depth > domainDepth) {
      if (interfaceLevel < 0) interfaceLevel = depth;
      if (depth === interfaceLevel) {
        const key = interfaceKey(domain.name, methMatch[1]);
        const notes = takeNotesAtDepth(depth);
        iface = {
          sig: methMatch[3]
            ? `${methMatch[1]}() → ${methMatch[3]}`
            : `${methMatch[1]}()`,
          name: methMatch[1],
          declarationKind,
          desc: notes.join("\n"),
          event: pendingEvents[key] || "",
          steps: [],
          bodyLines: [],
        };
        interfaceDepth = depth;
        domain.interfaces.push(iface);
      }
      continue;
    }

    // $ 伪代码
    if (line.startsWith("$")) {
      const text = line.replace(/^\$\s?/, "").trim();
      if (iface && interfaceDepth >= 0 && depth > interfaceDepth) {
        pushStep("pseudo", text, depth);
      }
      continue;
    }

    if (
      iface &&
      interfaceDepth >= 0 &&
      depth > interfaceDepth &&
      !/^(phase|pretest|ai|human)\b/.test(line) &&
      !/^(in|out|note):/.test(line) &&
      !line.startsWith("event ")
    ) {
      pushStep("call", line, depth);
    }
  }

  return out;
}

function extractDomainInterfaceBodies(source) {
  const docs = extractDomainDocs(source);
  /** @type {Record<string, string[]>} */
  const bodies = Object.create(null);
  for (const d of docs.domains) {
    for (const iface of d.interfaces) {
      bodies[interfaceKey(d.name, iface.name)] = iface.bodyLines.slice();
    }
  }
  return bodies;
}

function extractDomainInterfaceSteps(source) {
  const docs = extractDomainDocs(source);
  /** @type {Record<string, Array<{ kind: string, text: string }>>} */
  const map = Object.create(null);
  for (const d of docs.domains) {
    for (const iface of d.interfaces) {
      map[interfaceKey(d.name, iface.name)] = (iface.steps || []).slice();
    }
  }
  return map;
}

module.exports = {
  extractDomainDocs,
  extractDomainInterfaceBodies,
  extractDomainInterfaceSteps,
  splitDomainNotes,
  interfaceKey,
  bareInterfaceName,
  splitImplementationFile,
};
