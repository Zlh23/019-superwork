"use strict";

/**
 * emit 出图用的 actor 映射与连线辅助。
 * actorRemap 由 emitFromIr 在每次编译开头重置。
 */

let actorRemap = Object.create(null);

function resetActorRemap() {
  actorRemap = Object.create(null);
}

function setActorRemap(map) {
  actorRemap = map || Object.create(null);
}

function actorOf(name) {
  const n = String(name || "").trim();
  return (n && actorRemap[n]) || n;
}

function mapActor(from, to) {
  const src = String(from || "").trim();
  const dst = String(to || "").trim();
  if (src && dst) actorRemap[src] = dst;
}

function hasActorRemap(name) {
  return !!actorRemap[String(name || "").trim()];
}

function isLinkTypeLabel(value) {
  const text = String(value || "").trim();
  if (/^\{\{[A-Z][A-Za-z0-9_]*\}\}$/.test(text)) return true;
  if (/^[A-Z][A-Za-z0-9_]*$/.test(text)) return true;
  return false;
}

/** 接口方块只要函数名；括号/参数/返回值由箭头与上下文表达 */
function interfaceBoxName(methodOrSig) {
  const raw = String(methodOrSig || "").trim();
  if (!raw) return "";
  const bare = raw.replace(/\s*(?:→|->).*$/, "").replace(/\(.*$/, "").trim();
  return bare || raw;
}

function emitWireType(emitLine, from, to, type, dashed) {
  emitLine(actorOf(from) + (dashed ? "-->>" : "->>") + actorOf(to) + ": " + type);
}

/** 注释连线：# 开头自由文字，不进公开接口校验 */
function emitAnnotate(emitLine, caller, node, moduleEnv, warnings) {
  if (!caller) {
    warnings.push("# 注释连线需要有发起方上下文：" + node.module + ": " + node.text);
    return;
  }
  if (!moduleEnv[node.module]) {
    warnings.push("# 注释连线找不到 Domain：" + node.module);
    return;
  }
  const text = String(node.text || "").trim();
  if (!text) {
    warnings.push("# 注释连线缺少文字：" + node.module);
    return;
  }
  // Mermaid 把 ASCII # 当 markdown 标题，标签会被吃掉；用全角井号进图
  emitLine(caller + "-->>" + node.module + ": ＃ " + text);
}

module.exports = {
  resetActorRemap,
  setActorRemap,
  actorOf,
  mapActor,
  hasActorRemap,
  isLinkTypeLabel,
  interfaceBoxName,
  emitWireType,
  emitAnnotate,
};
