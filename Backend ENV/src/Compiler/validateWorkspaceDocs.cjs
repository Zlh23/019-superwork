"use strict";

const rules = require("../FileRules/validateDocumentRules.cjs");
const { withCompilationFiles } = require("../shared/compilationFiles.cjs");
const { loadProjectSource } = require("../ProjectDocuments/loadProjectSource.cjs");
const { loadWorkspaceDocs } = require("../ProjectDocuments/loadWorkspaceDocs.cjs");
const { parseFlow } = require("./flow/internal/parse.cjs");
const { validatePlanIR } = require("./flow/internal/validatePlan.cjs");
const { validateControlSpine } = require("./flow/internal/validateControlSpine.cjs");
const { emitFromIr } = require("./flow/internal/emit.cjs");

function validateWorkspaceDocs(docsDir, compiled) {
  return withCompilationFiles(() => {
    const errors = [], warnings = [];
    let ir = compiled?.ir, workspace = compiled?.workspace;
    if (!compiled) {
      try { ir = parseFlow(loadProjectSource(docsDir)); }
      catch (error) { errors.push(`controlled-flow: ${error instanceof Error ? error.message : String(error)}`); }
    }
    workspace ||= loadWorkspaceDocs(docsDir, { ir });
    const documents = rules.validateDocumentRules(docsDir, { workspace });
    errors.push(...documents.errors);
    warnings.push(...documents.warnings);
    const environments = workspace.environments;
  // 所有文档先装配成同一份程序，再做严格语义检查。只校验单个文件会漏掉
  // 跨 Environment 的 Event、Call、返回值与 Bridge 关系。
  // 文档闭合后还要校验交给 UI 的 Stage 控制脊投影，避免“文档绿、图断”。
  try {
    if (!ir) throw new Error("流程源装配或解析失败");
    const plan = validatePlanIR(ir);
    errors.push(...plan.errors.map((message) => `controlled-flow: ${message}`));
    if (!(plan.errors || []).length && ir.hasFlow) {
      errors.push(
        ...validateControlSpine({ projectIr: emitFromIr }, ir),
      );
      const projected = emitFromIr(ir);
      warnings.push(...rules.validateStageInterfaceCoverage(environments, projected.blocks));
    }
  } catch (error) {
    errors.push(
      `controlled-flow: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

    return { ok: !errors.length, errors, warnings };
  });
}

module.exports = { ...rules, validateWorkspaceDocs };
