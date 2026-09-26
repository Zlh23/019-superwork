"use strict";

/**
 * 接口 Mermaid = 完整方法图：
 *   1. Domain / Http 调用 → Domain 色框
 *   2. $ 伪代码 → 白描边；`若/否则` 成菱形分支（非线性列表）
 *   3. event / input / output → 本 Domain 色
 *
 * `$` 分支写法（缩进一层为 then/else 体）：
 *   $ 若 <条件>
 *     $ then 步骤…
 *   $ 否则若 <条件>
 *     $ …
 *   $ 否则
 *     $ else 步骤…
 */

const DOMAIN_PALETTE = [
  "#4da3ff",
  "#ffd43b",
  "#b780ff",
  "#39d98a",
  "#ff7a90",
  "#ff9f43",
  "#4dd9d0",
  "#f472d0",
];

function escLabel(s) {
  return String(s || "")
    .replace(/"/g, "'")
    .replace(/\n/g, " ")
    .trim();
}

function escClass(name) {
  return String(name || "x").replace(/[^A-Za-z0-9_]/g, "_");
}

function colorForDomain(name, orderedNames) {
  const list = orderedNames || [];
  let i = list.indexOf(name);
  if (i < 0) {
    let h = 0;
    for (const ch of String(name || "")) h = (h * 31 + ch.charCodeAt(0)) | 0;
    i = Math.abs(h) % DOMAIN_PALETTE.length;
  }
  return DOMAIN_PALETTE[i % DOMAIN_PALETTE.length];
}

function pickIo(phases) {
  const list = phases || [];
  const rows = list.flatMap((p) => p.rows || p.aiRows || []);
  const row = rows[0] || null;
  return {
    inn: (row && row.in) || "None",
    out: (row && row.out) || "None",
  };
}

function normalizeSteps(opts) {
  if (opts && opts.steps && opts.steps.length) {
    return opts.steps
      .map((s) => {
        if (typeof s === "string") {
          return { kind: "call", text: s, depth: 1 };
        }
        const kind =
          s.kind === "pseudo" || s.kind === "note" ? "pseudo" : "call";
        return {
          kind,
          text: s.text || "",
          depth: typeof s.depth === "number" ? s.depth : 1,
        };
      })
      .filter((s) => s.text);
  }
  return ((opts && opts.bodyLines) || [])
    .map((t) => ({ kind: "call", text: String(t || ""), depth: 1 }))
    .filter((s) => s.text);
}

function withLevels(steps) {
  const list = steps || [];
  if (!list.length) return [];
  const depths = list.map((s) =>
    typeof s.depth === "number" && s.depth > 0 ? s.depth : 1,
  );
  const uniq = [...new Set(depths)].sort((a, b) => a - b);
  return list.map((s, i) => ({
    ...s,
    level: Math.max(0, uniq.indexOf(depths[i])),
  }));
}

const INLINE_IF_RE = /^(?:若|if)\s+(.+?)[：:]\s*(.+)$/i;
const BLOCK_IF_RE = /^(?:若|if)\s+(.+)$/i;
const ELIF_RE = /^(?:否则若|elif)\s+(.+)$/i;
const ELSE_RE = /^(?:否则|else)\s*$/i;
const INLINE_ELSE_RE = /^(?:否则|else)\s*[：:]\s*(.+)$/i;

/**
 * 把扁平 steps（含 level）收成树：step | if{cond,then,else}
 */
function parseStepTree(steps) {
  const list = withLevels(steps);
  let i = 0;

  function parseBlock(minLevel) {
    const nodes = [];
    while (i < list.length) {
      const s = list[i];
      if (s.level < minLevel) break;
      if (s.level > minLevel) break;

      if (s.kind === "pseudo") {
        const inline = s.text.match(INLINE_IF_RE);
        if (inline) {
          i += 1;
          nodes.push({
            type: "if",
            cond: inline[1].trim(),
            then: [{ type: "step", kind: "pseudo", text: inline[2].trim() }],
            else: [],
          });
          continue;
        }
        const block = s.text.match(BLOCK_IF_RE);
        if (block) {
          i += 1;
          const thenNodes = parseBlock(minLevel + 1);
          let elseNodes = [];
          // elif / else 链 → 嵌进 else
          while (i < list.length && list[i].level === minLevel) {
            const t = list[i];
            if (t.kind !== "pseudo") break;
            const elif = t.text.match(ELIF_RE);
            const elseInline = t.text.match(INLINE_ELSE_RE);
            const elseOnly = t.text.match(ELSE_RE);
            if (elif) {
              i += 1;
              const elifThen = parseBlock(minLevel + 1);
              elseNodes = [
                {
                  type: "if",
                  cond: elif[1].trim(),
                  then: elifThen,
                  else: [],
                },
              ];
              // 继续看是否还有 elif/else 挂到最内层 else
              let tip = elseNodes[0];
              while (i < list.length && list[i].level === minLevel) {
                const u = list[i];
                if (u.kind !== "pseudo") break;
                const elif2 = u.text.match(ELIF_RE);
                const else2i = u.text.match(INLINE_ELSE_RE);
                const else2 = u.text.match(ELSE_RE);
                if (elif2) {
                  i += 1;
                  const moreThen = parseBlock(minLevel + 1);
                  tip.else = [
                    {
                      type: "if",
                      cond: elif2[1].trim(),
                      then: moreThen,
                      else: [],
                    },
                  ];
                  tip = tip.else[0];
                  continue;
                }
                if (else2i) {
                  i += 1;
                  tip.else = [
                    { type: "step", kind: "pseudo", text: else2i[1].trim() },
                  ];
                  break;
                }
                if (else2) {
                  i += 1;
                  tip.else = parseBlock(minLevel + 1);
                  break;
                }
                break;
              }
              break;
            }
            if (elseInline) {
              i += 1;
              elseNodes = [
                { type: "step", kind: "pseudo", text: elseInline[1].trim() },
              ];
              break;
            }
            if (elseOnly) {
              i += 1;
              elseNodes = parseBlock(minLevel + 1);
              break;
            }
            break;
          }
          nodes.push({
            type: "if",
            cond: block[1].trim(),
            then: thenNodes,
            else: elseNodes,
          });
          continue;
        }
      }

      nodes.push({ type: "step", kind: s.kind, text: s.text });
      i += 1;
    }
    return nodes;
  }

  return parseBlock(0);
}

function calleeKey(text) {
  const m = String(text || "").match(/^([A-Za-z_]\w*)\.([A-Za-z_]\w*)\s*\(/);
  if (!m) return "";
  return m[1] + "." + m[2];
}

function calleeDomain(text) {
  const key = calleeKey(text);
  return key ? key.split(".")[0] : "";
}

function expandOneLevel(steps, methodSteps) {
  if (!methodSteps) return steps;
  const out = [];
  const seen = new Set();
  for (const s of steps) {
    out.push(s);
    if (s.kind !== "call") continue;
    const key = calleeKey(s.text);
    if (!key || seen.has(key)) continue;
    const callees = methodSteps[key];
    if (!callees || !callees.length) continue;
    seen.add(key);
    const base = typeof s.depth === "number" ? s.depth : 1;
    for (const c of callees) {
      out.push({
        kind: c.kind === "pseudo" || c.kind === "note" ? "pseudo" : "call",
        text: c.text,
        // 展开成同级顺序步骤，避免打乱后续 若/否则 的缩进树
        depth: base,
      });
    }
  }
  return out;
}

function classDefLine(className, stroke) {
  return `  classDef ${className} fill:transparent,stroke:${stroke},color:${stroke}`;
}

function styleClassForStep(step, ownDomain, domainNames) {
  if (step.kind === "pseudo") return "pseudo";
  const dom = calleeDomain(step.text);
  if (dom && (domainNames || []).includes(dom)) {
    return "d_" + escClass(dom);
  }
  return "own";
}

function collectDomainsFromTree(nodes, into) {
  for (const n of nodes || []) {
    if (n.type === "step") {
      const dom = calleeDomain(n.text);
      if (dom) into.add(dom);
    } else if (n.type === "if") {
      collectDomainsFromTree(n.then, into);
      collectDomainsFromTree(n.else, into);
    }
  }
}

/**
 * @returns {{ exits: string[], labels: string[] }}
 */
function emitTree(nodes, entryIds, edgeLabels, state) {
  let tails = entryIds.slice();
  let labels = (edgeLabels || []).slice();

  function link(fromIds, toId, lbls) {
    fromIds.forEach((from, idx) => {
      const lab = (lbls && lbls[idx]) || "";
      if (lab) state.lines.push(`  ${from} -->|${escLabel(lab)}| ${toId}`);
      else state.lines.push(`  ${from} --> ${toId}`);
    });
  }

  for (const n of nodes || []) {
    if (n.type === "step") {
      const id = "S" + state.n++;
      const cls = styleClassForStep(n, state.ownDomain, state.domainNames);
      state.lines.push(`  ${id}["${escLabel(n.text)}"]:::${cls}`);
      link(tails, id, labels);
      tails = [id];
      labels = [];
      continue;
    }
    if (n.type === "if") {
      const dId = "D" + state.n++;
      state.lines.push(`  ${dId}{"${escLabel(n.cond)}?"}:::decision`);
      link(tails, dId, labels);
      const thenRes = emitTree(
        n.then && n.then.length
          ? n.then
          : [{ type: "step", kind: "pseudo", text: "（空）" }],
        [dId],
        ["是"],
        state,
      );
      if (n.else && n.else.length) {
        const elseRes = emitTree(n.else, [dId], ["否"], state);
        tails = [...thenRes.exits, ...elseRes.exits];
        labels = [
          ...thenRes.exits.map(() => ""),
          ...(elseRes.labels || []),
        ];
      } else {
        tails = [...thenRes.exits, dId];
        labels = [...thenRes.exits.map(() => ""), "否"];
      }
    }
  }
  return { exits: tails, labels };
}

/**
 * @param {{
 *   steps?: Array<{kind:string,text:string,depth?:number}|string>,
 *   bodyLines?: string[],
 *   phases?: object[],
 *   method?: string,
 *   event?: string,
 *   domain?: string,
 *   domains?: string[],
 *   methodSteps?: Record<string, Array<{kind:string,text:string,depth?:number}>>,
 *   expand?: boolean,
 * }} opts
 */
function generateInterfaceMermaid(opts) {
  const ownDomain = (opts && opts.domain) || "";
  const domainNames = (opts && opts.domains) || (ownDomain ? [ownDomain] : []);
  const ownColor = colorForDomain(ownDomain || "Domain", domainNames);

  const { inn, out } = pickIo((opts && opts.phases) || []);
  let steps = normalizeSteps(opts);
  if (opts && opts.expand !== false) {
    steps = expandOneLevel(steps, opts.methodSteps);
  }
  const tree = parseStepTree(steps);

  const lines = ["flowchart TD"];
  lines.push(classDefLine("own", ownColor));
  lines.push(
    "  classDef pseudo fill:transparent,stroke:#ffffff,color:#ffffff",
  );
  lines.push(
    "  classDef decision fill:transparent,stroke:#fbbf24,color:#fbbf24",
  );

  const seenDom = new Set();
  function ensureDom(name) {
    if (!name || !domainNames.includes(name)) return;
    const cls = "d_" + escClass(name);
    if (seenDom.has(cls)) return;
    seenDom.add(cls);
    lines.push(classDefLine(cls, colorForDomain(name, domainNames)));
  }
  for (const name of domainNames) ensureDom(name);
  const extra = new Set();
  collectDomainsFromTree(tree, extra);
  for (const name of extra) ensureDom(name);

  const event = (opts && opts.event) || "";
  if (event) {
    lines.push(`  E(["event: ${escLabel(event)}"]):::own`);
    lines.push(`  I(["input: ${escLabel(inn)}"]):::own`);
    lines.push(`  E --> I`);
  } else {
    lines.push(`  I(["input: ${escLabel(inn)}"]):::own`);
  }

  lines.push(`  O(["output: ${escLabel(out)}"]):::own`);

  if (!tree.length) {
    lines.push(`  I --> O`);
    return lines.join("\n");
  }

  const state = {
    lines,
    n: 0,
    ownDomain,
    domainNames,
  };
  const { exits, labels: exitLabels } = emitTree(tree, ["I"], [], state);
  exits.forEach((id, idx) => {
    const lab = exitLabels[idx] || "";
    if (lab) lines.push(`  ${id} -->|${escLabel(lab)}| O`);
    else lines.push(`  ${id} --> O`);
  });
  return lines.join("\n");
}

function stepsToPseudo(steps) {
  const tree = parseStepTree(normalizeSteps({ steps }));
  const out = [];
  let n = 1;
  function walk(nodes, indent) {
    const pad = "  ".repeat(indent);
    for (const node of nodes || []) {
      if (node.type === "step") {
        if (node.kind !== "pseudo" && node.kind !== "note") continue;
        out.push(`${pad}${n}. ${node.text}`);
        n += 1;
      } else if (node.type === "if") {
        out.push(`${pad}${n}. 若 ${node.cond}`);
        n += 1;
        walk(node.then, indent + 1);
        if (node.else && node.else.length) {
          out.push(`${pad}否则`);
          walk(node.else, indent + 1);
        }
      }
    }
  }
  walk(tree, 0);
  return out.join("\n");
}

module.exports = {
  generateInterfaceMermaid,
  parseStepTree,
  withLevels,
  pickIo,
  expandOneLevel,
  stepsToPseudo,
  calleeKey,
  colorForDomain,
  DOMAIN_PALETTE,
};
