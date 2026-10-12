import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const Flow = require("../../../src/Compiler/flow.cjs");

const loadProjectSource = require("../../../src/ProjectDocuments/loadProjectSource.cjs").loadProjectSource;
const WORKSPACE_DOCS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../_docs");

test("当前 Project source 可重复解析为无 graph 的稳定 IR", () => {
  const source = loadProjectSource(WORKSPACE_DOCS);
  const a = Flow.parseFlow(source);
  const b = Flow.parseFlow(source);
  assert.equal(a.hasFlow, true);
  assert.ok(!a.graph);
  assert.deepEqual(a.stages, b.stages);
  assert.deepEqual(a.tabGroups, b.tabGroups);
  assert.deepEqual(a.envs.map(e => ({name:e.name,ports:e.ports,modules:e.modules})), b.envs.map(e => ({name:e.name,ports:e.ports,modules:e.modules})));
});

test("project 标记结束最后一个 Environment 上下文", () => {
  const ir = Flow.parseFlow(`\`\`\`controlled-flow
declare bridge App
  out plain({{Payload}})
  in plain({{Payload}})

declare environment Backend ENV
  import bridge App
  domain Backend
    load()

declare environment Agent ENV

project: Context reset
import bridge App
bridge App Backend ENV to UI ENV

declare environment UI ENV
  import bridge App
  domain UI
    render()
\`\`\``);

  const agent = ir.envs.find((item) => item.name === "Agent ENV");
  assert.deepEqual(agent?.importedBridges || [], []);
  assert.ok(
    (ir.binds || []).some(
      (item) => item.aEnv === "Backend ENV" && item.bEnv === "UI ENV",
    ),
  );
  assert.doesNotMatch((ir.warnings || []).join("\n"), /无法归属|Agent ENV 的 port App/);
});

test("旧 module / Stage link 语法不再创建 Domain 或 Bridge 连接", () => {
  const ir = Flow.parseFlow(`\`\`\`controlled-flow
declare environment Runtime
  module OldDomain
stage Main
  in OldDomain.run()
  link Http Runtime to Remote
\`\`\``);
  assert.deepEqual(ir.envs[0].modules, []);
  assert.deepEqual(ir.binds, []);
});

test("retired request Link.Api syntax is diagnosed and never becomes an executable node", () => {
  const ir = Flow.parseFlow(`\`\`\`controlled-flow
declare environment Runtime
  domain Client
    send()
      request Http.send({{Payload}})
stage Main
  in Client.send()
\`\`\``);
  assert.ok(ir.warnings.includes("旧 request Link.Api(...) 语法已退役；请使用 Bridge.out Type 与接收端 ~> 订阅"));
  const nodes = [];
  const visit = (items) => {
    for (const node of items || []) {
      nodes.push(node);
      visit(node.children);
      for (const arm of node.arms || []) visit(arm.children);
    }
  };
  for (const block of ir.blocks || []) visit(block.children);
  assert.equal(nodes.some((node) => node.kind === "request"), false);
  const projection = Flow.emitGraph(ir, null, null, new Set());
  assert.equal(
    projection.sequenceModel.rows.some((row) => row.kind === "message" && row.message.type === "Payload"),
    false,
    "retired request syntax emits no wire message",
  );
});

test("解析警告在组合编译结果中只报告一次", () => {
  const source = `\`\`\`controlled-flow
declare environment Runtime
  domain A
    event Start → start()
    start()
      handle Missing.Unknown
        $ handle event
stage Main
  in A.start()
\`\`\``;
  const warning = "event 找不到 Domain：Missing";
  const parsed = Flow.parseFlow(source);
  const compiled = Flow.compileFlow(source);
  assert.equal(parsed.warnings.filter((item) => item === warning).length, 1);
  assert.equal(compiled.warnings.filter((item) => item === warning).length, 1);
});

test("event 声明拒绝旧式缩进处理体", () => {
  const ir = Flow.parseFlow(`\`\`\`controlled-flow
declare environment Runtime
  domain Service
    event Changed
      $ old inline event body
    run()
      handle Service.Changed
        $ current handler belongs to this Interface
\`\`\``);
  assert.ok(ir.warnings.some((warning) => warning.includes("event 声明不能包含缩进处理体")));
  assert.doesNotMatch(JSON.stringify(ir), /old inline event body/);
});
