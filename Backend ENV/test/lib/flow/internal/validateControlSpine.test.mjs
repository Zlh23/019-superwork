import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { compileFlow } = require("../../../../src/Compiler/flow/internal/index.cjs");
const { emitFromIr } = require("../../../../src/Compiler/flow/internal/emit.cjs");
const loadProjectSource = require("../../../../src/ProjectDocuments/loadProjectSource.cjs").loadProjectSource;

const { validateStageProjections } = require("../../../../src/Compiler/flow/internal/validateStageProjections.cjs");
const { parseFlow } = require("../../../../src/Compiler/flow/internal/parse.cjs");

const docsDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../../_docs");

test("本仓 Plan 项目契约：Gateway → Workspace → Compiler 单向编排", () => {
  const source = loadProjectSource(docsDir);
  const ir = parseFlow(source);
  const { serializeSequenceModel } = require("../../../../src/Compiler/flow/internal/sequenceModel.cjs");
  const projected = compileFlow(source, new Set(["Plan"]), null, new Set());
  const text = serializeSequenceModel(projected.sequenceModel);
  assert.deepEqual(validateStageProjections(emitFromIr, ir), []);
  assert.match(text, /Agent->>Gateway:.*ValidationRequest/);
  assert.match(text, /Gateway->>Workspace/);
  assert.match(text, /Workspace->>Compiler/);
  assert.match(text, /Note over Compiler: interface compileFlow/);
});

test("通用 Stage 投影校验不依赖项目或 Stage 名称", () => {
  const errors = validateStageProjections((_ir, stages) => ({
    sequenceModel: { rows: [{ kind: "message", message: { from: "A", to: "B" } }] },
    stages: [...stages],
  }), { hasFlow: true, stages: ["ArbitraryStage"] });
  assert.deepEqual(errors, []);
});

test("Stage 没有逻辑行时报告空投影", () => {
  const errors = validateStageProjections(() => ({ sequenceModel: { rows: [] } }), {
    hasFlow: true,
    stages: ["ArbitraryStage"],
  });
  assert.deepEqual(errors, ["stage-projection/ArbitraryStage: 投影为空"]);
});

test("有声明 Stage 但缺少投影函数时报可定位 projection error", () => {
  const errors = validateStageProjections(null, { hasFlow: true, stages: ["ArbitraryStage"] });
  assert.equal(errors.length, 1);
  assert.match(errors[0], /stage-projection/);
  assert.match(errors[0], /ArbitraryStage/);
});

test("投影器抛错时报告投影失败", () => {
  const throwing = () => {
    throw new Error("boom");
  };
  const errors = validateStageProjections(throwing, { hasFlow: true, stages: ["ArbitraryStage"] });
  assert.deepEqual(errors, ["stage-projection/ArbitraryStage: 投影失败 boom"]);
});

test("无流程时合法跳过投影校验", () => {
  assert.deepEqual(validateStageProjections(null, { hasFlow: false, stages: ["ArbitraryStage"] }), []);
});

test("有流程但没有可校验 Stage 时合法跳过", () => {
  assert.deepEqual(validateStageProjections(null, { hasFlow: true, stages: [] }), []);
});

test("文档声明了返回值时，Workspace 校验结果回到 Gateway", () => {
  const source = loadProjectSource(docsDir);
  const result = compileFlow(source, new Set(["Plan"]), null, new Set());
  const { serializeSequenceModel } = require("../../../../src/Compiler/flow/internal/sequenceModel.cjs");
  const text = serializeSequenceModel(result.sequenceModel);
  assert.match(text, /Workspace-->>Gateway:.*ValidationOutcome/);
  assert.match(text, /Gateway-->>Agent:.*ValidationResult/);
});
