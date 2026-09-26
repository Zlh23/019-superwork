"use strict";

/**
 * 测试用例解析（文件在 `docs/test/`，与 ENV/Project 同名镜像）。
 *
 * 不分阶段。用例与 CF 同形：
 *   [ ] {{String}} → out_buf[-1]={{String}}
 *   [x] None → profile={{Profile}}
 *   note: 可选（挂在上一行）
 *
 * `[x]` / `[ ]` = 是否成功（由测试 agent 写入；前端只读）。
 * 旧 `in:` / `out:`、以及 `phase …` 仍可解析。
 */

const { splitIndent } = require("../flow/internal/shared.cjs");

function extractFlowTestsBlocks(source) {
  const text = String(source || "");
  const blocks = [];
  const re = /```flow-tests[^\n]*\r?\n([\s\S]*?)```/gi;
  let m;
  while ((m = re.exec(text))) {
    blocks.push(m[1]);
  }
  if (blocks.length) return blocks.join("\n");
  // docs/test/ 整文件即用例（无围栏）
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

function stripPassPrefix(line) {
  const m = String(line || "").match(/^\[([ xX])\]\s*(.*)$/);
  if (!m) return { pass: false, rest: String(line || "") };
  return {
    pass: m[1].toLowerCase() === "x",
    rest: m[2],
  };
}

function methodKey(domain, meth) {
  return domain + "." + meth;
}

function bareMethodName(sigLine) {
  const m = String(sigLine || "").match(/^([A-Za-z_]\w*)\(/);
  return m ? m[1] : "";
}

function emptyPhase(title) {
  return { title, rows: [] };
}

/**
 * @returns {{
 *   projectPhases: object[],
 *   envPhases: Record<string, object[]>,
 *   envPretests: Record<string, string[]>,
 *   methodPhases: Record<string, object[]>,
 * }}
 */
function extractStructureMeta(source) {
  const body = extractFlowTestsBlocks(source);
  const projectPhases = [];
  const envPhases = Object.create(null);
  const envPretests = Object.create(null);
  const methodPhases = Object.create(null);

  let envName = "";
  let domainName = "";
  let methodName = "";
  let envDepth = -1;
  let domainDepth = -1;
  let methodDepth = -1;
  /** @type {ReturnType<typeof emptyPhase> | null} */
  let currentPhase = null;
  let phaseDepth = -1;
  let phaseOwner = "project";

  /** @type {{ in: string, out: string, note: string, pass: boolean } | null} */
  let currentRow = null;

  function bagForOwner() {
    if (phaseOwner === "method" && domainName && methodName) {
      const key = methodKey(domainName, methodName);
      return methodPhases[key] || (methodPhases[key] = []);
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
      if (typeof currentRow.pass !== "boolean") currentRow.pass = false;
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
      methodName = "";
      envDepth = domainDepth = methodDepth = -1;
      openBag("project", depth);
      continue;
    }

    const envMatch = rawLine.match(/^environment\s+(.+)$/);
    if (envMatch) {
      envName = envMatch[1].trim().replace(/^"|"$/g, "");
      domainName = "";
      methodName = "";
      envDepth = depth;
      domainDepth = methodDepth = -1;
      openBag("env", depth);
      continue;
    }

    const domMatch = rawLine.match(/^domain\s+([A-Za-z_]\w*)\s*$/);
    if (domMatch) {
      domainName = domMatch[1];
      domainDepth = depth;
      methodName = "";
      methodDepth = -1;
      closePhase();
      phaseOwner = "env";
      continue;
    }

    const methParen = rawLine.match(/^([A-Za-z_]\w*)\(\)\s*$/);
    if (methParen && domainName && depth > domainDepth) {
      methodName = methParen[1];
      methodDepth = depth;
      openBag("method", depth);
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
          methodName && methodDepth >= 0 && depth > methodDepth
            ? "method"
            : envName
              ? "env"
              : "project";
        if (owner === "env" && !methodName) {
          methodName = "";
          methodDepth = -1;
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

    const noteM = rawLine.match(/^note:\s*(.*)$/);
    if (noteM) {
      if (!currentRow) currentRow = { in: "", out: "", note: "", pass: false };
      currentRow.note = noteM[1].trim();
      continue;
    }

    const { pass, rest } = stripPassPrefix(rawLine);
    const line = rest;

    const arrowM = line.match(/^(.+?)\s*→\s*(.+)$/);
    if (arrowM && !/^in:\s*/.test(line) && !/^out:\s*/.test(line)) {
      flushRow();
      currentRow = {
        in: arrowM[1].trim() || "None",
        out: arrowM[2].trim() || "None",
        note: "",
        pass,
      };
      continue;
    }

    const inM = line.match(/^in:\s*(.*)$/);
    const outM = line.match(/^out:\s*(.*)$/);
    if (inM || outM) {
      if (inM && currentRow && currentRow.in && currentRow.out) {
        flushRow();
      }
      if (!currentRow) currentRow = { in: "", out: "", note: "", pass };
      else if (inM) currentRow.pass = pass;
      if (inM) currentRow.in = inM[1].trim() || "None";
      if (outM) currentRow.out = outM[1].trim() || "None";
      continue;
    }
  }
  flushRow();

  return { projectPhases, envPhases, envPretests, methodPhases };
}

/** 面板数据：结构化行（通常只有一张无标题表） */
function phasesToDocPhases(phases) {
  return (phases || []).map((p) => {
    const rows = (p.rows || p.aiRows || []).map((r) => ({
      in: r.in || "None",
      out: r.out || "None",
      note: r.note || "",
      pass: !!r.pass,
    }));
    const parts = [];
    if (!rows.length) {
      parts.push("_（缺少用例：每条须含输入 → 输出）_");
    } else {
      parts.push("| 成功 | 输入 | 输出 | 说明 |");
      parts.push("| --- | --- | --- | --- |");
      for (const r of rows) {
        const note = (r.note || "").replace(/\|/g, "\\|");
        parts.push(
          `| ${r.pass ? "[x]" : "[ ]"} | \`${r.in}\` | \`${r.out}\` | ${note} |`,
        );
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
    if (/^(in|out|note):/.test(t)) continue;
    out.push(e);
  }
  return out;
}

module.exports = {
  extractFlowTestsBlocks,
  stripFlowTestsFence,
  extractStructureMeta,
  phasesToDocPhases,
  pretestsToMarkdown,
  stripStructureEntries,
  methodKey,
  bareMethodName,
  stripPassPrefix,
};
