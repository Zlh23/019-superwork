"use strict";
const { parse } = require("yaml");
const ACTIONS = new Set(["keep", "create", "modify", "deprecate", "delete", "move"]);
const STATES = new Set(["pending", "in-progress", "completed", "blocked", "cancelled"]);
const KEYS = new Set(["id", "action", "status", "path", "reason", "target", "targetDesign", "dependsOn", "verification"]);
function parseSourceChanges(markdown) {
  const sourceChanges = [], sourceChangeErrors = [], ids = new Set();
  const fences = String(markdown || "").matchAll(/^```source-changes[ \t]*\r?\n([\s\S]*?)^```[ \t]*$/gm);
  for (const [fenceIndex, match] of Array.from(fences).entries()) {
    let rows;
    try { rows = parse(match[1]); } catch (error) { sourceChangeErrors.push(`源码变更计划 ${fenceIndex + 1}：YAML 无法解析：${error.message}`); continue; }
    if (!Array.isArray(rows)) { sourceChangeErrors.push(`源码变更计划 ${fenceIndex + 1}：必须是数组`); continue; }
    rows.forEach((row, index) => {
      const label = `源码变更计划 ${fenceIndex + 1}/${index + 1}`;
      if (!row || typeof row !== "object" || Array.isArray(row)) { sourceChangeErrors.push(`${label}：条目必须是对象`); return; }
      const issues = [];
      for (const key of Object.keys(row)) if (!KEYS.has(key)) issues.push(`未知字段 ${key}`);
      for (const key of ["id", "action", "status", "path", "reason"]) if (typeof row[key] !== "string" || !row[key].trim()) issues.push(`缺少非空字符串 ${key}`);
      if (!ACTIONS.has(row.action)) issues.push("非法 action");
      if (!STATES.has(row.status)) issues.push("非法 status");
      for (const key of ["target", "targetDesign"]) if (row[key] !== undefined && (typeof row[key] !== "string" || !row[key].trim())) issues.push(`非法 ${key}`);
      for (const key of ["dependsOn", "verification"]) if (row[key] !== undefined && (!Array.isArray(row[key]) || row[key].some(value => typeof value !== "string" || !value.trim()))) issues.push(`非法 ${key}`);
      if (row.action === "move" && (!row.target || !row.targetDesign)) issues.push("move 必须声明 target 与 targetDesign");
      const id = typeof row.id === "string" ? row.id.trim() : "";
      if (ids.has(id)) issues.push(`重复 id ${id}`);
      if (issues.length) { sourceChangeErrors.push(`${label}：${issues.join("；")}`); return; }
      ids.add(id);
      const normalized = {};
      for (const key of Object.keys(row)) normalized[key] = Array.isArray(row[key]) ? row[key].map(value => value.trim()) : row[key].trim();
      sourceChanges.push(normalized);
    });
  }
  return { sourceChanges, sourceChangeErrors };
}
module.exports = { parseSourceChanges };
