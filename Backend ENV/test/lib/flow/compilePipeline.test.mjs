// C-02：TypeScript L2 adapter（flow/parse.ts）与 Workspace 生产门面 compileFlow.cjs 的 ir 直接对照。
// 通过 tsx/esm/api 在测试内注册加载器，使本文件在纯 node --test 与 run-tests.mjs（tsx loader）下都可运行。
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "tsx/esm/api";

register();

const { parse } = await import("../../../src/Compiler/flow/parse.ts");
const { compileFlow } = await import("../../../src/Compiler/compileFlow.cjs");

// 有效 fixture：同时含 in 与 scope 两类声明根，覆盖 C-04 的 inputKinds 字段。
const SOURCE = `\`\`\`controlled-flow
declare environment Runtime
  domain Client
    run()
  domain Priv
    behavior wake()

stage Main
  in Client.run()

stage Scoped
  scope Priv.wake()

stage Start
\`\`\``;

// 归一化：topology 使用 Object.create(null)，深比较前统一为普通对象原型。
const plain = (value) => JSON.parse(JSON.stringify(value));

test("C-02：parse.ts adapter 的 FlowIR 与生产 compileFlow.cjs 的 ir 结构一致", () => {
  const adapterIr = parse(SOURCE);
  const { ir } = compileFlow(SOURCE);
  assert.ok(adapterIr.hasFlow, "fixture 应含 controlled-flow 块");
  assert.deepEqual(plain(adapterIr), plain(ir));
});

test("C-02：adapter 返回完整 FlowIR，含 StageMap topology 与 C-04 inputKinds", () => {
  const ir = parse(SOURCE);
  const group = JSON.stringify(ir.stages);
  const page = ir.stageMapTopologies?.[group];
  assert.ok(page, "adapter 应交付全量 StageMap topology 页面");
  assert.deepEqual(page.stages, ["Main", "Scoped", "Start"]);
  const kinds = Object.entries(page.inputKinds);
  assert.ok(kinds.length >= 2, "fixture 应至少含 in 与 scope 两类声明根");
  const kindValues = kinds.map(([, kind]) => kind).sort();
  assert.deepEqual(kindValues, ["in", "scope"]);
  for (const [id, kind] of kinds) {
    assert.ok(Object.values(page.ids.inputs).includes(id), `${id} 应对应 ids.inputs 端口`);
    assert.match(kind, /^(scope|in)$/);
  }
});

test("C-02：干净 fixture 下 adapter 与生产门面 parse 警告形状一致", () => {
  const adapterIr = parse(SOURCE);
  const { ir } = compileFlow(SOURCE);
  assert.ok(Array.isArray(adapterIr.warnings), "warnings 应为数组");
  assert.deepEqual(adapterIr.warnings, ir.warnings);
  assert.deepEqual(adapterIr.warnings, [], "干净 fixture 不应产生解析警告");
});
