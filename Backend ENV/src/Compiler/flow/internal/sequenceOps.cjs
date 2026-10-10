'use strict';

/**
 * sequenceOps：CallStructure.ops → 线性序列语义 IR。
 * emit / 测试 / 文档只消费本层；嵌套只来自 callSite 展开。
 * Mermaid 仍是布局几何后端，不拥有嵌套语义。
 */

const { interfaceBoxName } = require("./callStructure.cjs");

/**
 * @typedef {object} SequenceOp
 * @property {string} kind
 *   interface | step | callHop | enterSite | leaveSite | callReturn | callReturnNote | drive
 * @property {string} [opId] CallStructure 节点 id（回链）
 * @property {string} [callSiteId] 当前所在 callSite
 * @property {string} [domain]
 * @property {string} [interface]
 * @property {string} [from]
 * @property {string} [to]
 * @property {string} [label]
 * @property {string} [text]
 * @property {string} [childCallSiteId]
 * @property {object} [ast] drive 用：已剥 await 子流程的 AST
 */

/**
 * 从 CallStructure 根 callSite 投影线性 sequenceOps。
 * @param {object} cs CallStructure
 * @param {string} siteId
 * @param {{ skipInterfaceNote?: boolean }} [opts]
 * @returns {SequenceOp[]}
 */
function projectSequenceOps(cs, siteId, opts) {
  const out = [];
  if (!cs || !siteId) return out;
  walkSite(cs, siteId, out, {
    skipInterfaceNote: !!(opts && opts.skipInterfaceNote),
  });
  return out;
}

function walkSite(cs, siteId, out, opts) {
  const site = cs.nodes[siteId];
  if (!site || !["callSite", "stageScope"].includes(site.kind)) return;

  if (!opts.skipInterfaceNote) {
    out.push({
      kind: "interface",
      callSiteId: siteId,
      domain: site.domain,
      interface: site.interface,
    });
  }

  for (const opId of site.ops || []) {
    const op = cs.nodes[opId];
    if (!op) continue;

    if (op.kind === "step") {
      out.push({
        kind: "step",
        opId: op.id,
        callSiteId: siteId,
        domain: site.domain,
        text: String(op.text || "").trim(),
      });
      continue;
    }

    if (op.kind === "call" && op.childCallSiteId) {
      const child = cs.nodes[op.childCallSiteId];
      if (!child) continue;
      const crossDomain = site.domain !== child.domain;
      if (crossDomain) {
        out.push({
          kind: "callHop",
          opId: op.id,
          callSiteId: siteId,
          from: site.domain,
          to: child.domain,
          childCallSiteId: op.childCallSiteId,
        });
      }
      out.push({
        kind: "enterSite",
        opId: op.id,
        callSiteId: siteId,
        childCallSiteId: op.childCallSiteId,
        domain: child.domain,
        crossDomain,
      });
      walkSite(cs, op.childCallSiteId, out, { skipInterfaceNote: false });
      out.push({
        kind: "leaveSite",
        opId: op.id,
        callSiteId: siteId,
        childCallSiteId: op.childCallSiteId,
        domain: child.domain,
      });
      if (op.ast && op.ast.returns) {
        if (crossDomain) {
          out.push({
            kind: "callReturn",
            opId: op.id,
            callSiteId: siteId,
            from: child.domain,
            to: site.domain,
            label: op.ast.returns,
          });
        } else {
          out.push({
            kind: "callReturnNote",
            opId: op.id,
            callSiteId: siteId,
            domain: site.domain,
            label: op.ast.returns,
          });
        }
      }
      continue;
    }

    if (op.ast) {
      out.push({
        kind: "drive",
        opId: op.id,
        callSiteId: siteId,
        domain: site.domain,
        driveKind: op.kind,
        ast: stripAwaitBodyForDrive(op),
        childCallSiteId: op.childCallSiteId || null,
      });
    }
  }
}

/**
 * cross/ask：await 子流程已 flatten 进 callSite.ops；
 * drive 只保留 await 下的 event（回程 · event 标注）。
 */
function stripAwaitBodyForDrive(op) {
  const ast = op.ast;
  if (!ast) return null;
  if (op.kind !== "cross" && op.kind !== "ask") return ast;
  return Object.assign({}, ast, {
    children: (ast.children || []).map((c) => {
      if (!c || c.kind !== "await") return c;
      return Object.assign({}, c, {
        children: (c.children || []).filter((x) => x && x.kind === "event").map((event) => Object.assign({}, event, { children: [] })),
      });
    }),
  });
}

/** 调试/测试：只保留 kind 与关键 id */
function summarizeSequenceOps(ops) {
  return (ops || []).map((o) => {
    const row = { kind: o.kind };
    if (o.opId) row.opId = o.opId;
    if (o.callSiteId) row.callSiteId = o.callSiteId;
    if (o.childCallSiteId) row.childCallSiteId = o.childCallSiteId;
    if (o.from) row.from = o.from;
    if (o.to) row.to = o.to;
    if (o.interface) row.interface = o.interface;
    if (o.driveKind) row.driveKind = o.driveKind;
    if (o.text) row.text = o.text.slice(0, 40);
    return row;
  });
}

module.exports = {
  projectSequenceOps,
  stripAwaitBodyForDrive,
  summarizeSequenceOps,
  interfaceBoxName,
};
