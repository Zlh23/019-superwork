import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { loadSuperworkProject, readProjectSource } from "../../../Backend/src/ProjectData/localWorkspaceData.ts";
import { createTestSnakeProject } from "../support/test-snake-project.mjs";

async function copyTestProject() {
  const root = await mkdtemp(path.join(os.tmpdir(), "test-snake-data-"));
  await createTestSnakeProject(root);
  return root;
}

test("本地工作区从 Test Snake 描述文件和源码生成页面数据", async t => {
  const testRoot = await copyTestProject();
  t.after(() => rm(testRoot, { recursive: true, force: true }));
  const catalog = await loadSuperworkProject({ root: testRoot, projectName: "Test Snake" });
  assert.equal(catalog.project.name, "Test Snake");
  assert.equal(catalog.environments.length, 2);
  const frontend = await loadSuperworkProject({ root: testRoot, projectName: "Test Snake", environmentName: "Frontend" });
  const domain = frontend.environments[0].domains[0];
  assert.equal(domain.name, "SnakeGameUI");
  assert.ok(domain.features.some(feature => feature.id === "snake-ui-canvas"));
  assert.equal(domain.data.length, 0, "the current SnakeGameUI document models runtime state as behavior, not a separate Data entity");
  assert.equal(domain.interfaces.length, 0, "SnakeGameUI exposes its HTTP contracts through its dedicated service Domain, not as UI-owned interfaces");
  const sourcePath = "Frontend/src/SnakeGameUI/app.js";
  const source = await readProjectSource({ root: testRoot, projectName: "Test Snake", path: sourcePath });
  assert.equal(source, await readFile(path.join(testRoot, sourcePath), "utf8"));
  assert.ok(domain.sourceInventory.some(item => item.path === sourcePath && item.lineCount === source.split(/\r\n?|\n/).length));
});

test("Project workflow guides load as independent descriptive project data", async t => {
  const root = await copyTestProject();
  t.after(() => rm(root, { recursive: true, force: true }));
  const projectPath = path.join(root, ".Superwork/project.json");
  const projectDocument = JSON.parse(await readFile(projectPath, "utf8"));
  projectDocument.workflows = [
    { id: "start-here", title: "Quick start", descriptionMarkdown: "Connect the local workbench and MCP." },
    { id: "change-project", title: "Change a project", descriptionMarkdown: "Locate a task, implement, and verify." },
  ];
  await writeFile(projectPath, JSON.stringify(projectDocument));
  const snapshot = await loadSuperworkProject({ root, projectName: "Test Snake" });
  assert.deepEqual(snapshot.project.workflows, projectDocument.workflows);

  projectDocument.workflows.push({ id: "start-here", title: "Duplicate", descriptionMarkdown: "Duplicate ID." });
  await writeFile(projectPath, JSON.stringify(projectDocument));
  await assert.rejects(loadSuperworkProject({ root, projectName: "Test Snake" }), /工作流 ID「start-here」重复/u);
});

test("Environment 按归属加载多个独立部署配置并拒绝旧 dependencies 字段", async t => {
  const root = await copyTestProject();
  t.after(() => rm(root, { recursive: true, force: true }));
  const environmentPath = path.join(root, ".Superwork/environments/frontend.json");
  const environment = JSON.parse(await readFile(environmentPath, "utf8"));
  environment.deploymentConfigs = [
    { id: "web", name: "Web", platform: "Web browser", architecture: "browser", runtimeRequirements: ["Node.js 20"], setupMarkdown: "npm install", launchMarkdown: "npm run dev" },
    { id: "desktop", name: "Desktop", platform: "Electron", architecture: "host", runtimeRequirements: ["Electron"], setupMarkdown: "npm install", launchMarkdown: "npm run desktop:dev" },
  ];
  await writeFile(environmentPath, JSON.stringify(environment));
  const project = await loadSuperworkProject({ root, projectName: "Test Snake" });
  assert.deepEqual(project.environments.find(item => item.id === "frontend")?.deploymentConfigs.map(item => item.id), ["web", "desktop"]);
  assert.deepEqual(project.environments.find(item => item.id === "backend")?.deploymentConfigs, []);

  environment.dependencies = [];
  await writeFile(environmentPath, JSON.stringify(environment));
  await assert.rejects(loadSuperworkProject({ root, projectName: "Test Snake" }), /不再接受 dependencies/u);
});

test("外部 Interface 可拥有测试目录并按外部 Environment 校验归属", async t => {
  const root = await copyTestProject();
  t.after(() => rm(root, { recursive: true, force: true }));
  const projectPath = path.join(root, ".Superwork/project.json");
  const project = JSON.parse(await readFile(projectPath, "utf8"));
  project.projectGraph.externalEnvironments = [{
    id: "provider", name: "External Provider", interfaces: [{
      id: "provider-api", title: "Provider API", subtitle: "HTTP", callers: [{ domainId: "snake-game-ui" }],
      descriptionMarkdown: "## 描述\nExternal provider contract.\n\n## 输入\nrequest\n\n## 输出\nresponse\n\n## 输入示例\n`request()`\n\n## 输出示例\n`response`",
      operations: [{ name: "request", input: "request", output: "response", description: "Calls the provider.", inputExample: "request()", outputExample: "response" }],
    }],
  }];
  await writeFile(projectPath, JSON.stringify(project));
  const catalog = {
    schemaVersion: 1, id: "test", testCatalog: { features: [], interfaces: [{
      id: "provider-api-contract", title: "Provider API contract", targets: [{ kind: "interface", id: "provider-api" }],
      owner: { kind: "interface", externalEnvironmentId: "provider", id: "provider-api" },
      verification: "Verify the provider API contract.", expectedOutput: "The provider API contract is available.",
      files: ["src/SnakeGameUI/app.js"], command: ["node", "--check"], workingDirectory: "Frontend", judge: "exit-code",
    }], domains: [], environments: [], project: [] },
  };
  await writeFile(path.join(root, ".Superwork/test.json"), JSON.stringify(catalog));
  const loaded = await loadSuperworkProject({ root, projectName: "Test Snake" });
  assert.equal(loaded.project.projectGraph.externalEnvironments[0].interfaces[0].id, "provider-api");
  assert.equal(loaded.testCatalog?.interfaces[0].owner?.kind, "interface");
  assert.equal(loaded.testCatalog?.interfaces[0].owner?.externalEnvironmentId, "provider");
});

test("项目根目录允许 Ref 参考资料文件夹", async t => {
  const root = await copyTestProject();
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(path.join(root, "Ref", "example-project"), { recursive: true });

  const project = await loadSuperworkProject({ root, projectName: "Test Snake" });
  assert.ok(!project.rootWarnings.some(warning => warning.includes("Ref")));
});

test("项目根目录只忽略 SuperworkIgnore 中声明的项目项", async t => {
  const root = await copyTestProject();
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(path.join(root, "README.md"), "Project onboarding.\n");

  const withoutIgnore = await loadSuperworkProject({ root, projectName: "Test Snake" });
  assert.ok(withoutIgnore.rootWarnings.some(warning => warning.includes("README.md")));

  await writeFile(path.join(root, ".SuperworkIgnore"), "# Explicit project root exceptions\nREADME.md\n");
  const withIgnore = await loadSuperworkProject({ root, projectName: "Test Snake" });
  assert.ok(!withIgnore.rootWarnings.some(warning => warning.includes("README.md")));
});

test("缺少 Domain JSON 时明确拒绝返回部分数据", async t => {
  const root = await copyTestProject();
  t.after(() => rm(root, { recursive: true, force: true }));
  await rm(path.join(root, ".Superwork/domains/snake-game-ui.json"));
  await assert.rejects(loadSuperworkProject({ root, projectName: "Test Snake", environmentName: "Frontend" }), /缺少数据文件.*snake-game-ui/);
});

test("Domain 文档拒绝 testCatalog，Project 级目标引用由项目索引校验", async t => {
  const root = await copyTestProject();
  t.after(() => rm(root, { recursive: true, force: true }));
  const domainPath = path.join(root, ".Superwork/domains/snake-game-ui.json");
  const domain = JSON.parse(await readFile(domainPath, "utf8"));
  domain.testCatalog = { interfaces: [], domains: [], environments: [], project: [] };
  await writeFile(domainPath, JSON.stringify(domain));
  await assert.rejects(loadSuperworkProject({ root, projectName: "Test Snake" }), /Domain 不接受 testCatalog/u);

  delete domain.testCatalog;
  await writeFile(domainPath, JSON.stringify(domain));
  const testPath = path.join(root, ".Superwork/test.json");
  const testDocument = { schemaVersion: 1, id: "test", testCatalog: { interfaces: [], domains: [], environments: [], project: [{
    id: "unknown-domain-target", title: "Unknown target", targets: [{ kind: "domain", id: "missing-domain" }],
    verification: "Check target validation.", expectedOutput: "An invalid target is diagnosed.", files: [], judge: "exit-code", workingDirectory: ".", command: ["node", "-e", "process.exit(0)"],
  }] } };
  await writeFile(testPath, JSON.stringify(testDocument));
  const project = await loadSuperworkProject({ root, projectName: "Test Snake" });
  assert.ok(project.rootErrors.some(error => /Project 测试条目.*不存在的 domain「missing-domain」/u.test(error)));
});

test("Interface 正式标题按拉丁半字符计量并限制为六个计量字符", async t => {
  const root = await copyTestProject();
  t.after(() => rm(root, { recursive: true, force: true }));
  const domainPath = path.join(root, ".Superwork/domains/snake-game-service.json");
  const projectPath = path.join(root, ".Superwork/project.json");
  const domain = JSON.parse(await readFile(domainPath, "utf8"));
  const project = JSON.parse(await readFile(projectPath, "utf8"));
  domain.interfaces[0].title = "ABCDEFGHIJKL"; // 12 Latin letters = 6 units.
  project.projectGraph.externalEnvironments = [{
    id: "external-service",
    name: "External Service",
    interfaces: [{
      id: "external-service-api",
      title: "ABCD中",
      subtitle: "HTTP API",
      descriptionMarkdown: "## 输入\nGET /api/example\n\n## 输出\nHTTP 200 Example\n\n## 描述\n读取示例。\n\n## 输入示例\nGET /api/example\n\n## 输出示例\n{ ok: true }",
      callers: [{ domainId: "snake-game-ui" }],
    }],
  }];
  await writeFile(domainPath, JSON.stringify(domain));
  await writeFile(projectPath, JSON.stringify(project));

  const valid = await loadSuperworkProject({ root, projectName: "Test Snake" });
  assert.ok(!valid.rootErrors.some(error => /Interface.*名称为/u.test(error)));

  domain.interfaces[0].title = "ABCDEFGHIJK中"; // 11 Latin letters + one CJK character = 6.5 units.
  project.projectGraph.externalEnvironments[0].interfaces[0].title = "外部接口12345";
  await writeFile(domainPath, JSON.stringify(domain));
  await writeFile(projectPath, JSON.stringify(project));

  const invalid = await loadSuperworkProject({ root, projectName: "Test Snake" });
  assert.ok(invalid.rootErrors.some(error => error.includes("snake-game-service.json") && error.includes("snake-game-http-api") && error.includes("6.5")));
  assert.ok(invalid.rootErrors.some(error => error.includes("project.json") && error.includes("external-service-api")));
});

test("Domain 内不同实体类型的 ID 重复时拒绝加载", async t => {
  const root = await copyTestProject();
  t.after(() => rm(root, { recursive: true, force: true }));
  const domainPath = path.join(root, ".Superwork/domains/snake-game-ui.json");
  const domain = JSON.parse(await readFile(domainPath, "utf8"));
  domain.features[0].id = domain.features[1].id;
  await writeFile(domainPath, JSON.stringify(domain));
  await assert.rejects(loadSuperworkProject({ root, projectName: "Test Snake", environmentName: "Frontend" }), /ID 必须在 Domain 内唯一/);
});

test("Feature 原型说明可选，目录按 Domain 和 Feature ID 定位并阻止外部符号链接", async t => {
  const root = await copyTestProject();
  t.after(() => rm(root, { recursive: true, force: true }));
  const domainPath = path.join(root, ".Superwork/domains/snake-game-ui.json");
  const domain = JSON.parse(await readFile(domainPath, "utf8"));
  const feature = domain.features[0];
  feature.prototype = "## 问题\n验证底层能力。";
  await writeFile(domainPath, JSON.stringify(domain));
  let loaded = await loadSuperworkProject({ root, projectName: "Test Snake", environmentName: "Frontend" });
  let prototype = loaded.environments[0].domains.find(item => item.id === "snake-game-ui").features[0];
  assert.equal(prototype.prototypeDirectory, `Frontend/Test/prototypes/snake-game-ui/${feature.id}`);
  assert.equal(prototype.prototypeDirectoryExists, false);
  await mkdir(path.join(root, prototype.prototypeDirectory), { recursive: true });
  loaded = await loadSuperworkProject({ root, projectName: "Test Snake", environmentName: "Frontend" });
  prototype = loaded.environments[0].domains.find(item => item.id === "snake-game-ui").features[0];
  assert.equal(prototype.prototypeDirectoryExists, true);
  await rm(path.join(root, prototype.prototypeDirectory), { recursive: true, force: true });
  loaded = await loadSuperworkProject({ root, projectName: "Test Snake", environmentName: "Frontend" });
  prototype = loaded.environments[0].domains.find(item => item.id === "snake-game-ui").features[0];
  assert.equal(prototype.prototypeDirectoryExists, false);
  await mkdir(path.join(root, prototype.prototypeDirectory), { recursive: true });
  feature.prototype = "   ";
  await writeFile(domainPath, JSON.stringify(domain));
  await assert.rejects(loadSuperworkProject({ root, projectName: "Test Snake" }), /prototype 必须/u);
});

test("源码路径越界或指向根目录外的符号链接时拒绝读取", async t => {
  const root = await copyTestProject();
  t.after(() => rm(root, { recursive: true, force: true }));
  await assert.rejects(readProjectSource({ root, projectName: "Test Snake", path: "../../etc/passwd" }), /源码不在任何受管理的 Domain 源码清单中/);
  if (process.platform === "win32") {
    const outside = await mkdtemp(path.join(os.tmpdir(), "superwork-outside-source-"));
    t.after(() => rm(outside, { recursive: true, force: true }));
    await writeFile(path.join(outside, "escape.mjs"), "export {};\n");
    await symlink(outside, path.join(root, "Frontend/src/SnakeGameUI/escaped"), "junction");
    await assert.rejects(readProjectSource({ root, projectName: "Test Snake", path: "Frontend/src/SnakeGameUI/escaped/escape.mjs" }), /源码不在任何受管理的 Domain 源码清单中/);
  } else {
    await symlink("/etc/passwd", path.join(root, "Frontend/src/SnakeGameUI/escape.mjs"));
    await assert.rejects(readProjectSource({ root, projectName: "Test Snake", path: "Frontend/src/SnakeGameUI/escape.mjs" }), /源码不在任何受管理的 Domain 源码清单中/);
  }
});

test("项目原生测试目录和同目录测试文件不触发结构警告", async t => {
  const root = await copyTestProject();
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(path.join(root, "Frontend/Test"), { recursive: true });
  await writeFile(path.join(root, "Frontend/Test/support.mjs"), "export {};\n");
  const canonical = await loadSuperworkProject({ root, projectName: "Test Snake" });
  assert.ok(!canonical.rootWarnings.some(warning => /测试目录|测试源码/u.test(warning)));

  await mkdir(path.join(root, "Frontend/test"), { recursive: true });
  await writeFile(path.join(root, "Frontend/src/SnakeGameUI/canvas.test.mjs"), "export {};\n");
  const invalid = await loadSuperworkProject({ root, projectName: "Test Snake" });
  assert.ok(!invalid.rootWarnings.some(warning => /测试目录|测试源码/u.test(warning)));
});


test("Superwork 项目结构诊断不依赖 Agent Markdown", async t => {
  const root = await copyTestProject();
  t.after(() => rm(root, { recursive: true, force: true }));
  const before = await loadSuperworkProject({ root });
  assert.ok(!before.rootWarnings.some(warning => /Agent Markdown|AGENTS?\.md/u.test(warning)));
  await writeFile(path.join(root, "AGENTS.md"), "# Optional client instructions");
  const after = await loadSuperworkProject({ root });
  assert.deepEqual(after.rootErrors, before.rootErrors);
  assert.deepEqual(after.rootWarnings, before.rootWarnings);
});
