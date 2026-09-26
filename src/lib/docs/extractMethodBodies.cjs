"use strict";

/**
 * 从 controlled-flow 抽出 ENV/Domain 面板文案与方法体。
 *
 *   #  …  给人看的说明（可多行；写在 ENV / Domain / 方法的上方）
 *   $  …  伪代码步骤（方法体内；序列图不出）
 *   Other.method() / Http.cross(...)  调用（序列图 + 接口图）
 */

const {
  extractFlow,
  splitIndent,
} = require("../flow/internal/shared.cjs");
const { methodKey, bareMethodName } = require("./structureMeta.cjs");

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
  /** @type {{ envDesc: string, composition: string, domains: any[] }} */
  const out = { envDesc: "", composition: "", domains: [] };

  let inEnv = false;

  /** @type {any} */
  let domain = null;
  let domainDepth = -1;
  let methodLevel = -1;

  /** @type {any} */
  let iface = null;
  let methodDepth = -1;

  /** @type {Record<string, string>} */
  const pendingEvents = Object.create(null);

  /** 尚未挂上的 # 说明：按出现顺序，挂到下一个同缩进的 domain / 方法 */
  /** @type {Array<{ depth: number, text: string }>} */
  let pendingNotes = [];

  function flushIface() {
    iface = null;
    methodDepth = -1;
  }

  function flushDomain() {
    flushIface();
    domain = null;
    domainDepth = -1;
    methodLevel = -1;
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
    const rel = methodDepth >= 0 ? depth - methodDepth : 1;
    iface.steps.push({
      kind,
      text,
      depth: rel > 0 ? rel : 1,
    });
    iface.bodyLines.push(text);
  }

  const lines = flow.split(/\n/);
  for (let i = 0; i < lines.length; i++) {
    const { depth, line } = splitIndent(lines[i]);
    if (!line || line.startsWith("%%") || line.startsWith("project:")) continue;

    // # 说明（给人看；挂到下一个 port / domain / 方法）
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

    // port：此前同层 # 属于 ENV 说明 / 组成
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
      pendingEvents[methodKey(domain.name, evMatch[2])] = evMatch[1];
      continue;
    }

    const methMatch = line.match(
      /^([A-Za-z_]\w*)\((.*)\)(?:\s*(?:→|->)\s*(\S+))?(?:\s*\[([^\]]*)\])?\s*\{?\s*$/,
    );
    if (methMatch && domain && depth > domainDepth) {
      if (methodLevel < 0) methodLevel = depth;
      if (depth === methodLevel) {
        const key = methodKey(domain.name, methMatch[1]);
        const notes = takeNotesAtDepth(depth);
        iface = {
          sig: methMatch[3]
            ? `${methMatch[1]}() → ${methMatch[3]}`
            : `${methMatch[1]}()`,
          name: methMatch[1],
          desc: notes.join("\n"),
          event: pendingEvents[key] || "",
          steps: [],
          bodyLines: [],
        };
        methodDepth = depth;
        domain.interfaces.push(iface);
      }
      continue;
    }

    // $ 伪代码
    if (line.startsWith("$")) {
      const text = line.replace(/^\$\s?/, "").trim();
      if (iface && methodDepth >= 0 && depth > methodDepth) {
        pushStep("pseudo", text, depth);
      }
      continue;
    }

    if (
      iface &&
      methodDepth >= 0 &&
      depth > methodDepth &&
      !/^(phase|pretest|ai|human)\b/.test(line) &&
      !/^(in|out|note):/.test(line) &&
      !line.startsWith("event ")
    ) {
      pushStep("call", line, depth);
    }
  }

  return out;
}

function extractDomainMethodBodies(source) {
  const docs = extractDomainDocs(source);
  /** @type {Record<string, string[]>} */
  const bodies = Object.create(null);
  for (const d of docs.domains) {
    for (const iface of d.interfaces) {
      bodies[methodKey(d.name, iface.name)] = iface.bodyLines.slice();
    }
  }
  return bodies;
}

function extractDomainMethodSteps(source) {
  const docs = extractDomainDocs(source);
  /** @type {Record<string, Array<{ kind: string, text: string }>>} */
  const map = Object.create(null);
  for (const d of docs.domains) {
    for (const iface of d.interfaces) {
      map[methodKey(d.name, iface.name)] = (iface.steps || []).slice();
    }
  }
  return map;
}

module.exports = {
  extractDomainDocs,
  extractDomainMethodBodies,
  extractDomainMethodSteps,
  splitDomainNotes,
  methodKey,
  bareMethodName,
};
