"use strict";

/**
 * FileRules 对外 public Interface facade。
 *
 * 跨 Domain 只允许调用本文件明确声明的三个 public operations；
 * 语言层导出与宽泛 re-export 不等于公开，内部 helpers 不在此 re-export。
 * 实现仍委托 validateDocumentRules.cjs，本 facade 不改变任何行为。
 */

const {
  prepareSourceOwnership,
  validateDocumentRules,
  validateStageInterfaceCoverage,
} = require("./validateDocumentRules.cjs");

function prepareSourceOwnershipInput(input) {
  const { projectDir, environments, options } = input;
  return prepareSourceOwnership(projectDir, environments, options);
}

function validateStageInterfaceCoverageInput(input) {
  const { environments, blocks } = input;
  return { warnings: validateStageInterfaceCoverage(environments, blocks) };
}

module.exports = {
  prepareSourceOwnership: prepareSourceOwnershipInput,
  validateDocumentRules,
  validateStageInterfaceCoverage: validateStageInterfaceCoverageInput,
};
