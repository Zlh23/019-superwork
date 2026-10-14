// W-01：diagnosticOutcome.ts 纯函数直接测试（见 _docs/_Backend-ENV/Workspace/diagnostic-outcome.md）。
// 通过 tsx/esm/api 在测试内注册加载器，使本文件在纯 node --test 与 run-tests.mjs 下都可运行。
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "tsx/esm/api";

register();

const { normalizeValidationOutcome } = await import("../../../src/Workspace/diagnosticOutcome.ts");

test("W-01：稳定保留首次出现顺序，errors 完全相同文本去重", () => {
  const outcome = normalizeValidationOutcome(
    400,
    ["docs: b 错误", "docs: a 错误", "docs: b 错误", "docs: c 错误", "docs: a 错误"],
    [],
  );
  assert.deepEqual(outcome.errors, ["docs: b 错误", "docs: a 错误", "docs: c 错误"]);
  assert.deepEqual(outcome.warnings, []);
  assert.equal(outcome.ok, false);
});

test("W-01：warnings 完全相同文本稳定去重并保留顺序", () => {
  const outcome = normalizeValidationOutcome(
    200,
    [],
    ["w-2", "w-1", "w-2", "w-3", "w-1"],
  );
  assert.deepEqual(outcome.errors, []);
  assert.deepEqual(outcome.warnings, ["w-2", "w-1", "w-3"]);
  assert.equal(outcome.ok, true);
});

test("W-01：同一文本同时出现在 errors 与 warnings 时只保留 error", () => {
  const outcome = normalizeValidationOutcome(
    400,
    ["重复诊断", "另一错误"],
    ["重复诊断", "保留警告", "重复诊断"],
  );
  assert.deepEqual(outcome.errors, ["重复诊断", "另一错误"]);
  assert.deepEqual(outcome.warnings, ["保留警告"]);
  assert.equal(outcome.ok, false);
});

test("W-01：status 200 且无错误时 ok 为 true", () => {
  const outcome = normalizeValidationOutcome(200, [], ["仅警告"]);
  assert.equal(outcome.ok, true);
  assert.deepEqual(outcome.errors, []);
  assert.deepEqual(outcome.warnings, ["仅警告"]);
});

test("W-01：status 200 但有错误时 ok 为 false", () => {
  const outcome = normalizeValidationOutcome(200, ["阻断错误"], ["警告"]);
  assert.equal(outcome.ok, false);
  assert.deepEqual(outcome.errors, ["阻断错误"]);
  assert.deepEqual(outcome.warnings, ["警告"]);
});

test("W-01：status 非 200 且无错误时 ok 仍为 false", () => {
  const outcome = normalizeValidationOutcome(400, [], ["警告"]);
  assert.equal(outcome.ok, false);
  assert.deepEqual(outcome.errors, []);
  assert.deepEqual(outcome.warnings, ["警告"]);
});

test("W-01：结果形状严格为 {ok, errors, warnings}，不修改输入数组", () => {
  const errors = ["e-1", "e-1"];
  const warnings = ["w-1", "e-1", "w-1"];
  const outcome = normalizeValidationOutcome(400, errors, warnings);
  assert.deepEqual(Object.keys(outcome).sort(), ["errors", "ok", "warnings"]);
  assert.deepEqual(errors, ["e-1", "e-1"], "输入 errors 不应被修改");
  assert.deepEqual(warnings, ["w-1", "e-1", "w-1"], "输入 warnings 不应被修改");
  assert.notEqual(outcome.errors, errors, "输出应为新数组");
  assert.notEqual(outcome.warnings, warnings, "输出应为新数组");
  assert.deepEqual(outcome.errors, ["e-1"]);
  assert.deepEqual(outcome.warnings, ["w-1"]);
});
