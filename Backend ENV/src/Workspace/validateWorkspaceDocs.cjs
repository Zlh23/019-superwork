"use strict";

const { validateDocumentRules, validateStageInterfaceCoverage } = require("../FileRules/public.cjs");
const { withCompilationFiles } = require("../shared/compilationFiles.cjs");
const { readProject } = require("../ProjectDocuments/readProject.cjs");
const { prepareWorkspaceModel } = require("./prepareWorkspaceModel.cjs");
const { compileFlow, validateFlowProjection } = require("../Compiler/compileFlow.cjs");

function validateWorkspaceDocs(docsDir, compiled) {
  return withCompilationFiles(() => {
    const errors = [], warnings = [];
    let ir = compiled?.ir, workspace = compiled?.workspace;
    let flowResult = compiled?.compiledFlow;
    if (!compiled) {
      try {
        const project = readProject(docsDir);
        workspace = project;
        flowResult = compileFlow(project.source);
        ir = flowResult.ir;
      }
      catch (error) { errors.push(`controlled-flow: ${error instanceof Error ? error.message : String(error)}`); }
    }
    workspace ||= readProject(docsDir);
    const ownership = compiled?.ownership || prepareWorkspaceModel(docsDir, workspace, ir);
    const documents = validateDocumentRules(docsDir, { workspace, ownership });
    errors.push(...documents.errors);
    warnings.push(...documents.warnings);
    const environments = workspace.environments;
  // 所有文档先装配成同一份程序，再做严格语义检查。只校验单个文件会漏掉
  // 跨 Environment 的 Event、Call、返回值与 Bridge 关系。
  // 文档闭合后还要校验交给 UI 的 Stage 控制脊投影，避免“文档绿、图断”。
  try {
    if (!ir) throw new Error("流程源装配或解析失败");
    errors.push(...(flowResult?.errors || []).map((message) => `controlled-flow: ${message}`));
    if (!(flowResult?.errors || []).length && ir.hasFlow) {
      const { errors: spineErrors, projection } = validateFlowProjection(ir);
      errors.push(...spineErrors);
      const coverage = validateStageInterfaceCoverage({ environments, blocks: projection.blocks });
      warnings.push(...coverage.warnings);
    }
  } catch (error) {
    errors.push(
      `controlled-flow: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

    return { ok: !errors.length, errors, warnings };
  });
}

module.exports = { validateWorkspaceDocs };
