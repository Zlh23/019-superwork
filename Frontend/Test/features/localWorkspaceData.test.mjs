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

test("项目根目录允许 Ref 参考资料文件夹", async t => {
  const root = await copyTestProject();
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(path.join(root, "Ref", "example-project"), { recursive: true });

  const project = await loadSuperworkProject({ root, projectName: "Test Snake" });
  assert.ok(!project.rootWarnings.some(warning => warning.includes("Ref")));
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
    verification: "Check target validation.", expectedOutput: "An invalid target is diagnosed.", files: [], execution: "manual",
  }] } };
  await writeFile(testPath, JSON.stringify(testDocument));
  const project = await loadSuperworkProject({ root, projectName: "Test Snake" });
  assert.ok(project.rootErrors.some(error => /Project 测试条目.*不存在的 domain「missing-domain」/u.test(error)));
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

test("源码路径越界或指向根目录外的符号链接时拒绝读取", async t => {
  const root = await copyTestProject();
  t.after(() => rm(root, { recursive: true, force: true }));
  await assert.rejects(readProjectSource({ root, projectName: "Test Snake", path: "../../etc/passwd" }), /源码不在任何受管理的 Domain 源码清单中/);
  await symlink("/etc/passwd", path.join(root, "Frontend/src/SnakeGameUI/escape.mjs"));
  await assert.rejects(readProjectSource({ root, projectName: "Test Snake", path: "Frontend/src/SnakeGameUI/escape.mjs" }), /源码不在任何受管理的 Domain 源码清单中/);
});

test("测试目录只接受 Environment 根的 Test/，并诊断错误大小写及生产源码中的测试文件", async t => {
  const root = await copyTestProject();
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(path.join(root, "Frontend/Test"), { recursive: true });
  await writeFile(path.join(root, "Frontend/Test/support.mjs"), "export {};\n");
  const canonical = await loadSuperworkProject({ root, projectName: "Test Snake" });
  assert.ok(!canonical.rootWarnings.some(warning => /测试目录|测试源码/u.test(warning)));

  await mkdir(path.join(root, "Frontend/test"), { recursive: true });
  await writeFile(path.join(root, "Frontend/src/SnakeGameUI/canvas.test.mjs"), "export {};\n");
  const invalid = await loadSuperworkProject({ root, projectName: "Test Snake" });
  assert.ok(invalid.rootWarnings.some(warning => /测试目录「test」.*Test\//u.test(warning)));
  assert.ok(invalid.rootWarnings.some(warning => /Frontend\/src\/SnakeGameUI\/canvas\.test\.mjs.*Frontend\/Test\//u.test(warning)));
});
