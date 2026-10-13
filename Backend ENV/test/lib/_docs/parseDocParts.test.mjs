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

test("extractDomainOverview：概览只包含正式段落", () => {
  const markdown = [
    "# Domain A",
    "## 简介",
    "负责 A。",
    "## 待定事项",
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
  assert.doesNotMatch(overview, /持有 B/);
  assert.match(overview, /不负责 C/);
  assert.doesNotMatch(overview, /hidden|内部模型/);
});

test("implementedInterfaces：设计文件只读取正式元数据", () => {
  assert.deepEqual(
    implementedInterfaces("实现 Interface：`a()`、`b() → {{T}}`"),
    ["a()", "b() → {{T}}"],
  );
  assert.deepEqual(implementedInterfaces("认领 Interface：`a()`"), []);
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

test("parseEnvMarkdownParts：Environment 正文中的旧内嵌 Domain 不建立 Domain", () => {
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
  assert.equal(parts.domains.length, 0);
  assert.equal(parts.phases.length, 1);
  assert.match(parts.phases[0].body, /Domain Session/);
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
  const list = listLinkedEnvironments(raw, WORKSPACE_DOCS);
  assert.equal(list.length, 2);
  assert.equal(list[0].name, "Web UI ENV");
  assert.equal(list[0].file, "_Web-UI-ENV/_Web-UI-ENV.md");
  assert.equal(list[1].file, "_Game-Backend-ENV/_Game-Backend-ENV.md");
});

test("loadWorkspaceDocs：当前工作区从正式 Environment 与独立 Domain 文档构造模型", () => {
  const { projectDoc, environments } = loadWorkspaceDocs(WORKSPACE_DOCS);
  assert.match(projectDoc.path, /__Project\.md/);
  assert.ok(environments.length > 0);

  for (const env of environments) {
    assert.match(env.parts.intro, /./);
    assert.ok(env.parts.domains.length, `${env.name} 的 Domain 来自 controlled-flow 声明`);
    for (const d of env.parts.domains) {
      assert.ok(d.implMarkdown, `${env.name}/${d.name} 应有独立 Domain 主文件`);
    }
  }
  for (const env of environments) {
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
        assert.ok(Array.isArray(iface.phases));
      }
    }
  }
});


test("私有阶段行为阅读界面保留声明种类，认领不依赖公开 Interface", () => {
  const parts = extractDomainDocs("```controlled-flow\ndeclare environment UI ENV\n  domain Layout\n    behavior updateWorkspace()\n      $ 响应项目选择 : useWorkspace.ts\n```");
  assert.equal(parts.domains[0].interfaces[0].declarationKind, "stage-behavior");
  assert.deepEqual(implementedInterfaces("实现 Stage Behavior：`updateWorkspace()`"), ["updateWorkspace()"]);
});
