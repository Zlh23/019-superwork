import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const Flow = require("../../../src/Compiler/flow.cjs");
const sharedFlow = require("../../../src/Compiler/flow/internal/shared.cjs");

const loadProjectSource = require("../../../src/ProjectDocuments/loadProjectSource.cjs").loadProjectSource;
const compilePipeline = require("../../../src/Compiler/compileFlow.cjs").compileFlow;
const WORKSPACE_DOCS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../_docs");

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

test("retired request Link.Api syntax has no dedicated parser path or executable node", () => {
  const ir = Flow.parseFlow(`\`\`\`controlled-flow
declare environment Runtime
  domain Client
    send()
      request Http.send({{Payload}})
stage Main
  in Client.send()
\`\`\``);
  assert.equal(ir.warnings.some((warning) => warning.includes("request Link.Api")), false);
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

test("retired tag.out syntax is plain non-executable text with no output-event projection", () => {
  const source = `\`\`\`controlled-flow
declare environment Runtime
  domain Service
    event Changed → update()
    update()
      tag.out Changed => Service
stage Main
  in Service.update()
\`\`\``;
  const ir = Flow.parseFlow(source);
  const nodes = [];
  const visit = (items) => {
    for (const node of items || []) {
      nodes.push(node);
      visit(node.children);
      for (const arm of node.arms || []) visit(arm.children);
    }
  };
  for (const block of ir.blocks || []) visit(block.children);
  assert.equal(nodes.some((node) => node.kind === "tagOut"), false);
  assert.ok(nodes.some((node) => node.kind === "step" && /tag\.out Changed/.test(node.text || "")));
  const projection = Flow.emitGraph(ir, null, null, new Set());
  assert.equal(
    projection.sequenceModel.rows.some((row) => row.kind === "note" && row.note.role === "event-out"),
    false,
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
  const compiled = compilePipeline(source);
  assert.equal(parsed.warnings.filter((item) => item === warning).length, 1);
  // 严格编译：Parser 诊断只作为阻断 errors 暴露，不再以 warning 重复出现。
  assert.equal(compiled.errors.filter((item) => item === warning).length, 1);
  assert.equal(compiled.warnings.filter((item) => item === warning).length, 0);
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

// ---- C-06 syntax-resolution 直接测试 ----

test("C-06：Controlled Flow 实际输入中的每种退役关键字都产出解析诊断", () => {
  for (const kw of ["phase setup", "pretest ready", "ai plan", "human ask"]) {
    const source = `\`\`\`controlled-flow
declare environment Runtime
  domain A
    event Start -> start()
    start()
      ${kw}
      $ work
\`\`\``;
    const compiled = compilePipeline(source);
    assert.ok(
      compiled.errors.some((e) => /退役语法不再支持/.test(e) && e.includes(kw)),
      `${kw} 应作为 compile validation 错误报告`,
    );
  }
});

test("C-06：围栏内 # 注释与 $ 伪代码行不触发退役诊断", () => {
  const source = "```controlled-flow\ndeclare environment Runtime\n  domain A\n    event Start -> start()\n    start()\n      # phase 说明给人看\n      $ pretest 内部步骤\n```";
  const compiled = compilePipeline(source);
  assert.equal(
    compiled.errors.filter((e) => /退役语法/.test(e)).length,
    0,
    "围栏内 # 注释与 $ 伪代码属 prose，不触发退役诊断",
  );
});

test("C-06：alt / else / opt 继续受 Parser 支持（正向）", () => {
  const source = "```controlled-flow\ndeclare environment Runtime\n  domain A\n    event Start -> start()\n    start()\n      alt ok\n        $ a\n      else bad\n        $ b\n      opt maybe\n        $ c\nstage Main\n  in A.start()\n```";
  const ir = Flow.parseFlow(source);
  const body = ir.declaredInterfaceBodies.A.start;
  const alt = body.find((n) => n.kind === "alt");
  assert.ok(alt, "alt 应保留为 AST 节点");
  assert.equal(alt.arms.length, 2, "alt 保留 else 臂");
  assert.ok(body.some((n) => n.kind === "opt"), "opt 应保留为 AST 节点");
  assert.equal(
    ir.warnings.filter((w) => /无法解析|不允许的语句/.test(w)).length,
    0,
    "alt/else/opt 不得被 Parser 拒绝",
  );
});

test("C-06：Parser 显式声明 tabGroups displayFrame，handlerGroups 为独立索引", () => {
  const source = `\`\`\`controlled-flow
declare environment Runtime
  domain A
    event Start -> start()
    event Changed -> onChange()
    start()
      handle A.Changed
        $ cb
    onChange()
      $ cb work
stage Main
  in A.start()
  alt ok
    $ a
  else bad
    $ b
\`\`\``;
  const ir = Flow.parseFlow(source);
  const visible = ir.tabGroups.find((g) => g.mode === "alt");
  assert.ok(visible, "普通可视分支应进入 tabGroups");
  assert.equal(visible.displayFrame, true, "普通可视分支 displayFrame=true");
  const eventDir = ir.tabGroups.find((g) => String(g.id).startsWith("ev:"));
  assert.ok(eventDir, "事件目录组应进入 tabGroups");
  assert.equal(eventDir.displayFrame, false, "事件目录组 displayFrame=false");
  const handler = ir.handlerGroups.find((g) => String(g.id).startsWith("handlers:"));
  assert.ok(handler, "handlerGroups 是独立回调索引");
  assert.ok(!("displayFrame" in handler), "handlerGroups 不拥有 frame 显示语义");
});

test("C-06：围栏外普通 prose 含退役词不触发解析错误", () => {
  // 完整 Markdown 文档：围栏外的 prose 段落含 phase/pretest/ai/human，围栏内是真实解析输入。
  const source = [
    "# 某设计文档",
    "",
    "phase 一、pretest 浏览器、ai 规划、human 复核都是给人看的 prose。",
    "",
    "```controlled-flow",
    "declare environment Runtime",
    "  domain A",
    "    event Start -> start()",
    "    start()",
    "      $ 真实工作",
    "```",
    "",
    "pretest 元数据行在围栏外。",
  ].join("\n");
  const compiled = compilePipeline(source);
  assert.equal(
    compiled.errors.filter((e) => /退役语法/.test(e)).length,
    0,
    "围栏外 prose 的退役词不得触发解析诊断",
  );
});

test("C-06：加载真实 _docs（含 _docs/test 元数据）不使 Flow parser 误报退役诊断", () => {
  const source = loadProjectSource(WORKSPACE_DOCS);
  // 组装后的解析输入不应包含 _docs/test 的 pretest 元数据行。
  assert.equal(/pretest (Node|浏览器|SVG|projects|非法)/.test(source), false);
  const compiled = compilePipeline(source);
  assert.equal(
    compiled.errors.filter((e) => /退役语法/.test(e)).length,
    0,
    "_docs/test 元数据不属于 Controlled Flow 输入，不应触发退役诊断",
  );
});

function assertSourceRangeMatchesLine(source, line, node) {
  const lineIndex = source.indexOf(line);
  assert.notEqual(lineIndex, -1, `fixture 包含源码行: ${line}`);
  const indent = /^[\t ]*/.exec(line)[0];
  const content = line.trim();
  const startByte = Buffer.byteLength(source.slice(0, lineIndex + indent.length), "utf8");
  const endByte = startByte + Buffer.byteLength(content, "utf8");
  assert.deepEqual(node?.sourceRange, { startByte, endByte });
  assert.equal(
    Buffer.from(source, "utf8").subarray(startByte, endByte).toString("utf8"),
    content,
    "range 应准确切出含 Unicode 的源行内容",
  );
}

test("C-06：sourceRange 使用完整输入 UTF-8 字节偏移，覆盖 CRLF、嵌套节点和行尾语法文本", () => {
  const lines = [
    "前言🙂",
    "```controlled-flow",
    "declare environment Runtime",
    "  domain A",
    "    event Start → start()",
    "    start()",
    "      event A.Changed -> callback()",
    "      alt success {",
    "        $ 完成 : impl.md // inline note   ",
    "      else failed",
    "        switch result",
    "          case done => Next",
    "            A.finish()",
    "stage Main",
    "  in A.start()",
    "stage Next",
    "  in A.finish()",
    "```",
  ];
  const source = lines.join("\r\n");
  const ir = Flow.parseFlow(source);
  const body = ir.declaredInterfaceBodies.A.start;

  const event = body.find((node) => node.kind === "event");
  assertSourceRangeMatchesLine(source, lines[6], event);
  assert.equal("sourceRange" in event.children[0], false, "event 派生的 child call 是合成节点");

  const alt = body.find((node) => node.kind === "alt");
  assertSourceRangeMatchesLine(source, lines[7], alt);
  assert.equal("sourceRange" in alt.arms[0], false, "alt arm 不是独立源行节点");
  const step = alt.arms[0].children[0];
  assert.equal(step.kind, "step");
  assertSourceRangeMatchesLine(source, lines[8], step);

  const switchNode = alt.arms[1].children.find((node) => node.kind === "switch");
  assertSourceRangeMatchesLine(source, lines[10], switchNode);
  assert.equal("sourceRange" in switchNode.arms[0], false, "switch case arm 不是独立源行节点");
  const nestedCall = switchNode.arms[0].children[0];
  assertSourceRangeMatchesLine(source, lines[12], nestedCall);

  const main = ir.blocks.find((block) => block.label === "Main");
  const stageRoot = main.children.find((node) => node._stageRole === "in");
  assertSourceRangeMatchesLine(source, lines[14], stageRoot);
  assert.equal("sourceRange" in stageRoot.children[0], false, "接口体克隆展开剥离来源范围");
  assert.equal("sourceRange" in main.outputs[0], false, "派生 Stage output 不伪造来源范围");
  assert.equal("sourceRange" in ir.stageScopes[0], false, "派生 stageScopes 不伪造来源范围");

  const marked = [{ kind: "step", sourceRange: { startByte: 3, endByte: 8 }, children: [] }];
  assert.deepEqual(sharedFlow.cloneBlocks(marked), marked, "通用 cloneBlocks 保留原字段兼容性");
  assert.equal(
    "sourceRange" in sharedFlow.cloneBlocksStripRange(marked)[0],
    false,
    "只有无直接源码身份的克隆展开剥离来源范围",
  );
});
