// 测试 listProjects / loadProject / validateProject，包括合法项目、非法名称、
// 缺失入口、读取失败、诊断快照及项目切换/缓存隔离。使用临时项目目录验证边界。

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { register } from "tsx/esm/api";
register();

import { listProjects } from "../../../src/Workspace/projectDiscovery.ts";
import { loadProject } from "../../../src/Workspace/loadProject.ts";
import { validateProject, normalizeValidationOutcome } from "../../../src/Workspace/loadProject.ts";
import { PROJECTS_ROOT } from "../../../src/Workspace/catalogRoot.ts";

// 辅助：创建临时项目目录
function makeTempProject(name, summaryMarkdown) {
  const dir = path.join(PROJECTS_ROOT, name);
  fs.mkdirSync(dir, { recursive: true });
  const docsDir = path.join(dir, ".Alpha_Workspace");
  fs.mkdirSync(docsDir, { recursive: true });
  fs.writeFileSync(path.join(docsDir, "project.json"), JSON.stringify({
    schemaVersion: 5,
    name,
    summaryMarkdown,
    sourceOwnership: {},
    environments: [],
  }));
  return dir;
}

// 辅助：清理临时项目
function cleanupTempProject(name) {
  const dir = path.join(PROJECTS_ROOT, name);
  fs.rmSync(dir, { recursive: true, force: true });
}

test("W-03：listProjects 过滤缺少入口的项目并排序", (t) => {
  const validName = "test-catalog-valid-" + Date.now();
  const invalidName = "test-catalog-invalid-" + Date.now();
  makeTempProject(validName, "# Catalog fixture");
  fs.mkdirSync(path.join(PROJECTS_ROOT, invalidName), { recursive: true });
  t.after(() => {
    cleanupTempProject(validName);
    cleanupTempProject(invalidName);
  });

  const catalog = listProjects();
  assert.ok(typeof catalog.root === "string");
  assert.ok(Array.isArray(catalog.projects));
  const sorted = [...catalog.projects].sort((a, b) => a.localeCompare(b));
  assert.deepEqual(catalog.projects, sorted, "项目列表必须排序");
  assert.ok(catalog.projects.includes(validName));
  assert.ok(!catalog.projects.includes(invalidName));
});

test("W-03：loadProject 非法名称返回 400", () => {
  for (const badName of ["", "/", "..", "a/b", "a\\b"]) {
    const result = loadProject(badName);
    assert.equal(result.status, 400, `名称 "${badName}" 应返回 400`);
  }
});

test("W-03：项目目录符号链接不能读取 projects 根目录之外的内容", (t) => {
  const name = "test-project-symlink-" + Date.now();
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), "workspace-outside-"));
  fs.mkdirSync(path.join(outside, ".Alpha_Workspace"), { recursive: true });
  fs.writeFileSync(path.join(outside, ".Alpha_Workspace", "project.json"), JSON.stringify({schemaVersion: 5,name:"Outside",summaryMarkdown:"Outside",sourceOwnership:{},environments:[]}));
  fs.symlinkSync(outside, path.join(PROJECTS_ROOT, name), "dir");
  t.after(() => {
    fs.rmSync(path.join(PROJECTS_ROOT, name), { recursive: true, force: true });
    fs.rmSync(outside, { recursive: true, force: true });
  });

  assert.equal(loadProject(name).status, 400);
});

test("W-03：loadProject 缺失入口返回 404", () => {
  const result = loadProject("nonexistent-project-xyz");
  assert.equal(result.status, 404, "不存在的名称应返回 404");
});

test("W-03：临时项目缺失 .Alpha_Workspace/project.json 返回 404", async (t) => {
  const name = "test-missing-entry-" + Date.now();
  const dir = path.join(PROJECTS_ROOT, name);
  fs.mkdirSync(dir, { recursive: true });
  // 创建项目目录但不创建 .Alpha_Workspace/project.json

  t.after(() => {
    cleanupTempProject(name);
  });

  const result = loadProject(name);
  assert.equal(result.status, 404, "缺少 .Alpha_Workspace/project.json 应返回 404");
});

test("W-03：临时项目 project.json 不可读（为目录）返回 422", async (t) => {
  const name = "test-unreadable-entry-" + Date.now();
  const dir = path.join(PROJECTS_ROOT, name);
  fs.mkdirSync(dir, { recursive: true });
  const docsDir = path.join(dir, ".Alpha_Workspace");
  fs.mkdirSync(docsDir, { recursive: true });
  // 用目录而非文件作为 project.json
  fs.mkdirSync(path.join(docsDir, "project.json"), { recursive: true });

  t.after(() => {
    cleanupTempProject(name);
  });

  const result = loadProject(name);
  assert.equal(result.status, 422, "project.json 为目录时应返回 422");
});

test("W-03：损坏的项目 JSON 返回明确错误且不伪造项目快照", (t) => {
  const name = "test-invalid-json-" + Date.now();
  makeTempProject(name, "valid before corruption");
  t.after(() => cleanupTempProject(name));
  fs.writeFileSync(path.join(PROJECTS_ROOT, name, ".Alpha_Workspace", "project.json"), "{broken json");

  const result = loadProject(name);
  assert.equal(result.status, 422);
  assert.match(result.body.error, /JSON/);
  assert.equal(Object.hasOwn(result.body, "environments"), false);
  assert.deepEqual(validateProject(name), {
    ok: false,
    errors: [result.body.error],
    warnings: [],
  });
});

test("W-03：两个临时项目返回各自独立内容", async (t) => {
  const name1 = "test-proj-a-" + Date.now();
  const name2 = "test-proj-b-" + Date.now();

  makeTempProject(name1, "# Project A\n\nDescription: First test project");
  makeTempProject(name2, "# Project B\n\nDescription: Second test project");

  t.after(() => {
    cleanupTempProject(name1);
    cleanupTempProject(name2);
  });

  const result1 = loadProject(name1);
  const result2 = loadProject(name2);

  assert.equal(result1.status, 200);
  assert.equal(result2.status, 200);

  assert.equal(result1.body.name, name1);
  assert.equal(result2.body.name, name2);
  assert.match(result1.body.projectDoc.markdown, /First test project/);
  assert.match(result2.body.projectDoc.markdown, /Second test project/);
  assert.notEqual(result1.body.name, result2.body.name, "两个项目应有不同名称");
  assert.notEqual(result1.body.path, result2.body.path, "两个项目应有不同路径");
});

test("W-03：loadProject 不缓存，重新读取变化内容", async (t) => {
  const name = "test-cache-" + Date.now();
  makeTempProject(name, "# Original Content");

  t.after(() => {
    cleanupTempProject(name);
  });

  const firstLoad = loadProject(name);
  assert.equal(firstLoad.status, 200);

  // 修改项目内容
  const docsDir = path.join(PROJECTS_ROOT, name, ".Alpha_Workspace");
  fs.writeFileSync(path.join(docsDir, "project.json"), JSON.stringify({schemaVersion: 5,name,summaryMarkdown:"Updated Content",sourceOwnership:{},environments:[]}));

  const secondLoad = loadProject(name);
  assert.equal(secondLoad.status, 200);
  assert.match(secondLoad.body.projectDoc.markdown, /Updated Content/);
  assert.doesNotMatch(secondLoad.body.projectDoc.markdown, /Original Content/);
});

test("W-03：文档结构问题作为警告随快照交付，且不令校验失败", async (t) => {
  const name = "test-diagnostics-" + Date.now();
  // 创建可读取但不符合 Feature Group 约定的文档。
  const dir = makeTempProject(name, "Broken fixture");
  const projectFile = path.join(dir, ".Alpha_Workspace", "project.json");
  const project = JSON.parse(fs.readFileSync(projectFile, "utf8"));
  project.environments = [{name:"Backend ENV",overview:{dependencies:"",communication:"",startup:""},domains:[{name:"Workspace",introMarkdown:"",aspects:[{aspect: "Broken",featureGroups:[{title:"Empty group",features:[]}]}]}]}];
  fs.writeFileSync(projectFile, JSON.stringify(project));

  t.after(() => {
    cleanupTempProject(name);
  });

  const result = loadProject(name);
  assert.equal(result.status, 200, "诊断错误不应导致读取失败");
  assert.ok(Array.isArray(result.body.errors), "errors 应为数组");
  assert.ok(Array.isArray(result.body.warnings), "warnings 应为数组");
  assert.deepEqual(result.body.errors, []);
  assert.ok(result.body.warnings.some((warning) => String(warning).includes("必须至少包含一个 Feature")));
  const outcome = validateProject(name);
  assert.equal(outcome.ok, true);
  assert.deepEqual(outcome.errors, []);
  assert.ok(outcome.warnings.some((warning) => warning.includes("必须至少包含一个 Feature")));
});

test("W-03：validateProject 返回标准化结果", () => {
  const catalog = listProjects();
  const projects = catalog.projects.filter((p) => p.endsWith("010-my-alpha-workspace"));
  if (projects.length === 0) {
    // 如果没有本项目，使用任意现有项目
    assert.ok(catalog.projects.length > 0, "至少应有一个项目");
  }
  const target = projects[0] || catalog.projects[0];

  const outcome = validateProject(target);
  assert.ok(typeof outcome.ok === "boolean");
  assert.ok(Array.isArray(outcome.errors));
  assert.ok(Array.isArray(outcome.warnings));

  // 验证 validateProject 输出与 loadProject 结果一致
  const loadResult = loadProject(target);
  const expected = normalizeValidationOutcome(loadResult.status, loadResult.body.errors || [], loadResult.body.warnings || []);
  assert.deepEqual(outcome, expected);
});
