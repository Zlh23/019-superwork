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
const resolve = require("./resolve.cjs");
const callStructure = require("./callStructure.cjs");
const sequenceOps = require("./sequenceOps.cjs");
const validatePlan = require("./validatePlan.cjs");
const sequenceModel = require("./sequenceModel.cjs");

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
  validatePlanIR: validatePlan.validatePlanIR,
  // resolve + CallStructure（语义核）
  resolvePlan: resolve.resolvePlan,
  resolveDirectCall: resolve.resolveDirectCall,
  resolveCrossCall: resolve.resolveCrossCall,
  buildCallStructure: callStructure.buildCallStructure,
  interfaceBodySteps: callStructure.interfaceBodySteps,
  interfaceOps: callStructure.interfaceOps,
  projectNoteSegments: callStructure.projectNoteSegments,
  callTreeSummary: callStructure.callTreeSummary,
  projectSequenceOps: sequenceOps.projectSequenceOps,
  summarizeSequenceOps: sequenceOps.summarizeSequenceOps,
  serializeSequenceModel: sequenceModel.serializeSequenceModel,
  // L3
  emitGraph: emit.emitGraph,
  compileFlow, // 测试兼容：parse + emit
  applyCollapsedEnvProjection: collapse.applyCollapsedEnvProjection,
  // shared re-exports used by tests/tools
  interfaceOfHeading: shared.interfaceOfHeading,
  ownerList: shared.ownerList,
  // judge
  ...judge,
};
