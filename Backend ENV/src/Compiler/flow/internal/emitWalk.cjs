"use strict";

/**
 * emit 前的树遍历：校验、页签、port-in 索引。
 */

const { isFrameBox, isAsyncFrame, typeKey, collectStageEventGroups } = require("./shared.cjs");


function walkAsyncFrames(nodes, moduleEnv, declaredEvents, warnings) {
  for (const node of nodes || []) {
    if (isAsyncFrame(node.kind) || node.kind === "mount" || node.kind === "unmount") {
      if (!moduleEnv[node.domain])
        warnings.push(
          (node.kind === "mount" || node.kind === "unmount" ? node.kind + " " : "") +
            (node.asyncKind || node.kind) +
            " 找不到 Domain：" +
            node.domain,
        );
    }
    if (node.kind === "event") {
      if (!moduleEnv[node.domain]) warnings.push("event 找不到 Domain：" + node.domain);
      else {
        const bag = declaredEvents[node.domain] || [];
        if (bag.length && !bag.includes(node.event)) {
          warnings.push(node.domain + " 未声明 event " + node.event);
        }
      }
    }
    if (isFrameBox(node.kind) || node.kind === "mount" || node.kind === "unmount" || node.kind === "event")
      walkAsyncFrames(node.children, moduleEnv, declaredEvents, warnings);
    else if (node.kind === "request" || node.kind === "cross" || node.kind === "call" || node.kind === "sub")
      walkAsyncFrames(node.children, moduleEnv, declaredEvents, warnings);
    else if (node.kind === "alt" || node.kind === "par" || node.kind === "switch") {
      for (const arm of node.arms || [])
        walkAsyncFrames(arm.children, moduleEnv, declaredEvents, warnings);
    }
  }
}

function collectDomains(nodes, into) {
  for (const node of nodes || []) {
    if (node.kind === "call" || node.kind === "sub" || node.kind === "annotate") {
      if (node.module) into.add(node.module);
    }
    if (node.kind === "event" || node.kind === "mount" || node.kind === "unmount" || isAsyncFrame(node.kind)) {
      if (node.domain) into.add(node.domain);
    }
    if (node.kind === "env" || node.kind === "port-in" || node.kind === "await") {
      collectDomains(node.children, into);
      continue;
    }
    if (node.children) collectDomains(node.children, into);
    if (node.arms) for (const arm of node.arms) collectDomains(arm.children, into);
  }
}

function findAnchorDomain(nodes, exportNames) {
  for (const node of nodes || []) {
    if (node.kind === "event" && node.domain) return node.domain;
    if (isAsyncFrame(node.kind) && node.domain) return node.domain;
    if (node.kind === "env" || node.kind === "port-in" || node.kind === "await") {
      const hit = findAnchorDomain(node.children, exportNames);
      if (hit) return hit;
      continue;
    }
    if (node.children) {
      const hit = findAnchorDomain(node.children, exportNames);
      if (hit) return hit;
    }
    if (node.arms) {
      for (const arm of node.arms) {
        const hit = findAnchorDomain(arm.children, exportNames);
        if (hit) return hit;
      }
    }
  }
  for (const node of nodes || []) {
    if (node.kind === "call" || node.kind === "sub") {
      if (node.module && !exportNames.has(node.module)) return node.module;
    }
    if (node.kind === "env" || node.kind === "port-in" || node.kind === "await") {
      const hit = findAnchorDomain(node.children, exportNames);
      if (hit) return hit;
    }
    if (node.children) {
      const hit = findAnchorDomain(node.children, exportNames);
      if (hit) return hit;
    }
  }
  return "";
}

function collectEnvs(nodes, into) {
  for (const node of nodes || []) {
    if (node.kind === "env" && node.envName) into.add(node.envName);
    if (node.children) collectEnvs(node.children, into);
    if (node.arms) for (const arm of node.arms) collectEnvs(arm.children, into);
  }
}

function stampAlts(nodes, stageLabel, fromIface, state) {
  for (const node of nodes || []) {
    if (node.kind === "alt") {
      // Interface 体内 alt：不盖 altKey，时序图展开全部臂
      if (fromIface) {
        for (const arm of node.arms || []) {
          stampAlts(arm.children, stageLabel, true, state);
        }
        continue;
      }
      const groupId = String(++state.altSeq);
      const tabs = [];
      const domains = new Set();
      for (const arm of node.arms || []) {
        const label = String(arm.label || "").trim() || "分支";
        arm.altKey = groupId + "|" + label;
        arm.altLabel = label;
        arm.groupId = groupId;
        const armDomains = new Set();
        const armEnvs = new Set();
        collectDomains(arm.children, armDomains);
        collectEnvs(arm.children, armEnvs);
        for (const d of armDomains) domains.add(d);
        const anchorDomain =
          findAnchorDomain(arm.children, state.exportNames) || [...armDomains][0] || "";
        tabs.push({
          id: arm.altKey,
          label,
          domains: [...armDomains],
          envs: [...armEnvs],
          anchorDomain,
        });
        stampAlts(arm.children, stageLabel, fromIface, state);
      }
      state.allTabGroups.push({
        id: groupId,
        tabs,
        domains: [...domains],
        stage: stageLabel || "",
        displayFrame: true,
        mode: "alt",
      });
    } else if (node.kind === "par") {
      for (const arm of node.arms || []) stampAlts(arm.children, stageLabel, fromIface, state);
    } else if (node.kind === "call" || node.kind === "sub") {
      stampAlts(node.children, stageLabel, true, state);
    } else if (node.kind === "env" || node.kind === "port-in" || node.kind === "await") {
      stampAlts(node.children, stageLabel, fromIface, state);
    } else {
      if (node.children) stampAlts(node.children, stageLabel, fromIface, state);
      if (node.arms) for (const arm of node.arms) stampAlts(arm.children, stageLabel, fromIface, state);
    }
  }
}

function buildTabGroups(blocks, exportNames) {
  const state = { altSeq: 0, allTabGroups: [], exportNames };
  for (const item of blocks) stampAlts(item.children, item.label, false, state);
  state.allTabGroups.push(...collectStageEventGroups(blocks));
  return state.allTabGroups;
}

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
  walkAsyncFrames,
  collectDomains,
  findAnchorDomain,
  collectEnvs,
  buildTabGroups,
  buildPortInIndex,
  entryDomainOf,
};
