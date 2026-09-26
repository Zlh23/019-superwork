'use strict';

/**
 * Flow internal 装配入口。
 * parse = L2，emit = L3，collapse = 折叠投影，judge = 校验，shared = 纯工具。
 */
const shared = require("./shared.cjs");
const parse = require("./parse.cjs");
const emit = require("./emit.cjs");
const collapse = require("./collapse.cjs");
const judge = require("./judge.cjs");

function compileFlow(source, active, activeAlts, collapsedEnvs) {
  const ir = parse.parseFlow(source);
  if (!ir.hasFlow) {
    return {
      hasFlow: false,
      graph: "",
      warnings: ir.warnings || ["没有 controlled-flow 块"],
      stages: [],
      alts: [],
      tabGroups: [],
      callOwners: ir.callOwners || {},
    };
  }
  const emitted = emit.emitGraph(
    ir,
    active,
    activeAlts,
    collapsedEnvs instanceof Set ? collapsedEnvs : new Set(collapsedEnvs || []),
  );
  return Object.assign({}, ir, emitted, {
    warnings: [].concat(ir.warnings || [], emitted.warnings || []),
  });
}

module.exports = {
  // L2
  extractFlow: parse.extractFlow,
  parseFlow: parse.parseFlow,
  // L3
  emitGraph: emit.emitGraph,
  compileFlow, // 测试兼容：parse + emit
  applyCollapsedEnvProjection: collapse.applyCollapsedEnvProjection,
  // shared re-exports used by tests/tools
  methodOfHeading: shared.methodOfHeading,
  ownerList: shared.ownerList,
  // judge
  ...judge,
};
