import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { stripControlledFlowFence, parseEnvMarkdownParts, listLinkedEnvironments, parsePhases } = require("../../../src/ProjectDocuments/loadWorkspaceDocs.cjs");
const {
  loadWorkspaceDocs,
  loadDomainDocuments,
  extractDomainOverview,
  implementedInterfaces,
  implementationFiles,
  implementationSkills,
} = require("../../../src/ProjectDocuments/loadWorkspaceDocs.cjs");
const {
  extractDomainDocs,
  splitImplementationFile,
} = require("../../../src/ProjectDocuments/extractInterfaceBodies.cjs");

const HERE = path.dirname(fileURLToPath(import.meta.url));
const T004_DOCS = path.resolve(HERE, "../../../../../T004/docs");
const WORKSPACE_DOCS = path.resolve(HERE, "../../../_docs");

test("Interface 行尾文件名与可执行文本分离", () => {
  assert.deepEqual(splitImplementationFile("$ 生成快照 : compileProject.ts"), {
    text: "$ 生成快照",
    sourceFile: "compileProject.ts",
  });
  const docs = extractDomainDocs([
    "```controlled-flow",
    "declare environment Backend",
    "  domain Compiler",
    "    loadProject()",
    "      $ 生成快照 : compileProject.ts",
    "      App.out ProjectSnapshot : route.ts",
    "```",
  ].join("\n"));
  assert.deepEqual(docs.domains[0].interfaces[0].steps.map((step) => ({
    text: step.text,
    sourceFile: step.sourceFile,
  })), [
    { text: "生成快照", sourceFile: "compileProject.ts" },
    { text: "App.out ProjectSnapshot", sourceFile: "route.ts" },
  ]);
});

test("loadDomainDocuments：Domain 内部文档进入前端模型，排除主文件与 types", () => {
  const docs = loadDomainDocuments(
    WORKSPACE_DOCS,
    "_UI-ENV/_UI-ENV.md",
    "Diagram",
  );
  assert.deepEqual(docs.map(doc => doc.id).sort(), ["flow-animation.md", "geometry-control-scene.md", "geometry-stage-map.md", "overlay-routing.md", "sequence-flow.md", "stage-map.md"]);
  assert.deepEqual(docs.flatMap((doc) => doc.implementedInterfaces).sort(), [
    "acceptFlowProjection()",
    "renderStageMap()",
    "renderSequence()",
  ].sort());
  const sequence = docs.find((doc) => doc.id === "sequence-flow.md");
  assert.equal(sequence.title, "Control Flow 绘制与交互");
  assert.match(sequence.markdown, /sequenceModel/);
  assert.equal(sequence.path, "_UI-ENV/Diagram/sequence-flow.md");
});

test("extractDomainOverview：概览只包含简介、状态与边界", () => {
  const markdown = [
    "# Domain A",
    "## 简介",
    "负责 A。",
    "## 状态",
    "持有 B。",
    "## 边界",
    "不负责 C。",
    "## 源码归属",
    "- hidden.ts",
    "## 实现契约",
    "### 内部模型",
    "隐藏。",
  ].join("\n\n");
  const overview = extractDomainOverview(markdown);
  assert.match(overview, /负责 A/);
  assert.match(overview, /持有 B/);
  assert.match(overview, /不负责 C/);
  assert.doesNotMatch(overview, /hidden|内部模型/);
});

test("implementedInterfaces：设计文件映射公开 Interface，并兼容旧措辞", () => {
  assert.deepEqual(
    implementedInterfaces("实现 Interface：`a()`、`b() → {{T}}`"),
    ["a()", "b() → {{T}}"],
  );
  assert.deepEqual(
    implementedInterfaces("认领 Interface：`a()`、`b() → {{T}}`"),
    ["a()", "b() → {{T}}"],
  );
});

test("implementationFiles：读取设计约束的源码路径", () => {
  assert.deepEqual(
    implementationFiles("实现文件：`src/a.ts`、`src/b/**`"),
    ["src/a.ts", "src/b/**"],
  );
});

test("implementationSkills：读取 Agent 设计使用的 Skill", () => {
  assert.deepEqual(
    implementationSkills("实现 Skill：`document-first-change`"),
    ["document-first-change"],
  );
});

test("stripControlledFlowFence：去掉围栏保留简介", () => {
  const md = [
    "浏览器侧。",
    "",
    "## 组成",
    "",
    "- Domain：A",
    "",
    "```controlled-flow",
    "declare environment X",
    "```",
  ].join("\n");
  const out = stripControlledFlowFence(md);
  assert.match(out, /浏览器侧/);
  assert.match(out, /## 组成/);
  assert.doesNotMatch(out, /controlled-flow/);
  assert.doesNotMatch(out, /declare environment/);
});

test("parseEnvMarkdownParts：简介 / 组成 / 项目前测试 / Phase", () => {
  const md = [
    "这是简介一句。",
    "",
    "## 组成",
    "",
    "- Domain：Client",
    "",
    "## 项目前测试",
    "",
    "- [ ] 能打开",
    "",
    "## Phase 1 — 可玩一局",
    "",
    "### AI测试",
    "",
    "- [ ] 一项",
    "",
    "```controlled-flow",
    "declare environment Web UI ENV",
    "```",
  ].join("\n");
  const parts = parseEnvMarkdownParts(md);
  assert.equal(parts.intro, "这是简介一句。");
  assert.match(parts.composition, /Client/);
  assert.match(parts.preTests, /能打开/);
  assert.equal(parts.phases.length, 1);
  assert.equal(parts.phases[0].title, "Phase 1 — 可玩一局");
  assert.match(parts.phases[0].body, /一项/);
  assert.equal(parts.domains.length, 0);
});

test("parseEnvMarkdownParts：内嵌 Domain 与接口 Phase", () => {
  const md = [
    "简介。",
    "",
    "## 组成",
    "",
    "- Domain：Session",
    "",
    "## Phase 1 — 可玩一局",
    "",
    "- [ ] ENV测",
    "",
    "## Domain Session",
    "",
    "管一局。",
    "",
    "### 状态",
    "",
    "持有会话。",
    "",
    "### 边界",
    "",
    "- 负责：推进",
    "",
    "### tick()",
    "",
    "前进一步。",
    "",
    "```pseudocode",
    "step",
    "push",
    "```",
    "",
    "```mermaid",
    "flowchart TD",
    "  A-->B",
    "```",
    "",
    "#### 前期目标",
    "",
    "##### AI测试",
    "",
    "- [ ] input: None → output: None；已调用 push",
    "",
    "#### 项目完成",
    "",
    "##### AI测试",
    "",
    "- [ ] input: None → output: None；Snapshot 已出站",
    "",
    "```controlled-flow",
    "declare environment X",
    "  domain Session",
    "```",
  ].join("\n");
  const parts = parseEnvMarkdownParts(md);
  assert.equal(parts.domains.length, 1);
  assert.equal(parts.domains[0].name, "Session");
  assert.match(parts.domains[0].intro, /管一局/);
  assert.match(parts.domains[0].intro, /状态/);
  assert.equal(parts.domains[0].interfaces.length, 1);
  const iface = parts.domains[0].interfaces[0];
  assert.equal(iface.sig, "tick()");
  assert.match(iface.desc, /前进一步/);
  assert.match(iface.pseudo, /step/);
  assert.equal(iface.phases.length, 2);
  assert.equal(iface.phases[0].title, "前期目标");
  assert.equal(iface.phases[1].title, "项目完成");
  assert.match(iface.phases[0].body, /已调用 push/);
  assert.equal(parts.phases.length, 1);
  assert.doesNotMatch(parts.phases[0].body, /Domain Session/);
});

test("parsePhases：Project 固定两 Phase", () => {
  const md = [
    "# 标题",
    "",
    "简介。",
    "",
    "## 组成",
    "",
    "- A",
    "",
    "## 前期目标",
    "",
    "- [ ] 建好",
    "",
    "## 项目完成",
    "",
    "- [ ] 做完",
  ].join("\n");
  const { headText, phases } = parsePhases(md);
  assert.match(headText, /简介/);
  assert.equal(phases.length, 2);
  assert.equal(phases[0].title, "前期目标");
  assert.equal(phases[1].title, "项目完成");
  assert.match(phases[0].body, /建好/);
  assert.match(phases[1].body, /做完/);
});

test("listLinkedEnvironments：由 declare environment 约定路径", () => {
  const raw = [
    "```controlled-flow",
    'declare environment Web UI ENV',
    'declare environment Game Backend ENV',
    "```",
  ].join("\n");
  const list = listLinkedEnvironments(raw, T004_DOCS);
  assert.equal(list.length, 2);
  assert.equal(list[0].name, "Web UI ENV");
  assert.equal(list[0].file, "_Web-UI-ENV.md");
  assert.equal(list[1].file, "_Game-Backend-ENV.md");
});

test("T004 loadWorkspaceDocs：Project 测试一张表；ENV 含内嵌 Domain", () => {
  const { projectDoc, environments } = loadWorkspaceDocs(T004_DOCS);
  assert.match(projectDoc.path, /__Project\.md/);
  assert.match(projectDoc.headText || projectDoc.markdown, /Web Snake|贪吃蛇/);
  assert.equal(projectDoc.phases.length, 1);
  assert.ok(projectDoc.phases[0].rows?.length || projectDoc.phases[0].aiRows?.length);
  assert.match(
    (projectDoc.phases[0].rows || projectDoc.phases[0].aiRows)
      .map((r) => `${r.in}→${r.out}`)
      .join("\n"),
    /两端真实|画面|开一局|按键|结束/,
  );
  assert.equal(environments.length, 2);

  const web = environments.find((e) => e.name === "Web UI ENV");
  const back = environments.find((e) => e.name === "Game Backend ENV");
  assert.ok(web && back);

  for (const env of environments) {
    assert.ok(env.parts.composition, `${env.name} 应有组成`);
    const outside = (env.markdown || "").trim();
    assert.ok(
      outside === "" || /类型：/.test(outside),
      `${env.name} 围栏外仅允许标题/类型链接；测试在 _docs/test/`,
    );
    assert.match(env.parts.intro, /./);
    assert.ok(env.parts.domains.length >= 2, `${env.name} 应有内嵌 Domain`);
    assert.equal(env.parts.phases.length, 1, `${env.name} 测试应为一张表`);
    assert.ok(
      (env.parts.phases[0].rows || env.parts.phases[0].aiRows || []).length,
      `${env.name} 应有用例`,
    );
    assert.match(env.parts.preTests, /- \[ \]/);
    for (const d of env.parts.domains) {
      assert.ok(d.desc, `${env.name}/${d.name} 应有说明`);
    }
  }

  const webNames = web.parts.domains.map((d) => d.name).sort();
  assert.deepEqual(webNames, ["Client", "FrontNet", "View"]);
  const backNames = back.parts.domains.map((d) => d.name).sort();
  assert.deepEqual(backNames, ["BackNet", "Session"]);

  const client = web.parts.domains.find((d) => d.name === "Client");
  assert.ok(client.interfaces.some((i) => i.sig === "start()"));
  const session = back.parts.domains.find((d) => d.name === "Session");
  assert.ok(session.interfaces.some((i) => i.sig === "tick()"));
  const tick = session.interfaces.find((i) => i.sig === "tick()");
  assert.ok(tick);
  assert.match(tick.pseudo, /BackNet\.push|head'|match|lastSnapshot|push/i);

  const start = client.interfaces.find((i) => i.sig === "start()");
  assert.ok(start);
  assert.match(start.pseudo, /Profile|playLoopOn|FrontNet\.connect/);

  for (const env of [web, back]) {
    for (const d of env.parts.domains) {
      for (const iface of d.interfaces) {
        assert.ok(
          iface.pseudo != null,
          `${env.name}/${d.name}/${iface.sig} 应有伪代码投影`,
        );
        assert.doesNotMatch(
          String(iface.pseudo || ""),
          /flowchart\s+(TD|LR)/,
          `${env.name}/${d.name}/${iface.sig} 不应再依赖接口 Mermaid`,
        );
        assert.equal(
          iface.phases.length,
          1,
          `${env.name}/${d.name}/${iface.sig} 测试应为一张表`,
        );
        assert.ok(
          (iface.phases[0].rows || iface.phases[0].aiRows || []).length,
          `${env.name}/${d.name}/${iface.sig} 应有用例`,
        );
      }
    }
  }
});


test("私有阶段行为阅读界面保留声明种类，认领不依赖公开 Interface", () => {
  const parts = extractDomainDocs("```controlled-flow\ndeclare environment UI ENV\n  domain Layout\n    behavior updateWorkspace()\n      $ 响应项目选择 : useWorkspace.ts\n```");
  assert.equal(parts.domains[0].interfaces[0].declarationKind, "stage-behavior");
  assert.deepEqual(implementedInterfaces("实现 Stage Behavior：`updateWorkspace()`"), ["updateWorkspace()"]);
});
