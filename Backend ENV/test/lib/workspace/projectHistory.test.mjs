import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
import { register } from "tsx/esm/api";
register();
import { PROJECTS_ROOT } from "../../../src/Workspace/catalogRoot.ts";
import { listProjectTags, loadProjectAtTag, loadSourceDiff } from "../../../src/Workspace/projectHistory.ts";

const MAIN_PROJECT = "010-my-ai-workspace";
const ALPHA_TAG = "alpha-1.3.000";

test("project tags: listProjectTags returns valid tags for main project", () => {
  const result = listProjectTags(MAIN_PROJECT);
  assert.equal(result.status, 200, "listProjectTags should return 200");
  assert.ok(Array.isArray(result.body.tags), "tags should be an array");
  assert.ok(result.body.tags.includes(ALPHA_TAG), ALPHA_TAG + " tag should be present");
});

test("project tags: listProjectTags rejects invalid project names", () => {
  for (const badName of ["", "..", "a/b"]) {
    const result = listProjectTags(badName);
    assert.equal(result.status, 400, `listProjectTags('${badName}') should return 400`);
  }
});

test("project tags: listProjectTags returns 404 for unknown project", () => {
  const result = listProjectTags("nonexistent-project-xyz");
  assert.equal(result.status, 404);
});

test("project compare: loadProjectAtTag returns snapshot for alpha tag", () => {
  const result = loadProjectAtTag(MAIN_PROJECT, ALPHA_TAG);
  assert.equal(result.status, 200, `loadProjectAtTag('${ALPHA_TAG}') should return 200`);
  assert.equal(result.body.tag, ALPHA_TAG);
  assert.ok(typeof result.body.name === "string");
  assert.equal(result.body.version, "Alpha 1.1");
  assert.equal(result.body.projectVersionLabel, ALPHA_TAG);
  assert.ok(Array.isArray(result.body.environments));
  assert.ok(result.body.sourceOwnership && typeof result.body.sourceOwnership === "object");
  assert.ok(Array.isArray(result.body.errors));
  assert.ok(Array.isArray(result.body.warnings));
});

test("project compare: loadProjectAtTag rejects invalid tag names", () => {
  for (const badTag of ["", "refs/tags/alpha-1.1.060", "a/b", "../alpha-1.1.060", "v1.0.0", "alpha-foo", "alpha-1.1.12", "alpha-1.1.1000", "beta-1.1.12"]) {
    const result = loadProjectAtTag(MAIN_PROJECT, badTag);
    assert.equal(result.status, 400, `loadProjectAtTag('${badTag}') should return 400`);
  }
});

test("project compare: loadProjectAtTag returns 404 for unknown tag", () => {
  const result = loadProjectAtTag(MAIN_PROJECT, "beta-9.9.999");
  assert.equal(result.status, 404);
});

test("project compare: loadProjectAtTag returns 400 for invalid project name", () => {
  const result = loadProjectAtTag("..", ALPHA_TAG);
  assert.equal(result.status, 400);
});

test("project compare: historical tag has stable project content", () => {
  const result = loadProjectAtTag(MAIN_PROJECT, ALPHA_TAG);
  assert.equal(result.status, 200);
  assert.ok(result.body.name);
  assert.ok(result.body.projectDoc.markdown);
});

test("project source diff: loadSourceDiff returns per-file diff list", () => {
  const result = loadSourceDiff(MAIN_PROJECT, ALPHA_TAG, "Backend ENV.Workspace.Project Discovery");
  assert.equal(result.status, 200);
  assert.equal(result.body.tag, ALPHA_TAG);
  assert.equal(result.body.aspect, "Backend ENV.Workspace.Project Discovery");
  assert.ok(["added", "removed", "modified", "unchanged"].includes(result.body.aspectStatus));
  assert.ok(Array.isArray(result.body.files));
  assert.ok(typeof result.body.addedLines === "number");
  assert.ok(typeof result.body.removedLines === "number");
  for (const file of result.body.files) {
    assert.ok(typeof file.path === "string");
    assert.ok(["added", "removed", "modified"].includes(file.status));
    assert.ok(typeof file.patch === "string");
    assert.ok(typeof file.addedLines === "number");
    assert.ok(typeof file.removedLines === "number");
    assert.ok(typeof file.lineCount === "number");
  }
});

test("project source diff: loadSourceDiff rejects invalid inputs", () => {
  assert.equal(loadSourceDiff("", "alpha-1.1.060", "aspect").status, 400);
  assert.equal(loadSourceDiff(MAIN_PROJECT, "", "aspect").status, 400);
  assert.equal(loadSourceDiff(MAIN_PROJECT, "alpha-1.1.060", "").status, 400);
  assert.equal(loadSourceDiff(MAIN_PROJECT, "refs/tags/alpha-1.1.060", "aspect").status, 400);
});

// Helper to create test project fixture
function createTestProject(name, ownership, includeAspect = true) {
  const dir = path.join(PROJECTS_ROOT, name);
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(path.join(dir, ".Alpha_Workspace"), { recursive: true });

  const aspects = includeAspect ? [{
    aspect: "TestFeature",
    featureGroups: [{
      title: "Test",
      features: [{ summary: "test feature", descriptionMarkdown: "" }]
    }],
    implementedInterfaces: []
  }] : [];

  const project = {
    schemaVersion: 3,
    name: name,
    versionLabel: "test",
    summaryMarkdown: "Test project",
    sourceOwnership: ownership || {},
    environments: [{
      name: "Backend ENV",
      overview: { dependencies: "", communication: "", startup: "" },
      domains: [{
        name: "Workspace",
        introMarkdown: "",
        aspects: aspects,
        interfaces: []
      }]
    }]
  };

  fs.writeFileSync(path.join(dir, ".Alpha_Workspace", "project.json"), JSON.stringify(project));
  return { dir, project };
}

function setupGit(dir, files) {
  // Write source files
  for (const [filePath, content] of Object.entries(files)) {
    const fullPath = path.join(dir, filePath);
    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
    fs.writeFileSync(fullPath, content);
  }

  execSync("git init", { cwd: dir });
  execSync("git config user.email \"test@test.com\"", { cwd: dir });
  execSync("git config user.name \"Test\"", { cwd: dir });
  execSync("git add .", { cwd: dir });
  execSync("git commit -m \"initial\"", { cwd: dir });
  execSync("git tag alpha-1.0.000", { cwd: dir });
}

test("project source diff: content changed but same paths -> modified", (t) => {
  const name = "test-diff-modified-" + Date.now();
  const { dir } = createTestProject(name, { "src/feature.ts": ["Backend ENV.Workspace.TestFeature"] });

  setupGit(dir, { "src/feature.ts": "function hello() { return 'original'; }\n" });

  // Modify content (same path) - NOT committed (workspace vs tag)
  fs.writeFileSync(path.join(dir, "src", "feature.ts"), "function hello() { return 'modified'; }\n");

  t.after(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  const result = loadSourceDiff(name, "alpha-1.0.000", "Backend ENV.Workspace.TestFeature");
  assert.equal(result.status, 200);
  assert.equal(result.body.aspectStatus, "modified");
  assert.equal(result.body.files.length, 1);
  const fileDiff = result.body.files[0];
  assert.equal(fileDiff.path, "src/feature.ts");
  assert.equal(fileDiff.status, "modified");
  assert.ok(fileDiff.patch.length > 0);
  assert.ok(fileDiff.patch.includes("'modified'"));
  assert.ok(fileDiff.patch.includes("'original'"));
  assert.ok(result.body.addedLines > 0 || result.body.removedLines > 0);
});

test("project source diff: statement order change remains visible in Aspect diff", (t) => {
  const name = "test-diff-order-" + Date.now();
  const { dir } = createTestProject(name, { "src/feature.ts": ["Backend ENV.Workspace.TestFeature"] });

  setupGit(dir, { "src/feature.ts": "first();\nsecond();\n" });
  fs.writeFileSync(path.join(dir, "src", "feature.ts"), "second();\nfirst();\n");

  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const result = loadSourceDiff(name, "alpha-1.0.000", "Backend ENV.Workspace.TestFeature");
  assert.equal(result.status, 200);
  assert.equal(result.body.aspectStatus, "modified");
  assert.equal(result.body.files.length, 1);
  const fileDiff = result.body.files[0];
  assert.equal(fileDiff.path, "src/feature.ts");
  assert.equal(fileDiff.status, "modified");
  assert.ok(fileDiff.addedLines > 0);
  assert.ok(fileDiff.removedLines > 0);
  assert.ok(result.body.addedLines > 0);
  assert.ok(result.body.removedLines > 0);
});

test("project source diff: file renamed but same content -> old removed + new added", (t) => {
  const name = "test-diff-rename-" + Date.now();
  const { dir } = createTestProject(name, { "src/feature.ts": ["Backend ENV.Workspace.TestFeature"] });

  setupGit(dir, { "src/feature.ts": "function hello() { return 'same'; }\n" });

  // Rename file (same content)
  fs.unlinkSync(path.join(dir, "src", "feature.ts"));
  fs.writeFileSync(path.join(dir, "src", "renamed.ts"), "function hello() { return 'same'; }\n");

  // Update project.json to point to new file
  const projectJson = path.join(dir, ".Alpha_Workspace", "project.json");
  const project = JSON.parse(fs.readFileSync(projectJson, "utf8"));
  project.sourceOwnership = { "src/renamed.ts": ["Backend ENV.Workspace.TestFeature"] };
  fs.writeFileSync(projectJson, JSON.stringify(project));

  t.after(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  const result = loadSourceDiff(name, "alpha-1.0.000", "Backend ENV.Workspace.TestFeature");
  assert.equal(result.status, 200);
  assert.equal(result.body.aspectStatus, "modified");
  assert.equal(result.body.files.length, 2);
  const removedFile = result.body.files.find(f => f.path === "src/feature.ts");
  const addedFile = result.body.files.find(f => f.path === "src/renamed.ts");
  assert.ok(removedFile, "old path should appear as removed");
  assert.ok(addedFile, "new path should appear as added");
  assert.equal(removedFile.status, "removed");
  assert.equal(addedFile.status, "added");
  // Content is the same but paths differ: old removed, new added
  assert.equal(result.body.addedLines, 1);
  assert.equal(result.body.removedLines, 1);
});

test("project source diff: file split into two -> old removed + 2 added", (t) => {
  const name = "test-diff-split-" + Date.now();
  const { dir } = createTestProject(name, { "src/combined.ts": ["Backend ENV.Workspace.TestFeature"] });

  setupGit(dir, { "src/combined.ts": "function partA() { return 'A'; }\nfunction partB() { return 'B'; }\n" });

  // Split into two files
  fs.unlinkSync(path.join(dir, "src", "combined.ts"));
  fs.writeFileSync(path.join(dir, "src", "partA.ts"), "function partA() { return 'A'; }\n");
  fs.writeFileSync(path.join(dir, "src", "partB.ts"), "function partB() { return 'B'; }\n");

  // Update project.json
  const projectJson = path.join(dir, ".Alpha_Workspace", "project.json");
  const project = JSON.parse(fs.readFileSync(projectJson, "utf8"));
  project.sourceOwnership = {
    "src/partA.ts": ["Backend ENV.Workspace.TestFeature"],
    "src/partB.ts": ["Backend ENV.Workspace.TestFeature"]
  };
  fs.writeFileSync(projectJson, JSON.stringify(project));

  t.after(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  const result = loadSourceDiff(name, "alpha-1.0.000", "Backend ENV.Workspace.TestFeature");
  assert.equal(result.status, 200);
  assert.equal(result.body.aspectStatus, "modified");
  assert.equal(result.body.files.length, 3);
  const removedFile = result.body.files.find(f => f.path === "src/combined.ts");
  const addedA = result.body.files.find(f => f.path === "src/partA.ts");
  const addedB = result.body.files.find(f => f.path === "src/partB.ts");
  assert.ok(removedFile, "original should appear as removed");
  assert.ok(addedA, "partA should appear as added");
  assert.ok(addedB, "partB should appear as added");
  assert.equal(removedFile.status, "removed");
  assert.equal(addedA.status, "added");
  assert.equal(addedB.status, "added");
  // Content split: original removed (2 lines), 2 new files added (1+1 lines)
  assert.equal(result.body.addedLines, 2);
  assert.equal(result.body.removedLines, 2);
});

test("project source diff: aspect exists only in current -> added", (t) => {
  const name = "test-diff-added-" + Date.now();
  const { dir } = createTestProject(name, {}, false); // Don't include aspect in tag version

  // Commit without aspect
  setupGit(dir, {});

  // Current version: add aspect to project.json and source files
  fs.mkdirSync(path.join(dir, "src"), { recursive: true });
  fs.writeFileSync(path.join(dir, "src", "new.ts"), "function new() { return 'new'; }\n");

  const projectJson = path.join(dir, ".Alpha_Workspace", "project.json");
  const project = JSON.parse(fs.readFileSync(projectJson, "utf8"));
  project.sourceOwnership = { "src/new.ts": ["Backend ENV.Workspace.TestFeature"] };
  // Add the aspect definition to current version
  project.environments[0].domains[0].aspects = [{
    aspect: "TestFeature",
    featureGroups: [{
      title: "Test",
      features: [{ summary: "test feature", descriptionMarkdown: "" }]
    }],
    implementedInterfaces: []
  }];
  fs.writeFileSync(projectJson, JSON.stringify(project));

  t.after(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  const result = loadSourceDiff(name, "alpha-1.0.000", "Backend ENV.Workspace.TestFeature");
  assert.equal(result.status, 200);
  assert.equal(result.body.aspectStatus, "added");
  assert.equal(result.body.files.length, 1);
  const fileDiff = result.body.files[0];
  assert.equal(fileDiff.path, "src/new.ts");
  assert.equal(fileDiff.status, "added");
  assert.ok(fileDiff.patch.includes("function new"));
  assert.equal(result.body.addedLines, 1);
});

test("project source diff: aspect exists only in tag -> removed", (t) => {
  const name = "test-diff-removed-" + Date.now();
  const { dir } = createTestProject(name, { "src/old.ts": ["Backend ENV.Workspace.TestFeature"] });

  setupGit(dir, { "src/old.ts": "function old() { return 'old'; }\n" });

  // Current version: remove aspect from project.json and source files
  fs.unlinkSync(path.join(dir, "src", "old.ts"));

  const projectJson = path.join(dir, ".Alpha_Workspace", "project.json");
  const project = JSON.parse(fs.readFileSync(projectJson, "utf8"));
  project.sourceOwnership = {};
  // Remove the aspect definition
  project.environments[0].domains[0].aspects = [];
  fs.writeFileSync(projectJson, JSON.stringify(project));

  t.after(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  const result = loadSourceDiff(name, "alpha-1.0.000", "Backend ENV.Workspace.TestFeature");
  assert.equal(result.status, 200);
  assert.equal(result.body.aspectStatus, "removed");
  assert.equal(result.body.files.length, 1);
  const fileDiff = result.body.files[0];
  assert.equal(fileDiff.path, "src/old.ts");
  assert.equal(fileDiff.status, "removed");
  assert.ok(fileDiff.patch.includes("function old"));
  assert.equal(result.body.removedLines, 1);
});

test("project source diff: no changes -> unchanged", (t) => {
  const name = "test-diff-unchanged-" + Date.now();
  const { dir } = createTestProject(name, { "src/same.ts": ["Backend ENV.Workspace.TestFeature"] });

  setupGit(dir, { "src/same.ts": "function same() { return 'same'; }\n" });

  // No changes to source
  t.after(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  const result = loadSourceDiff(name, "alpha-1.0.000", "Backend ENV.Workspace.TestFeature");
  assert.equal(result.status, 200);
  assert.equal(result.body.aspectStatus, "unchanged");
  assert.equal(result.body.files.length, 0);
  assert.equal(result.body.addedLines, 0);
  assert.equal(result.body.removedLines, 0);
});
