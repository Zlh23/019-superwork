"use strict";

/**
 * 协程/线程等 async frame 的投影辅助（写入 sequenceModel）。
 */

const { resolveInterfaceSig } = require("./shared.cjs");
const { actorOf, interfaceBoxName } = require("./emitWires.cjs");

function asyncFrameMermaidLabel(node, declaredInterfaces) {
  const sig = resolveInterfaceSig(
    declaredInterfaces,
    node.domain,
    node.interface || node.label,
  );
  return node.kind + " " + node.domain + " " + sig;
}

function asyncFramePillText(node, declaredInterfaces) {
  return (
    resolveInterfaceSig(
      declaredInterfaces,
      node.domain,
      node.interface || node.label,
    ) +
    " · " +
    node.kind
  );
}

/** 协程/线程：与 event 同款自环时间点，不再画虚线大框 */
function emitAsyncFrameAsSelfTick(
  emitLine,
  node,
  declaredInterfaces,
  moduleEnv,
  warnings,
  emitChild,
) {
  if (!moduleEnv[node.domain]) {
    warnings.push(node.kind + " 找不到 Domain：" + node.domain);
    return;
  }
  const meth = interfaceBoxName(node.interface || node.label);
  emitLine(node.domain + "->>" + node.domain + ": " + node.kind);
  emitLine("Note over " + actorOf(node.domain) + ": interface " + meth);
  const leadName = node.interface || node.label || "";
  for (const child of node.children || []) {
    if (
      child.kind === "call" &&
      child.module === node.domain &&
      child.interface === leadName
    ) {
      for (const nested of child.children || []) emitChild(nested, node.domain);
      continue;
    }
    emitChild(child, node.domain);
  }
}

module.exports = {
  asyncFrameMermaidLabel,
  asyncFramePillText,
  emitAsyncFrameAsSelfTick,
};
