import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { register } from "tsx/esm/api";
register();

import { initializeProject } from "../../../src/Workspace/projectDiscovery.ts";
import { PROJECTS_ROOT } from "../../../src/Workspace/catalogRoot.ts";

test("initializeProject creates a minimal workspace record for an existing empty project", (t) => {
  const name = `workspace-init-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const projectDir = path.join(PROJECTS_ROOT, name);
  fs.mkdirSync(projectDir);
  t.after(() => fs.rmSync(projectDir, { recursive: true, force: true }));

  const result = initializeProject(name, " 初始化项目 ", " 项目对外简介。 ");

  assert.deepEqual(result, { project: name, name: "初始化项目", initialized: true });
  const document = JSON.parse(fs.readFileSync(path.join(projectDir, ".Alpha_Workspace", "project.json"), "utf8"));
  assert.equal(document.schemaVersion, 6);
  assert.equal(document.name, "初始化项目");
  assert.equal(document.summaryMarkdown, "项目对外简介。");
  assert.deepEqual(document.environments, []);
  assert.deepEqual(document.sourceOwnership, {});
  assert.deepEqual(document.testOwnership, {});
});

test("initializeProject refuses to overwrite a non-empty workspace directory", (t) => {
  const name = `workspace-init-conflict-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const projectDir = path.join(PROJECTS_ROOT, name);
  const docsDir = path.join(projectDir, ".Alpha_Workspace");
  fs.mkdirSync(docsDir, { recursive: true });
  fs.writeFileSync(path.join(docsDir, "preserve.txt"), "keep");
  t.after(() => fs.rmSync(projectDir, { recursive: true, force: true }));

  assert.throws(() => initializeProject(name, "Conflict", "Do not overwrite."), /非空/);
  assert.equal(fs.readFileSync(path.join(docsDir, "preserve.txt"), "utf8"), "keep");
});
