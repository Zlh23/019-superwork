"use strict";

/**
 * 测试用例解析（文件在 `_docs/test/`，与 ENV/Project 同名镜像）。
 *
 * 不分阶段。用例与 CF 同形：
 *   [ ] 大义标题
 *     in: {{String}}
 *     out: out_buf[-1]={{String}}
 *     note: 说明
 *   [x] None → profile={{Profile}}
 *   [!] 失败例 → boom
 *   note: 可选（挂在上一行）
 *   title: 可选大义（挂在上一行）
 *
 * `[ ]` 未测 · `[x]` 成功 · `[!]`/`[f]` 失败（由测试 agent 写入；前端只读）。
 * 旧 `in:` / `out:`、以及 `phase …` 仍可解析。
 */

const { splitIndent } = require("../Compiler/flow/internal/shared.cjs");

function extractFlowTestsBlocks(source) {
  const text = String(source || "");
  const blocks = [];
  const re = /```flow-tests[^\n]*\r?\n([\s\S]*?)```/gi;
  let m;
  while ((m = re.exec(text))) {
    blocks.push(m[1]);
  }
  if (blocks.length) return blocks.join("\n");
  // _docs/test/ 整文件即用例（无围栏）
  return text;
}

function stripFlowTestsFence(md) {
  return String(md || "")
    .replace(/```flow-tests[^\n]*\r?\n[\s\S]*?```/gi, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function parsePhaseTitle(line) {
  const m = String(line || "")
    .trim()
    .match(/^phase\s+(.+)$/);
  return m ? m[1].trim() : "";
}

function parsePretest(line) {
  const m = String(line || "")
    .trim()
    .match(/^pretest\s+(.+)$/);
  return m ? m[1].trim() : "";
}

/** @returns {{ status: "pending"|"pass"|"fail", pass: boolean, rest: string }} */
function stripPassPrefix(line) {
  const m = String(line || "").match(/^\[([ xX!fF])\]\s*(.*)$/);
  if (!m) return { status: "pending", pass: false, rest: String(line || "") };
  const mark = m[1].toLowerCase();
  const status =
    mark === "x" ? "pass" : mark === "!" || mark === "f" ? "fail" : "pending";
  return {
    status,
    pass: status === "pass",
    rest: m[2],
  };
}

function interfaceKey(domain, meth) {
  return domain + "." + meth;
}

function bareInterfaceName(sigLine) {
  const m = String(sigLine || "").match(/^([A-Za-z_]\w*)\(/);
  return m ? m[1] : "";
}

function emptyPhase(title) {
  return { title, rows: [] };
}

function emptyRow(status) {
  return {
    title: "",
    in: "",
    out: "",
    note: "",
    status: status || "pending",
    pass: status === "pass",
  };
}

/**
 * @returns {{
 *   projectPhases: object[],
 *   envPhases: Record<string, object[]>,
 *   envPretests: Record<string, string[]>,
 *   interfacePhases: Record<string, object[]>,
 * }}
 */
function extractStructureMeta(source) {
  const body = extractFlowTestsBlocks(source);
  const projectPhases = [];
  const envPhases = Object.create(null);
  const envPretests = Object.create(null);
  const interfacePhases = Object.create(null);

  let envName = "";
  let domainName = "";
  let interfaceName = "";
  let envDepth = -1;
  let domainDepth = -1;
  let interfaceDepth = -1;
  /** @type {ReturnType<typeof emptyPhase> | null} */
  let currentPhase = null;
  let phaseDepth = -1;
  let phaseOwner = "project";

  /** @type {ReturnType<typeof emptyRow> | null} */
  let currentRow = null;

  function bagForOwner() {
    if (phaseOwner === "interface" && domainName && interfaceName) {
      const key = interfaceKey(domainName, interfaceName);
      return interfacePhases[key] || (interfacePhases[key] = []);
    }
    if (phaseOwner === "env" && envName) {
      return envPhases[envName] || (envPhases[envName] = []);
    }
    return projectPhases;
  }

  function flushRow() {
    if (currentRow && currentPhase) {
      if (!currentRow.in) currentRow.in = "None";
      if (!currentRow.out) currentRow.out = "None";
      if (!currentRow.status) {
        currentRow.status = currentRow.pass ? "pass" : "pending";
      }
      currentRow.pass = currentRow.status === "pass";
      currentPhase.rows.push(currentRow);
    }
    currentRow = null;
  }

  function closePhase() {
    flushRow();
    currentPhase = null;
    phaseDepth = -1;
  }

  function openBag(owner, depth) {
    closePhase();
    phaseOwner = owner;
    currentPhase = emptyPhase("");
    phaseDepth = depth;
    bagForOwner().push(currentPhase);
  }

  const lines = String(body || "").split(/\n/);
  for (let i = 0; i < lines.length; i++) {
    const { depth, line: rawLine } = splitIndent(lines[i]);
    if (!rawLine || rawLine.startsWith("%%")) continue;

    if (rawLine === "project" || /^project\s*:/.test(rawLine)) {
      envName = "";
      domainName = "";
      interfaceName = "";
      envDepth = domainDepth = interfaceDepth = -1;
      openBag("project", depth);
      continue;
    }

    const envMatch = rawLine.match(/^environment\s+(.+)$/);
    if (envMatch) {
      envName = envMatch[1].trim().replace(/^"|"$/g, "");
      domainName = "";
      interfaceName = "";
      envDepth = depth;
      domainDepth = interfaceDepth = -1;
      openBag("env", depth);
      continue;
    }

    const domMatch = rawLine.match(/^domain\s+([A-Za-z_]\w*)\s*$/);
    if (domMatch) {
      domainName = domMatch[1];
      domainDepth = depth;
      interfaceName = "";
      interfaceDepth = -1;
      closePhase();
      phaseOwner = "env";
      continue;
    }

    const methParen = rawLine.match(/^([A-Za-z_]\w*)\(\)\s*$/);
    if (methParen && domainName && depth > domainDepth) {
      interfaceName = methParen[1];
      interfaceDepth = depth;
      openBag("interface", depth);
      continue;
    }

    const pretest = parsePretest(rawLine);
    if (pretest) {
      if (envName) {
        (envPretests[envName] || (envPretests[envName] = [])).push(pretest);
      }
      flushRow();
      continue;
    }

    if (parsePhaseTitle(rawLine)) {
      flushRow();
      if (!currentPhase) {
        const owner =
          interfaceName && interfaceDepth >= 0 && depth > interfaceDepth
            ? "interface"
            : envName
              ? "env"
              : "project";
        if (owner === "env" && !interfaceName) {
          interfaceName = "";
          interfaceDepth = -1;
        }
        openBag(owner, depth);
      } else {
        phaseDepth = Math.min(phaseDepth, depth);
      }
      continue;
    }

    if (!currentPhase || depth <= phaseDepth) {
      if (currentPhase && depth <= phaseDepth) {
        closePhase();
        i -= 1;
      }
      continue;
    }

    if (rawLine === "ai" || rawLine === "human") {
      flushRow();
      continue;
    }

    const titleM = rawLine.match(/^title:\s*(.*)$/);
    if (titleM) {
      if (!currentRow) currentRow = emptyRow("pending");
      currentRow.title = titleM[1].trim();
      continue;
    }

    const noteM = rawLine.match(/^note:\s*(.*)$/);
    if (noteM) {
      if (!currentRow) currentRow = emptyRow("pending");
      currentRow.note = noteM[1].trim();
      continue;
    }

    const { status, pass, rest } = stripPassPrefix(rawLine);
    const line = rest;
    const hadPrefix = /^\[([ xX!fF])\]/.test(rawLine);

    const arrowM = line.match(/^(.+?)\s*→\s*(.+)$/);
    if (arrowM && !/^in:\s*/.test(line) && !/^out:\s*/.test(line)) {
      flushRow();
      currentRow = {
        ...emptyRow(status),
        in: arrowM[1].trim() || "None",
        out: arrowM[2].trim() || "None",
        pass,
        status,
      };
      continue;
    }

    const inM = line.match(/^in:\s*(.*)$/);
    const outM = line.match(/^out:\s*(.*)$/);
    if (inM || outM) {
      if (inM && currentRow && currentRow.in && currentRow.out) {
        flushRow();
      }
      if (!currentRow) currentRow = emptyRow(status);
      else if (inM && hadPrefix) {
        // 普通 `in:` 是上一条 `[x]/[!]/[ ] 标题` 的字段，不能用自身
        // 缺省的 pending 状态覆盖标题已经声明的测试结果。
        currentRow.pass = pass;
        currentRow.status = status;
      }
      if (inM) currentRow.in = inM[1].trim() || "None";
      if (outM) currentRow.out = outM[1].trim() || "None";
      continue;
    }

    // `[ ] 大义`：无箭头时整行作标题
    if (hadPrefix && line) {
      flushRow();
      currentRow = {
        ...emptyRow(status),
        title: line.trim(),
        pass,
        status,
      };
    }
  }
  flushRow();

  return { projectPhases, envPhases, envPretests, interfacePhases };
}

/** 面板数据：结构化行（通常只有一张无标题表） */
function phasesToDocPhases(phases) {
  return (phases || []).map((p) => {
    const rows = (p.rows || p.aiRows || []).map((r) => {
      const status =
        r.status === "pass" || r.status === "fail" || r.status === "pending"
          ? r.status
          : r.pass
            ? "pass"
            : "pending";
      return {
        title: r.title || "",
        in: r.in || "None",
        out: r.out || "None",
        note: r.note || "",
        status,
        pass: status === "pass",
      };
    });
    const parts = [];
    if (!rows.length) {
      parts.push("_（缺少用例：每条须含输入 → 输出）_");
    } else {
      for (const r of rows) {
        const mark =
          r.status === "pass" ? "[x]" : r.status === "fail" ? "[!]" : "[ ]";
        const head = (r.title || "").trim() || `${r.in} → ${r.out}`;
        parts.push(`${mark} ${head}`);
        if (r.title) {
          parts.push(`  in: ${r.in}`);
          parts.push(`  out: ${r.out}`);
        }
        if (r.note) parts.push(`  note: ${r.note}`);
      }
    }
    return {
      title: p.title || "",
      rows,
      aiRows: rows,
      human: [],
      body: parts.join("\n").trim(),
    };
  });
}

function pretestsToMarkdown(items) {
  return (items || []).map((t) => "- [ ] " + t).join("\n");
}

function stripStructureEntries(entries) {
  const out = [];
  let skipBelow = null;
  for (const e of entries || []) {
    const t = String(e.line || "").trim();
    if (skipBelow != null) {
      if (e.depth > skipBelow) continue;
      skipBelow = null;
    }
    if (
      /^(phase|pretest|ai|human)\b/.test(t) ||
      t.startsWith("#") ||
      t.startsWith("$")
    ) {
      skipBelow = e.depth;
      continue;
    }
    if (/^(in|out|note|title):/.test(t)) continue;
    out.push(e);
  }
  return out;
}

/** Design completeness is separate from execution semantics. */
function isPendingDocument(markdown) {
  return /^\s*<!--\s*pending\s*-->/i.test(String(markdown || ""));
}
function extractPendingDesigns(markdown, file = "") {
  const out = [];
  let fence = null;
  let body = [];
  for (const line of String(markdown || "").split(/\r?\n/)) {
    const mark = line.match(/^(`{3,}|~{3,})(.*)$/);
    if (!fence) {
      if (mark) { fence = {char:mark[1][0], length:mark[1].length, header:mark[2].trim()}; body = []; }
    } else if (mark && mark[1][0] === fence.char && mark[1].length >= fence.length && !mark[2].trim()) {
      if (/^pending(?:\s|$)/.test(fence.header)) {
        const header = fence.header.replace(/^pending\s*/, "");
        const target = header.match(/^(stage|control|environment|domain)\s+(.+?)(?:\s+parent\s+(.+))?$/);
        out.push({kind:target?.[1] || "fragment", name:target?.[2] || header, parent:target?.[3] || "", markdown:body.join("\n").trim(), file});
      }
      fence = null;
    } else body.push(line);
  }
  return out;
}

function stripPendingFragments(markdown) {
  const out = [];
  let fence = null;
  for (const line of String(markdown || "").split(/\r?\n/)) {
    const mark = line.match(/^(`{3,}|~{3,})(.*)$/);
    if (!fence) {
      if (mark) fence = {char:mark[1][0], length:mark[1].length, pending:/^pending(?:\s|$)/.test(mark[2].trim())};
      if (!fence?.pending) out.push(line);
    } else {
      if (!fence.pending) out.push(line);
      if (mark && mark[1][0] === fence.char && mark[1].length >= fence.length && !mark[2].trim()) fence = null;
    }
  }
  return out.join("\n");
}

module.exports = {
  isPendingDocument,
  stripPendingFragments,
  extractPendingDesigns,
  extractFlowTestsBlocks,
  stripFlowTestsFence,
  extractStructureMeta,
  phasesToDocPhases,
  pretestsToMarkdown,
  stripStructureEntries,
  interfaceKey,
  bareInterfaceName,
  stripPassPrefix,
};
