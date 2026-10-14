"use strict";

/**
 * Ensure every declared Stage has a non-empty logical projection.
 *
 * 无流程或没有可校验 Stage 时合法跳过；有流程且至少一个 Stage 时 projectIr 必须是函数，
 * 缺少投影器返回可定位的 projection error。Projector 抛错与投影为空分别报告失败/错误。
 */
function validateStageProjections(projectIr, ir) {
  if (!ir?.hasFlow) return [];

  const stages = (ir.stages || []).filter(Boolean);
  if (!stages.length) return [];

  if (typeof projectIr !== "function") {
    return [`stage-projection: 缺少投影函数，无法校验已声明 Stage（${stages.join("、")}）`];
  }

  const errors = [];
  for (const stage of stages) {
    let projection;
    try {
      projection = projectIr(ir, new Set([stage]), null, new Set());
    } catch (error) {
      errors.push(
        `stage-projection/${stage}: 投影失败 ${error instanceof Error ? error.message : String(error)}`,
      );
      continue;
    }
    if (!(projection?.sequenceModel?.rows || []).length) {
      errors.push(`stage-projection/${stage}: 投影为空`);
    }
  }
  return errors;
}

module.exports = { validateStageProjections };
