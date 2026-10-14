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
  stripAnnotationStorageFences,
} = require("../../../src/ProjectDocuments/loadWorkspaceDocs.cjs");
const {
  extractDomainDocs,
  splitImplementationFile,
} = require("../../../src/ProjectDocuments/extractInterfaceBodies.cjs");

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WORKSPACE_DOCS = path.resolve(HERE, "../../../../_docs");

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

// ---- 批注存储块阅读剔除（document-projection 增量）----

import fs from "node:fs";
import os from "node:os";

function yamlBlock(key, message, anchorText) {
  return [
    "```workspace-annotations",
    "version: 1",
    "annotations:",
    `  - key: ${key}`,
    `    message: ${message}`,
    `    anchorText: ${anchorText}`,
    "    kind: debug",
    "    severity: suggestion",
    "    placement: auto",
    "    solutions: []",
    "    selectedSolutionId: null",
    "```",
  ].join("\n");
}

function annotationFixture(t, files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "projection-annotations-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const [rel, content] of Object.entries(files)) {
    const abs = path.join(dir, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content);
  }
  return dir;
}

const PROJ_DOC = [
  "# Test Project",
  "",
  "项目简介正文。",
  "",
  "<!-- workspace-annotation: proj-key -->",
  "项目批注原文行。",
  "",
  yamlBlock("proj-key", "项目存储记录正文", "项目批注原文行。"),
  "",
  "```controlled-flow",
  "project: Test Project",
  "",
  "declare environment TestEnv",
  "",
  "stage_marker_PROJECT",
  "```",
  "",
].join("\n");

const ENV_DOC = [
  "# Test Env",
  "",
  "环境简介正文。",
  "",
  "<!-- workspace-annotation: env-key -->",
  "环境批注原文行。",
  "",
  yamlBlock("env-key", "环境存储记录正文", "环境批注原文行。"),
  "",
  "```controlled-flow",
  "declare environment TestEnv",
  "  domain TestDomain",
  "    doThing()",
  "```",
  "",
].join("\n");

const DOMAIN_MAIN = [
  "# Test Domain",
  "",
  "域简介正文。",
  "",
  "<!-- workspace-annotation: dom-key -->",
  "域批注原文行。",
  "",
  yamlBlock("dom-key", "域存储记录正文", "域批注原文行。"),
  "",
  "```controlled-flow",
  "domain TestDomain",
  "  doThing()",
  "```",
  "",
].join("\n");

const DESIGN_DOC = [
  "# 设计A",
  "",
  "设计简介正文。",
  "",
  "<!-- workspace-annotation: design-key -->",
  "设计批注原文行。",
  "",
  yamlBlock("design-key", "设计存储记录正文", "设计批注原文行。"),
  "",
  "## 主题",
  "",
  "主题正文。",
  "",
  "嵌套示例（外层围栏保护，必须原样保留）：",
  "",
  "````md",
  "```workspace-annotations",
  "version: 1",
  "annotations:",
  "  - key: nested-example-key",
  "    message: 嵌套示例正文",
  "    anchorText: 示例原文。",
  "    kind: debug",
  "    severity: suggestion",
  "    placement: auto",
  "    solutions: []",
  "    selectedSolutionId: null",
  "```",
  "````",
  "",
  "未闭合围栏示例不是存储块：",
  "",
  "```workspace-annotations",
  "version: 1",
  "annotations: []",
  "",
  "行内 `workspace-annotations` 示例保留。",
  "",
].join("\n");

test("阅读投影：Project/Environment/Domain 阅读输出移除顶层 YAML 存储围栏，保留 marker 与原文", (t) => {
  const dir = annotationFixture(t, {
    "__Project.md": PROJ_DOC,
    "_TestEnv/_TestEnv.md": ENV_DOC,
    "_TestEnv/TestDomain/TestDomain.md": DOMAIN_MAIN,
    "_TestEnv/TestDomain/design-a.md": DESIGN_DOC,
  });
  const model = loadWorkspaceDocs(dir);

  // Project
  assert.match(model.projectDoc.markdown, /项目简介正文/);
  assert.match(model.projectDoc.markdown, /<!-- workspace-annotation: proj-key -->/);
  assert.match(model.projectDoc.markdown, /项目批注原文行/);
  assert.doesNotMatch(model.projectDoc.markdown, /项目存储记录正文/);
  assert.doesNotMatch(model.projectDoc.headText, /项目存储记录正文/);

  // Environment
  const env = model.environments.find((e) => e.name === "TestEnv");
  assert.ok(env);
  assert.match(env.markdown, /环境简介正文/);
  assert.match(env.markdown, /<!-- workspace-annotation: env-key -->/);
  assert.match(env.markdown, /环境批注原文行/);
  assert.doesNotMatch(env.markdown, /环境存储记录正文/);
  assert.doesNotMatch(env.parts.intro, /环境存储记录正文/);

  // Domain 主文件与派生段
  const domain = env.parts.domains.find((d) => d.name === "TestDomain");
  assert.ok(domain);
  assert.match(domain.implMarkdown, /域简介正文/);
  assert.match(domain.implMarkdown, /<!-- workspace-annotation: dom-key -->/);
  assert.match(domain.implMarkdown, /域批注原文行/);
  assert.doesNotMatch(domain.implMarkdown, /域存储记录正文/);
  assert.doesNotMatch(domain.overviewMarkdown, /域存储记录正文/);

  // 内部设计：顶层存储围栏移除，嵌套/未闭合/行内示例保留
  const design = domain.documents.find((d) => d.id === "design-a.md");
  assert.ok(design);
  assert.doesNotMatch(design.markdown, /设计存储记录正文/);
  assert.match(design.markdown, /<!-- workspace-annotation: design-key -->/);
  assert.match(design.markdown, /设计批注原文行/);
  assert.match(design.markdown, /嵌套示例正文/);
  assert.match(design.markdown, /未闭合围栏示例不是存储块：\n\n```workspace-annotations/);
  assert.match(design.markdown, /行内 `workspace-annotations` 示例保留/);
  assert.doesNotMatch(JSON.stringify(design.reading), /设计存储记录正文/);
  assert.match(JSON.stringify(design.reading), /嵌套示例正文/);

  // 派生字段与测试树不得泄露存储记录内容
  const json = JSON.stringify(model);
  for (const leak of ["项目存储记录正文", "环境存储记录正文", "域存储记录正文", "设计存储记录正文"]) {
    assert.ok(!json.includes(leak), `阅读模型泄露 ${leak}`);
  }
  assert.ok(json.includes("嵌套示例正文"), "嵌套示例必须保留在阅读模型");
});

test("阅读投影：真实工作区无批注时输出不变，测试树不受影响", () => {
  const model = loadWorkspaceDocs(WORKSPACE_DOCS);
  const json = JSON.stringify(model);
  assert.ok(!json.includes("```workspace-annotations\nversion"), "真实 docs 无顶层存储围栏进入阅读模型");
  assert.ok(model.testTree);
});

test("stripAnnotationStorageFences：info string 含额外 token 的围栏不剔除，仅精确等于 workspace-annotations 才剔除", () => {
  const input = [
    "# Title",
    "",
    "正文一。",
    "",
    "```workspace-annotations example",
    "version: 1",
    "annotations: []",
    "```",
    "",
    "正文二。",
    "",
    "```workspace-annotations",
    "version: 1",
    "annotations: []",
    "```",
    "",
    "正文三。",
  ].join("\n");
  const out = stripAnnotationStorageFences(input);
  // 带额外 token 的围栏不是存储块：整段（含 info 行与其内部正文）原样保留。
  assert.match(out, /```workspace-annotations example\nversion: 1\nannotations: \[\]\n```/);
  assert.match(out, /正文一/);
  assert.match(out, /正文二/);
  assert.match(out, /正文三/);
  // 精确等于 workspace-annotations 的顶层围栏才是存储块，整段被剔除。
  assert.ok(!out.includes("```workspace-annotations\n"), "精确存储围栏应被移除");
  // version 行只应剩 example 围栏内那一份。
  assert.equal(out.split("version: 1").length - 1, 1, "只保留 example 围栏内的 version 行");
});
