"use strict";

/** Per-projection PortIn indexing and inbound entry lookup. */

const { isAsyncFrame, typeKey } = require("./shared.cjs");

function indexPortIns(nodes, stageLabel, envName, portInIndex, warnings) {
  for (const node of nodes || []) {
    if (node.kind === "env") {
      indexPortIns(node.children, stageLabel, node.envName, portInIndex, warnings);
      continue;
    }
    if (node.kind === "port-in") {
      if (!envName) {
        warnings.push("on " + node.portName + " 必须写在 env 段内");
        continue;
      }
      const key = stageLabel + "\0" + envName + "\0" + node.portName + "\0" + typeKey(node.args);
      if (portInIndex[key])
        warnings.push("重复的 port input：" + envName + "." + node.portName + " " + node.args);
      portInIndex[key] = { node, envName, stageLabel };
      node._portInKey = key;
      node._envName = envName;
      indexPortIns(node.children, stageLabel, envName, portInIndex, warnings);
      continue;
    }
    if (node.kind === "alt" || node.kind === "par" || node.kind === "switch") {
      for (const arm of node.arms || [])
        indexPortIns(arm.children, stageLabel, envName, portInIndex, warnings);
      continue;
    }
    if (node.children) indexPortIns(node.children, stageLabel, envName, portInIndex, warnings);
  }
}

function buildPortInIndex(blocks, warnings) {
  const portInIndex = {};
  for (const item of blocks) indexPortIns(item.children, item.label, null, portInIndex, warnings);
  return portInIndex;
}

function entryDomainOf(nodes) {
  for (const child of nodes || []) {
    if (child.kind === "event") return child.domain;
    if (child.kind === "call") return child.module;
    if (child.kind === "mount" || child.kind === "unmount" || isAsyncFrame(child.kind))
      return child.domain;
    if (child.kind === "await") {
      const nested = entryDomainOf(child.children);
      if (nested) return nested;
    }
  }
  return null;
}

module.exports = {
  buildPortInIndex,
  entryDomainOf,
};
