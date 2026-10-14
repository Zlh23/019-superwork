import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const {
  judgeExternals,
  judgeSelfCalls,
  judgeAwaitVariableClash,
} = require("../../../../src/Compiler/flow/internal/judge.cjs");

const call = (module, iface, extra = {}) => ({ kind: "call", module, interface: iface, args: "", ...extra });

// ---- judgeExternals ----

test("judgeExternals：单一顶层外部调用合法", () => {
  const blocks = [{ label: "Main", children: [call("A", "run")] }];
  assert.deepEqual(judgeExternals(blocks), []);
});

test("judgeExternals：第二个顶层外部调用被拒绝", () => {
  const blocks = [{ label: "Main", children: [call("A", "run"), call("B", "run")] }];
  const errors = judgeExternals(blocks);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /B\.run\(\).*不能接在.*A\.run\(\).*后面再作为外部调用/);
});

test("judgeExternals：显式 stage in 根各自独立，不判为顺序外部调用", () => {
  const blocks = [
    { label: "Main", children: [call("A", "run", { _stageRole: "in" }), call("B", "run")] },
  ];
  assert.deepEqual(judgeExternals(blocks), []);
});

// ---- judgeSelfCalls ----

test("judgeSelfCalls：跨 Domain 调用合法", () => {
  const blocks = [
    { label: "Main", children: [call("A", "run", { children: [call("B", "inner")] })] },
  ];
  assert.deepEqual(judgeSelfCalls(blocks), []);
});

test("judgeSelfCalls：同 Domain 自调用被拒绝", () => {
  const blocks = [
    { label: "Main", children: [call("A", "run", { children: [call("A", "inner")] })] },
  ];
  const errors = judgeSelfCalls(blocks);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /A 调用自己的 inner\(\)/);
});

test("judgeSelfCalls：目标已作为 Stage 入口暴露时允许同 Domain 转 Stage", () => {
  const blocks = [
    {
      label: "Main",
      inputs: [{ domain: "A", interface: "inner" }],
      children: [call("A", "run", { children: [call("A", "inner")] })],
    },
  ];
  assert.deepEqual(judgeSelfCalls(blocks), []);
});

// ---- judgeAwaitVariableClash ----

test("judgeAwaitVariableClash：ask Human 出站 Type 无同名 cross.await 回程时合法", () => {
  const blocks = [
    {
      label: "Main",
      children: [{ kind: "ask-human", args: "{{Question}}", children: [] }],
    },
  ];
  assert.deepEqual(judgeAwaitVariableClash(blocks, {}), []);
});

test("judgeAwaitVariableClash：ask Human 出站 Type 与 cross.await 回程同名时拒绝", () => {
  const blocks = [
    {
      label: "Main",
      children: [
        { kind: "ask-human", args: "{{Bar}}", children: [] },
        { kind: "cross", children: [{ kind: "await", args: "{{Bar}}", children: [] }] },
      ],
    },
  ];
  const errors = judgeAwaitVariableClash(blocks, {});
  assert.equal(errors.length, 1);
  assert.match(errors[0], /ask Human 发出 \{\{Bar\}\}.*cross\.await\(\{\{Bar\}\}\).*串台/);
});
