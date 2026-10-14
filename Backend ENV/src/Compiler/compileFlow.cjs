"use strict";

const { parseFlow } = require("./flow/internal/parse.cjs");
const { expandDeclaredEvents, cloneBlocks } = require("./flow/internal/shared.cjs");
const { judgeExternals, judgeSelfCalls, judgeAwaitVariableClash } = require("./flow/internal/judge.cjs");
const { validatePlanIR } = require("./flow/internal/validatePlan.cjs");
const { emitFromIr } = require("./flow/internal/emit.cjs");
const { validateStageProjections } = require("./flow/internal/validateStageProjections.cjs");
const { callTreeSummary, interfaceOps } = require("./flow/internal/callStructure.cjs");
const { projectNoteSegments } = require("./flow/internal/projectNoteSegments.cjs");
const { buildStageTopologyPages } = require("./flow/internal/stageTopology.cjs");

/** Compile controlled-flow text only. File access and document assembly belong to Workspace. */
function compileFlow(source) {
  const ir = parseFlow(source);
  ir.stageMapTopologies = buildStageTopologyPages(ir);
  const blocks = cloneBlocks(ir.blocks || []);
  for (const block of blocks) {
    expandDeclaredEvents(
      block.children || [],
      ir.declaredEventBind,
      ir.declaredInterfaceBodies,
    );
  }
  const plan = validatePlanIR(ir);
  const errors = [
    ...plan.errors,
    ...judgeExternals(blocks),
    ...judgeSelfCalls(blocks),
    ...judgeAwaitVariableClash(blocks, ir.declaredInterfaceBodies),
  ];
  // 严格编译：Parser 诊断（ir.warnings）已由 validatePlanIR 作为阻断错误纳入 errors，
  // 不再作为 warning 重复暴露。非阻断 warnings 只收纳 Compiler 明确判定为非阻断的诊断。
  // 各通道按完整消息文本去重；同一消息同时出现时 error 优先，从 warnings 移除。
  const errorSet = new Set(errors.filter(Boolean));
  const dedupedErrors = [...errorSet];
  const dedupedWarnings = [];
  for (const message of (ir.warnings || []).filter(Boolean)) {
    if (errorSet.has(message)) continue;
    if (!dedupedWarnings.includes(message)) dedupedWarnings.push(message);
  }
  return { ir, errors: dedupedErrors, warnings: dedupedWarnings };
}

/** Return the Compiler-owned logical projection and its control-spine diagnostics. */
function validateFlowProjection(ir) {
  const projection = emitFromIr(ir);
  const errors = validateStageProjections(emitFromIr, ir);
  return { errors, projection };
}

/** Return the Compiler-owned read model for one declared Interface. */
function projectInterfaceReadModel(ir, domain, iface, steps) {
  const name = String(iface || "").trim();
  const bare = name.replace(/\(.*$/, "").trim();
  const implementationSteps = ir?.callStructure
    ? interfaceOps(ir.callStructure, domain, bare)
    : [];
  const matched = new Set();
  const projectedSteps = (steps || []).map((step) => {
    const index = implementationSteps.findIndex((candidate, candidateIndex) =>
      !matched.has(candidateIndex) && candidate.kind === step.kind && candidate.text === step.text,
    );
    if (index < 0) return { ...step };
    matched.add(index);
    return { ...step, stepId: implementationSteps[index].stepId };
  });
  return {
    steps: projectedSteps,
    segmentation: projectNoteSegments(projectedSteps),
    callTree: bare && ir?.callStructure
      ? callTreeSummary(ir.callStructure, domain, bare)
      : null,
  };
}

module.exports = { compileFlow, validateFlowProjection, projectInterfaceReadModel };
