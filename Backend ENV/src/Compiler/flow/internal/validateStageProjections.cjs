"use strict";

/** Ensure every declared Stage has a non-empty logical projection. */
function validateStageProjections(projectIr, ir) {
  if (typeof projectIr !== "function" || !ir?.hasFlow) return [];

  const errors = [];
  for (const stage of (ir.stages || []).filter(Boolean)) {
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
