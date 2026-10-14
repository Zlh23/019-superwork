import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { parseFlow } = require("../../../src/Compiler/flow/internal/parse.cjs");
const { validatePlanIR } = require("../../../src/Compiler/flow/internal/validatePlan.cjs");
const { projectNoteSegments, interfaceOps } = require("../../../src/Compiler/flow/internal/callStructure.cjs");
const { compileFlow } = require("../../../src/Compiler/compileFlow.cjs");

function validate(body) {
  return validatePlanIR(parseFlow(`\`\`\`controlled-flow\n${body}\n\`\`\``));
}

test("严格规范：合法 Interface、Call 与返回值通过", () => {
  const result = validate(`
declare environment Runtime
  domain A
    event Start → start()
    start()
      B.read() → {{Value}}
      $ 根据 Value 决定下一步
  domain B
    read() → {{Value}}
      $ 读取并返回 Value
`);
  assert.equal(result.ok, true, result.errors.join("\n"));
});

test("严格规范：非空返回值不能被调用方丢弃", () => {
  const result = validate(`
declare environment Runtime
  domain A
    event Start → start()
    start()
      B.read()
  domain B
    read() → {{Value}}
      $ 读取并返回 Value
`);
  assert.equal(result.ok, false);
  assert.match(result.errors.join("\n"), /必须接收返回值 \{\{Value\}\}/);
});

test("严格规范：Event 只能绑定已声明 Interface", () => {
  const result = validate(`
declare environment Runtime
  domain A
    event Start → missing()
    run()
      $ 执行
`);
  assert.equal(result.ok, false);
  assert.match(result.errors.join("\n"), /Event 绑定了不存在的 Interface missing/);
});

test("严格规范：Interface 不允许只有签名", () => {
  const result = validate(`
declare environment Runtime
  domain A
    run()
`);
  assert.equal(result.ok, false);
  assert.match(result.errors.join("\n"), /Interface 必须有非空执行体/);
});

test("严格规范：返回值 Type 必须与声明一致", () => {
  const result = validate(`
declare environment Runtime
  domain A
    event Start → start()
    start()
      B.read() → {{Wrong}}
  domain B
    read() → {{Value}}
      $ 读取并返回 Value
`);
  assert.equal(result.ok, false);
  assert.match(result.errors.join("\n"), /返回 \{\{Value\}\}，不能接收 \{\{Wrong\}\}/);
});

test("严格规范：alt 空分支被拒绝", () => {
  const result = validate(`
declare environment Runtime
  domain A
    event Start → start()
    start()
      alt x
      else y
        $ ok
`);
  assert.equal(result.ok, false);
  assert.match(result.errors.join("\n"), /alt 第 1 个分支不能为空/);
});

test("严格规范：孤立 Interface 被拒绝", () => {
  const result = validate(`
declare environment Runtime
  domain A
    event Start → start()
    start()
      $ 执行
    unused()
      $ 永不到达
`);
  assert.equal(result.ok, false);
  assert.match(result.errors.join("\n"), /孤立 Interface/);
});

test("严格规范：Stage 只能有一个阶段入口", () => {
  const result = validate(`
declare environment Runtime
  domain A
    first()
      $ first
    second()
      $ second
stage Main
  in A.first()
  in A.second()
`);
  assert.equal(result.ok, false);
  assert.match(result.errors.join("\n"), /必须且只能声明一个 in/);
});

test("严格规范：分段由 projectNoteSegments 唯一推导", () => {
  const steps = [
    { kind: "pseudo", text: "1", stepId: "s1" },
    { kind: "pseudo", text: "2", stepId: "s2" },
    { kind: "call", text: "B()", stepId: "c1" },
    { kind: "pseudo", text: "4", stepId: "s4" },
    { kind: "pseudo", text: "5", stepId: "s5" },
    { kind: "call", text: "C()", stepId: "c2" },
    { kind: "pseudo", text: "7", stepId: "s7" },
    { kind: "pseudo", text: "8", stepId: "s8" },
  ];
  const segments = projectNoteSegments(steps);
  assert.equal(segments.ok, true, segments.errors.join("\n"));
  assert.deepEqual(
    segments.groups.map((g) => g.stepIndexes),
    [
      [0, 1],
      [3, 4],
      [6, 7],
    ],
  );
  assert.deepEqual(segments.separators.map((item) => item.stepIndex), [2, 5]);
});

test("严格规范：switch/case/return 都是图结构分隔符", () => {
  const segments = projectNoteSegments([
    { kind: "pseudo", text: "准备" },
    { kind: "call", text: "switch result" },
    { kind: "call", text: "case ok" },
    { kind: "pseudo", text: "组装结果" },
    { kind: "pseudo", text: "return Result" },
  ]);
  assert.equal(segments.ok, true, segments.errors.join("\n"));
  assert.deepEqual(segments.groups.map((g) => g.stepIndexes), [[0], [3]]);
  assert.deepEqual(segments.separators.map((item) => item.stepIndex), [1, 2, 4]);
});

test("严格规范：$ 若 无 switch/case 被拒绝", () => {
  const result = validate(`
declare environment Runtime
  domain A
    event Start → start()
    start()
      $ 若失败：重试
      $ 继续
`);
  assert.equal(result.ok, false);
  assert.match(result.errors.join("\n"), /须使用 switch\/case/);
});

test("严格规范：有 switch 时允许叙述性步骤", () => {
  const result = validate(`
declare environment Runtime
  domain A
    event Start → start()
    start()
      switch 结果
        case 失败
          $ 重试
        case 成功
          $ 继续
`);
  assert.equal(result.ok, true, result.errors.join("\n"));
});

test("严格规范：同 Domain 两个 Interface 在所有调用点永远连续时拒绝", () => {
  const result = validate(`
declare environment Runtime
  domain A
    event Start → start()
    start()
      A.first()
      A.second()
    first()
      $ first work
    second()
      $ second work
`);
  assert.equal(result.ok, false);
  assert.match(result.errors.join("\n"), /first\(\).*second\(\).*永远连续.*合并/);
});

test("严格规范：同 Domain Interface 存在独立 Event 入口时不误报连续调用", () => {
  const result = validate(`
declare environment Runtime
  domain A
    event Start → start()
    event SecondOnly → second()
    start()
      A.first()
      A.second()
    first()
      $ first work
    second()
      $ second work
`);
  assert.equal(result.ok, true, result.errors.join("\n"));
});

test("严格规范：Interface 内部固定且独占调用同 Domain Interface 时拒绝", () => {
  const result = validate(`
declare environment Runtime
  domain A
    event Start → first()
    first()
      A.second()
    second()
      $ second work
`);
  assert.equal(result.ok, false);
  assert.match(result.errors.join("\n"), /first\(\).*固定调用且独占 second\(\).*合并/);
});

test("严格规范：三个独立调用者共享同一 Interface 时不误判为独占", () => {
  const result = validate(`
declare environment Runtime
  domain A
    event FirstEvent → first()
    event ThirdEvent → third()
    event FourthEvent → fourth()
    first()
      A.second()
    third()
      A.second()
    fourth()
      A.second()
    second()
      $ shared work
stage Main
  in A.first()
`);
  assert.equal(result.ok, true, result.errors.join("\n"));
  assert.equal(result.errors.some((error) => /独占 second/.test(error)), false);
});

test("严格规范：自指项目文档通过严格检测", () => {
  const path = require("node:path");
  const { fileURLToPath } = require("node:url");
  const { loadProjectSource } = require("../../../src/ProjectDocuments/loadProjectSource.cjs");

  const docsDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../_docs");
  const ir = parseFlow(loadProjectSource(docsDir));
  const result = validatePlanIR(ir);
  assert.equal(result.ok, true, result.errors.join("\n"));
  const ops = interfaceOps(ir.callStructure, "Workspace", "loadProject");
  const segments = projectNoteSegments(ops);
  assert.equal(segments.ok, true, segments.errors.join("\n"));
  assert.ok(ops.length >= 1);
});

// ---- C-06 Bridge cross 解析策略直接测试 ----

test("C-06：显式 => ENV 唯一匹配接收订阅解析通过", () => {
  const result = validate(`
declare bridge App
  out plain({{Payload}})
declare environment EnvA
  import bridge App
  domain A
    send()
      App.out Payload => EnvB
declare environment EnvB
  import bridge App
  domain B
    event App.In.Payload -> recv()
    recv()
      $ h
project: reset
bridge App EnvA to EnvB
stage Main
  in A.send()
`);
  assert.equal(result.ok, true, result.errors.join("\n"));
});

test("C-06：显式 => ENV 缺少接收订阅报错", () => {
  const result = validate(`
declare bridge App
  out plain({{Payload}})
declare environment EnvA
  import bridge App
  domain A
    send()
      App.out Payload => EnvB
declare environment EnvB
  import bridge App
  domain B
    run()
      $ h
project: reset
bridge App EnvA to EnvB
stage Main
  in A.send()
`);
  assert.equal(result.ok, false);
  assert.match(result.errors.join("\n"), /显式目标缺少接收订阅/);
});

test("C-06：显式 => ENV 目标 Environment 不存在报错", () => {
  const result = validate(`
declare bridge App
  out plain({{Payload}})
declare environment EnvA
  import bridge App
  domain A
    send()
      App.out Payload => EnvX
declare environment EnvB
  import bridge App
  domain B
    event App.In.Payload -> recv()
    recv()
      $ h
project: reset
bridge App EnvA to EnvB
stage Main
  in A.send()
`);
  assert.equal(result.ok, false);
  assert.match(result.errors.join("\n"), /显式目标 Environment 不存在/);
});

test("C-06：显式 => ENV 订阅存在但 Interface 无效报错", () => {
  const result = validate(`
declare bridge App
  out plain({{Payload}})
declare environment EnvA
  import bridge App
  domain A
    send()
      App.out Payload => EnvB
declare environment EnvB
  import bridge App
  domain B
    event App.In.Payload -> ghost()
    run()
      $ h
project: reset
bridge App EnvA to EnvB
stage Main
  in A.send()
`);
  assert.equal(result.ok, false);
  assert.match(result.errors.join("\n"), /显式目标 Interface 无效/);
});

test("C-06：隐式目标恰有一个匹配订阅解析通过", () => {
  const result = validate(`
declare bridge App
  out plain({{Payload}})
declare environment EnvA
  import bridge App
  domain A
    send()
      App.out Payload
declare environment EnvB
  import bridge App
  domain B
    event App.In.Payload -> recv()
    recv()
      $ h
project: reset
bridge App EnvA to EnvB
stage Main
  in A.send()
`);
  assert.equal(result.ok, true, result.errors.join("\n"));
});

test("C-06：隐式目标无订阅为合法 outbound-only，不报错", () => {
  const result = validate(`
declare bridge App
  out plain({{Payload}})
declare environment EnvA
  import bridge App
  domain A
    send()
      App.out Payload
declare environment EnvB
  import bridge App
  domain B
    run()
      $ h
project: reset
bridge App EnvA to EnvB
stage Main
  in A.send()
`);
  assert.equal(result.errors.filter((e) => /cross/.test(e)).length, 0, result.errors.join("\n"));
});

test("C-06：隐式目标多接收订阅歧义报错", () => {
  const result = validate(`
declare bridge App
  out plain({{Payload}})
declare environment EnvA
  import bridge App
  domain A
    send()
      App.out Payload
declare environment EnvB
  import bridge App
  domain B
    event App.In.Payload -> recv()
    recv()
      $ h
declare environment EnvC
  import bridge App
  domain C
    event App.In.Payload -> recv2()
    recv2()
      $ h
project: reset
bridge App EnvA to EnvB
bridge App EnvA to EnvC
stage Main
  in A.send()
`);
  assert.equal(result.ok, false);
  assert.match(result.errors.join("\n"), /接收端歧义/);
});

test("C-06：源 Bridge/port 未声明报错", () => {
  const result = validate(`
declare bridge App
  out plain({{Payload}})
declare environment EnvA
  domain A
    send()
      App.out Payload
declare environment EnvB
  import bridge App
  domain B
    event App.In.Payload -> recv()
    recv()
      $ h
project: reset
bridge App EnvA to EnvB
stage Main
  in A.send()
`);
  assert.equal(result.ok, false);
  assert.match(result.errors.join("\n"), /源 Bridge\/port 未声明/);
});


// ---- C-05 诊断通道契约：Parser 诊断只作阻断 errors，按完整文本去重，error 优先 ----

test("C-05：编译结果把 Parser 诊断只作为阻断 errors，不在 warnings 重复", () => {
  const source = "\`\`\`controlled-flow\ndeclare environment Runtime\n  domain A\n    event Start → start()\n    start()\n      handle Missing.Unknown\n        \$ handle event\nstage Main\n  in A.start()\n\`\`\`";
  const warning = "event 找不到 Domain：Missing";
  const compiled = compileFlow(source);
  assert.equal(compiled.errors.filter((item) => item === warning).length, 1);
  assert.equal(compiled.warnings.filter((item) => item === warning).length, 0);
});

test("C-05：同一诊断文本在 errors 内去重", () => {
  const source = "\`\`\`controlled-flow\ndeclare environment Runtime\n  domain A\n    event Start → start()\n    start()\n      handle Missing.Unknown\n        \$ handle event\n      handle Missing.Other\n        \$ handle event 2\nstage Main\n  in A.start()\n\`\`\`";
  const compiled = compileFlow(source);
  const warning = "event 找不到 Domain：Missing";
  assert.equal(compiled.errors.filter((item) => item === warning).length, 1);
  assert.equal(new Set(compiled.errors).size, compiled.errors.length);
});

test("C-05：同文同时出现时 error 优先并从 warnings 移除", () => {
  // 构造同一完整消息既来自 errors 又来自 warnings 通道：直接对 facade 结果做去重契约校验。
  const source = "\`\`\`controlled-flow\ndeclare environment Runtime\n  domain A\n    event Start → start()\n    start()\n      handle Missing.Unknown\n        \$ handle event\nstage Main\n  in A.start()\n\`\`\`";
  const compiled = compileFlow(source);
  const overlap = compiled.errors.filter((item) => compiled.warnings.includes(item));
  assert.deepEqual(overlap, [], "同一消息不得同时出现在 errors 与 warnings");
});
