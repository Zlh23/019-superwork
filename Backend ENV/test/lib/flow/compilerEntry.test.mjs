// C-03：flow.cjs 兼容出口的直接测试（本设计唯一新增测试 owner）。
// 刻画现有行为：CommonJS 分支转交 flow/internal/index.cjs；无 CommonJS 时 UMD 分支把同一 API 赋到 root.Flow。
// 本测试只锁定当前行为，不授权收窄入口或发布新的对外契约。
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const ENTRY = path.resolve(here, "../../../src/Compiler/flow.cjs");
const INTERNAL_INDEX = path.resolve(here, "../../../src/Compiler/flow/internal/index.cjs");

test("C-03：CommonJS 分支下 flow.cjs 导出与内部索引 API 完全一致", () => {
  const entry = require(ENTRY);
  const internal = require(INTERNAL_INDEX);
  assert.deepEqual([...Object.keys(entry)].sort(), [...Object.keys(internal)].sort());
  for (const key of Object.keys(internal)) {
    assert.equal(entry[key], internal[key], `导出键 ${key} 应原样转交内部索引`);
  }
});

test("C-03：无 CommonJS 时 UMD 分支把同一 API 赋到 root.Flow", () => {
  const sandbox = {
    require: (id) => {
      assert.equal(id, "./flow/internal/index.cjs", "factory 应只按相对路径加载内部索引");
      return require(INTERNAL_INDEX);
    },
  };
  // 不注入 module：走 else 分支，root 即沙箱 globalThis。
  vm.runInNewContext(readFileSync(ENTRY, "utf8"), sandbox, { filename: ENTRY });
  const internal = require(INTERNAL_INDEX);
  assert.ok(sandbox.Flow, "UMD 分支应在 root 上赋值 Flow");
  assert.deepEqual([...Object.keys(sandbox.Flow)].sort(), [...Object.keys(internal)].sort());
  assert.equal(sandbox.Flow.parseFlow, internal.parseFlow);
  assert.equal(sandbox.Flow.compileFlow, internal.compileFlow);
});

test("C-03：当前导出面锁定（收窄或删除须先经主 Agent确认）", () => {
  const entry = require(ENTRY);
  for (const key of [
    "extractFlow",
    "parseFlow",
    "validatePlanIR",
    "resolvePlan",
    "resolveDirectCall",
    "resolveCrossCall",
    "buildCallStructure",
    "interfaceBodySteps",
    "interfaceOps",
    "projectNoteSegments",
    "callTreeSummary",
    "projectSequenceOps",
    "summarizeSequenceOps",
    "serializeSequenceModel",
    "emitGraph",
    "compileFlow",
    "applyCollapsedEnvProjection",
    "interfaceOfHeading",
    "ownerList",
    "judgeExternals",
    "judgeAwaitVariableClash",
    "judgeSelfCalls",
  ]) {
    assert.equal(typeof entry[key], "function", `导出 ${key} 应为函数`);
  }
});
