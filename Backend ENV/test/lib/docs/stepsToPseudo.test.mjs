import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const {
  extractDomainDocs,
  extractDomainInterfaceBodies,
} = require("../../../src/ProjectDocuments/extractInterfaceBodies.cjs");
const { stepsToPseudo } = require("../../../src/ProjectDocuments/stepsToPseudo.cjs");

test("stepsToPseudo：调用、数据处理与分支都保留为可读流程", () => {
  const text = stepsToPseudo([
    { kind: "call", text: "UI.showQuestion() → {{Reply}}" },
    { kind: "pseudo", text: "用 Reply 包成 Answer" },
    { kind: "pseudo", text: "若 Reply.ok" },
    { kind: "call", text: "Mcp.cross({{Answer}})", depth: 2 },
    { kind: "pseudo", text: "否则" },
    { kind: "pseudo", text: "返回取消", depth: 2 },
  ]);
  assert.match(text, /UI\.showQuestion\(\) → \{\{Reply\}\}/);
  assert.match(text, /用 Reply 包成 Answer/);
  assert.match(text, /若 Reply\.ok/);
  assert.match(text, /  Mcp\.cross\(\{\{Answer\}\}\)/);
  assert.match(text, /否则\n  返回取消/);
});

test("extractDomainDocs：字段段拆成 fields + state 表", () => {
  const src = [
    "```controlled-flow",
    "declare environment X",
    "  # 管一局",
    "  # 字段：",
    "  # - match: {{Match}} — 本机对局；空=无局",
    "  # - lastSnapshot: {{Snapshot}} — 最近投影",
    "  domain Session",
    "    tick()",
    "      $ 推进",
    "```",
  ].join("\n");
  const docs = extractDomainDocs(src);
  const d = docs.domains[0];
  assert.equal(d.desc, "管一局");
  assert.equal(d.fields.length, 2);
  assert.equal(d.fields[0].name, "match");
  assert.equal(d.fields[0].typeName, "Match");
  assert.equal(d.fields[0].typeRef, "{{Match}}");
  assert.match(d.fields[0].meaning, /空=无局/);
  assert.match(d.state, /\| `match` \| \{\{Match\}\} \|/);
  assert.match(d.state, /lastSnapshot/);
});

test("extractDomainDocs：# 说明在上方，$ 是伪代码", () => {
  const src = [
    "```controlled-flow",
    "declare environment X",
    "  # ENV简介",
    "  # - Domain：A",
    "  port Http Session",
    "  # 管一局",
    "  # 持有对局",
    "  domain Session",
    "    # 推进一步",
    "    tick()",
    "      $ step match one frame",
    "      BackNet.push()",
    "```",
  ].join("\n");
  const docs = extractDomainDocs(src);
  assert.equal(docs.envDesc, "ENV简介");
  assert.match(docs.composition, /Domain：A/);
  assert.equal(docs.domains[0].desc, "管一局\n持有对局");
  const tick = docs.domains[0].interfaces[0];
  assert.equal(tick.desc, "推进一步");
  assert.equal(tick.steps.length, 2);
  assert.equal(tick.steps[0].kind, "pseudo");
  assert.equal(tick.steps[0].text, "step match one frame");
  assert.equal(tick.steps[1].kind, "call");
  assert.equal(tick.steps[1].text, "BackNet.push()");
});

test("extractDomainInterfaceBodies：抽出接口体，忽略 flow-tests", () => {
  const src = [
    "```controlled-flow",
    "declare environment X",
    "  domain Session",
    "    tick()",
    "      $ step match one frame",
    "      BackNet.push()",
    "```",
    "",
    "```flow-tests",
    "domain Session",
    "  tick()",
    "    phase 项目完成",
    "      in: None",
    "      out: BackNet.push.calls=1",
    "```",
  ].join("\n");
  const bodies = extractDomainInterfaceBodies(src);
  assert.deepEqual(bodies["Session.tick"], [
    "step match one frame",
    "BackNet.push()",
  ]);
});
