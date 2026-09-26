import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const {
  extractDomainDocs,
  extractDomainMethodBodies,
} = require("./extractMethodBodies.cjs");
const { generateInterfaceMermaid } = require("./generateInterfaceMermaid.cjs");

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

test("extractDomainMethodBodies：抽出方法体，忽略 flow-tests", () => {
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
  const bodies = extractDomainMethodBodies(src);
  assert.deepEqual(bodies["Session.tick"], [
    "step match one frame",
    "BackNet.push()",
  ]);
});

test("generateInterfaceMermaid：伪代码白描边、调用 Domain 色", () => {
  const src = generateInterfaceMermaid({
    domain: "Client",
    domains: ["FrontNet", "View", "Client"],
    event: "ClickStart",
    steps: [
      { kind: "call", text: "FrontNet.connect()" },
      { kind: "pseudo", text: "开启 Play 线程" },
    ],
    phases: [
      {
        title: "项目完成",
        rows: [{ in: "None", out: "profile={{Profile}}" }],
      },
    ],
    methodSteps: {
      "FrontNet.connect": [{ kind: "pseudo", text: "open Http client" }],
    },
  });
  assert.match(src, /\["开启 Play 线程"\]:::pseudo/);
  assert.match(src, /:::d_FrontNet/);
  assert.match(src, /classDef pseudo fill:transparent,stroke:#ffffff/);
});

test("generateInterfaceMermaid：若/否则 成菱形分支", () => {
  const src = generateInterfaceMermaid({
    domain: "View",
    domains: ["View", "Client"],
    event: "Frame",
    steps: [
      { kind: "call", text: "Client.snapshot() → {{Snapshot}}", depth: 2 },
      { kind: "pseudo", text: "若 {{Snapshot}} 为空", depth: 2 },
      { kind: "pseudo", text: "跳过本帧", depth: 4 },
      { kind: "pseudo", text: "否则", depth: 2 },
      { kind: "pseudo", text: "绘制 body", depth: 4 },
      { kind: "pseudo", text: "若 ended 为 true", depth: 4 },
      { kind: "pseudo", text: "叠结束标记", depth: 6 },
    ],
    phases: [{ title: "项目完成", rows: [{ in: "None", out: "None" }] }],
    expand: false,
  });
  assert.match(src, /D\d+\{"\{\{Snapshot\}\} 为空\?"\}:::decision/);
  assert.match(src, /-->\|是\|/);
  assert.match(src, /-->\|否\|/);
  assert.match(src, /跳过本帧/);
  assert.match(src, /绘制 body/);
  assert.match(src, /ended 为 true\?/);
});

test("generateInterfaceMermaid：无方法体时仅 in→out", () => {
  const src = generateInterfaceMermaid({
    bodyLines: [],
    phases: [
      {
        title: "前期目标",
        rows: [{ in: "{{String}}", out: "pending={{String}}" }],
      },
    ],
  });
  assert.match(src, /I --> O/);
  assert.match(src, /output: pending=\{\{String\}\}/);
});
