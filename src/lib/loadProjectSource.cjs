"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { extractFlow } = require("./flow/internal/shared.cjs");

/** 去掉 Project 里的 declare environment 块（含缩进子行），保留 bind / stage */
function stripDeclareEnvironmentBlocks(flow) {
  const lines = String(flow || "").split("\n");
  const out = [];
  let skipping = false;
  for (const raw of lines) {
    const trimmed = raw.trim();
    const indented = /^\s/.test(raw);
    if (!indented && /^declare environment\s+/.test(trimmed)) {
      skipping = true;
      continue;
    }
    if (skipping) {
      if (!indented && trimmed !== "") skipping = false;
      else continue;
    }
    if (!skipping) out.push(raw);
  }
  return out.join("\n");
}

/**
 * 装配 Project：按 @link-environment 注入各 Environment 文档，再接上 Project 的 bind/stage。
 * @param {string} docsDir 含 __Project.md 的 docs 目录
 * @returns {string} 可交给 parseFlow 的 markdown（含 controlled-flow 围栏）
 */
function loadProjectSource(docsDir) {
  const projectPath = path.join(docsDir, "__Project.md");
  const raw = fs.readFileSync(projectPath, "utf8");
  const links = [
    ...raw.matchAll(/%%\s*@link-environment\s+"([^"]+)"\s+\[\[([^\]]+)\]\]/g),
  ];
  const envFlows = [];
  for (const [, envName, file] of links) {
    const envPath = path.join(docsDir, file);
    if (!fs.existsSync(envPath)) {
      throw new Error("缺少 Environment 文档：" + file + "（" + envName + "）");
    }
    const envFlow = extractFlow(fs.readFileSync(envPath, "utf8"));
    if (!envFlow) {
      throw new Error("Environment 文档无 controlled-flow：" + file);
    }
    envFlows.push(envFlow.trim());
  }
  const projectFlow = extractFlow(raw) || "";
  const rest = stripDeclareEnvironmentBlocks(projectFlow).trim();
  const body = [...envFlows, rest].filter(Boolean).join("\n\n");
  return "```controlled-flow\n" + body + "\n```\n";
}

module.exports = { loadProjectSource, stripDeclareEnvironmentBlocks };
