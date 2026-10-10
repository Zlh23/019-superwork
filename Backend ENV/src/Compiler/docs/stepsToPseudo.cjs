"use strict";

/**
 * Interface 步骤 → 可读伪代码文本（文档面板用）。
 * 不再生成 Mermaid。
 */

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

function stepsToPseudo(steps) {
  const tree = parseStepTree(normalizeSteps({ steps }));
  const out = [];
  function walk(nodes, indent) {
    const pad = "  ".repeat(indent);
    for (const node of nodes || []) {
      if (node.type === "step") {
        if (node.kind === "note") out.push(`${pad}# ${node.text}`);
        else out.push(`${pad}${node.text}`);
      } else if (node.type === "if") {
        out.push(`${pad}若 ${node.cond}`);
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
  normalizeSteps,
  parseStepTree,
  stepsToPseudo,
};
