"use strict";

const { parseFlow } = require("./flow/internal/parse.cjs");
const { expandDeclaredEvents, cloneBlocks } = require("./flow/internal/shared.cjs");
const { judgeExternals, judgeSelfCalls, judgeAwaitVariableClash } = require("./flow/internal/judge.cjs");
const { validatePlanIR } = require("./flow/internal/validatePlan.cjs");
const { emitFromIr } = require("./flow/internal/emit.cjs");
const { validateStageProjections } = require("./flow/internal/validateStageProjections.cjs");
const { callTreeSummary } = require("./flow/internal/callStructure.cjs");
const { projectNoteSegments } = require("./flow/internal/projectNoteSegments.cjs");

/** Compile controlled-flow text only. File access and document assembly belong to Workspace. */
function compileFlow(source) {
  const ir = parseFlow(source);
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
  return { ir, errors, warnings: [...(ir.warnings || [])] };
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
  return {
    segmentation: projectNoteSegments(steps || []),
    callTree: bare && ir?.callStructure
      ? callTreeSummary(ir.callStructure, domain, bare)
      : null,
  };
}

module.exports = { compileFlow, validateFlowProjection, projectInterfaceReadModel };
