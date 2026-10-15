import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { parseFlow } = require("../../../../src/Compiler/flow/internal/parse.cjs");
const { buildStageTopologyPages } = require("../../../../src/Compiler/flow/internal/stageTopology.cjs");

// 真实生产路径：parseFlow → buildStageTopologyPages；不向 UI 布局灌入 blocks。
// 每个 Stage 恰好一个声明根（validatePlan 契约）；Start 无根，仅合成空孔。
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

stage End
  in Main.done()
\`\`\``;

function pageOf(ir, group) {
  const pages = buildStageTopologyPages(ir);
  const page = pages[JSON.stringify(group)];
  assert.ok(page, `应存在页面 ${JSON.stringify(group)}`);
  return page;
}

test("C-04：真实 in 根按端口 ID 映射为 in", () => {
  const ir = parseFlow(SOURCE);
  const page = pageOf(ir, ["Main"]);
  const runId = page.ids.inputs['["Main","run"]'];
  assert.ok(runId, "ids.inputs 应为声明根生成端口 ID");
  assert.equal(page.inputKinds[runId], "in");
  assert.deepEqual(Object.keys(page.inputKinds), [runId]);
});

test("C-04：真实 scope 根按端口 ID 映射为 scope", () => {
  const ir = parseFlow(SOURCE);
  const page = pageOf(ir, ["Scoped"]);
  const wakeId = page.ids.inputs['["Scoped","wake"]'];
  assert.ok(wakeId, "ids.inputs 应为 scope 根生成端口 ID");
  assert.equal(page.inputKinds[wakeId], "scope");
  assert.deepEqual(Object.keys(page.inputKinds), [wakeId]);
});

test("C-04：合成空 Start 孔有端口 ID 但不伪造 kind", () => {
  const ir = parseFlow(SOURCE);
  const page = pageOf(ir, ["Start"]);
  const startId = page.ids.inputs['["Start",""]'];
  assert.ok(startId, "空 Stage 仍应有合成 Start 输入孔 ID");
  assert.deepEqual(Object.keys(page.inputKinds), []);
});

test("C-04：全量页面 inputKinds 与 ids.inputs 真实声明根一一对应", () => {
  const ir = parseFlow(SOURCE);
  const pages = buildStageTopologyPages(ir);
  const full = pages[JSON.stringify(ir.stages)];
  const declaredIds = new Map();
  for (const block of ir.blocks) {
    for (const input of block.inputs || []) {
      assert.match(input.kind, /^(scope|in)$/, `${block.label} 根种类应保留解析值`);
      const id = Object.entries(full.ids.inputs).find(([key]) => {
        const [stage, label] = JSON.parse(key);
        return stage === block.label && label === input.interface;
      })?.[1];
      assert.ok(id, `${block.label}.${input.interface} 应有端口 ID`);
      declaredIds.set(id, input.kind);
    }
  }
  assert.ok(declaredIds.size >= 2, "fixture 应至少含 in 与 scope 两类声明根");
  assert.deepEqual(Object.keys(full.inputKinds).slice().sort(), [...declaredIds.keys()].sort());
  for (const [id, kind] of declaredIds) assert.equal(full.inputKinds[id], kind);
  // 既有字段不回退
  assert.deepEqual(full.stages, ["Main", "Scoped", "Start", "End"]);
  assert.deepEqual(full.stageIns, { Main: ["run"], Scoped: ["wake"], Start: [""], End: ["done"] });
});

test("C-04：stageInContracts 与 stageIns 一一对应并保留语义身份", () => {
  const ir = parseFlow(SOURCE);
  const page = pageOf(ir, ["Main"]);
  assert.deepEqual(page.stageIns.Main, ["run"]);
  assert.deepEqual(page.stageInContracts.Main, [{ eventLabel: "run", domain: "Client", interface: "run" }]);
  // 合成空 Start 孔无记录
  const startPage = pageOf(ir, ["Start"]);
  assert.deepEqual(startPage.stageIns.Start, [""]);
  assert.deepEqual(startPage.stageInContracts.Start, []);
});

test("C-04：stageInContracts 同短名跨 Domain 可区分", () => {
  const SOURCE_SAME_SHORT = `\`\`\`controlled-flow
declare environment Runtime
  domain Client
    run()
  domain Worker
    run()
stage Combined
  in Client.run()
  in Worker.run()
\`\`\``;
  const ir = parseFlow(SOURCE_SAME_SHORT);
  const page = pageOf(ir, ["Combined"]);
  const contracts = page.stageInContracts.Combined;
  assert.equal(contracts.length, 2);
  const clientContract = contracts.find(c => c.domain === "Client");
  const workerContract = contracts.find(c => c.domain === "Worker");
  assert.ok(clientContract, "应有 Client 输入");
  assert.ok(workerContract, "应有 Worker 输入");
  assert.equal(clientContract.interface, "run");
  assert.equal(workerContract.interface, "run");
  assert.equal(clientContract.eventLabel, "Client.run");
  assert.equal(workerContract.eventLabel, "Worker.run");
});
