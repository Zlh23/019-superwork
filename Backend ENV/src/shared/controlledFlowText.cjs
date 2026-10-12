"use strict";

function extractFlow(source) {
  const match = String(source || "").match(/```controlled-flow[^\n]*\r?\n([\s\S]*?)```/);
  return match ? match[1] : null;
}

function splitIndent(raw) {
  const expanded = String(raw || "").replace(/\t/g, "  ").replace(/\r$/, "");
  const match = expanded.match(/^( *)(.*)$/);
  return { depth: match[1].length, line: match[2].trim() };
}

module.exports = { extractFlow, splitIndent };
