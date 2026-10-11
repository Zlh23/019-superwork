"use strict";

/**
 * 交给 UI 之前的控制脊校验：文档能 parse 不等于 Stage 投影仍可读。
 * 不强制“必须有某条回程”——回程是否存在由 Domain 设计决定，由 Skill 指导 Agent 写进文档；
 * 检测器只核对投影是否忠实反映已声明的关键结构，并抓住明显断裂（如适配层完全没落到 value Domain）。
 */

const { serializeSequenceModel } = require("./sequenceModel.cjs");

function lineIndex(text, re) {
  const lines = String(text || "").split("\n");
  for (let i = 0; i < lines.length; i++) {
    if (re.test(lines[i])) return i;
  }
  return -1;
}

/**
 * @param {{ compileFlow: Function, stages?: string[], serialize?: Function }} opts
 * @param {object} ir
 * @returns {string[]} errors
 */
function validateControlSpine(opts, ir) {
  const errors = [];
  const compileFlow = opts && opts.compileFlow;
  const projectIr = opts && opts.projectIr;
  if ((!projectIr && typeof compileFlow !== "function") || !ir || !ir.hasFlow) return errors;

  const stages = (ir.stages || []).filter(Boolean);
  for (const stage of stages) {
    let result;
    try {
      result = projectIr
        ? projectIr(ir, new Set([stage]), null, new Set())
        : compileFlow(ir._source || opts.source || "", new Set([stage]), null, new Set());
    } catch (error) {
      errors.push(
        `control-spine/${stage}: 投影失败 ${error instanceof Error ? error.message : String(error)}`,
      );
      continue;
    }
    const text =
      typeof opts.serialize === "function"
        ? opts.serialize(result.sequenceModel)
        : serializeSequenceModel(result.sequenceModel);
    if (!text || !String(text).trim()) {
      errors.push(`control-spine/${stage}: 投影为空`);
      continue;
    }

    if (stage === "Plan") {
      const hasRequest = /ValidationRequest/.test(text);
      const mentionsMcp = /Gateway/.test(text);
      if (!hasRequest) continue;

      const hopAt = lineIndex(text, /Gateway->>Compiler:/);
      const noteAt = lineIndex(text, /interface validatePlan/);
      const swCompiler = lineIndex(text, /Switch over Compiler:/);
      const swMcp = lineIndex(text, /Switch over Gateway:/);
      const outerRetAt = lineIndex(text, /Gateway-->>Agent:.*ValidationResult|Compiler-->>Agent:.*ValidationResult/);

      // 文档声明了 Gateway.serveValidate 调用 Compiler.validatePlan 时，投影必须落到 validatePlan。
      // 是否还有 Compiler-->>Gateway 回程，以文档是否写了 `→ {{ValidationResult}}` 为准，这里不强制。
      if (mentionsMcp && /serveValidate/.test(text) && noteAt < 0) {
        errors.push(
          "control-spine/Plan: 文档含 Gateway.serveValidate，但投影缺少 Compiler.validatePlan",
        );
      }
      if (mentionsMcp && /serveValidate/.test(text) && hopAt < 0 && noteAt < 0) {
        errors.push("control-spine/Plan: Gateway 适配层未投影到 Compiler，控制脊被打断");
      }
      if (swMcp >= 0 && swCompiler < 0 && noteAt >= 0) {
        errors.push(
          "control-spine/Plan: 已投影 validatePlan，但离开菱形仍落在 Gateway 而非 value Domain",
        );
      }
      if (outerRetAt < 0) {
        errors.push("control-spine/Plan: 缺少对 Agent 的 ValidationResult 回程");
      }
    }
  }
  return errors;
}

module.exports = {
  validateControlSpine,
};
