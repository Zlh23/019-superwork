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
const ALPHA_TAG = "alpha-1.1.060";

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
  assert.equal(result.body.projectVersionLabel, "Alpha 1.1");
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

test("project source diff: loadSourceDiff returns aspect status", () => {
  // Use a real aspect from the project to test the API
  const result = loadSourceDiff(MAIN_PROJECT, ALPHA_TAG, "Backend ENV.Workspace.Project Discovery");
  assert.equal(result.status, 200);
  assert.equal(result.body.tag, ALPHA_TAG);
  assert.equal(result.body.aspect, "Backend ENV.Workspace.Project Discovery");
  assert.ok(["added", "removed", "modified", "unchanged"].includes(result.body.aspectStatus));
  assert.ok(Array.isArray(result.body.files));
});

test("project source diff: loadSourceDiff rejects invalid inputs", () => {
  assert.equal(loadSourceDiff("", "alpha-1.1.060", "aspect").status, 400);
  assert.equal(loadSourceDiff(MAIN_PROJECT, "", "aspect").status, 400);
  assert.equal(loadSourceDiff(MAIN_PROJECT, "alpha-1.1.060", "").status, 400);
  assert.equal(loadSourceDiff(MAIN_PROJECT, "refs/tags/alpha-1.1.060", "aspect").status, 400);
});

// Focused tests for aspect-level source diff semantics using a temp project
test("project source diff: content changed but same paths -> modified", (t) => {
  const name = "test-diff-modified-" + Date.now();
  const dir = path.join(PROJECTS_ROOT, name);
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(path.join(dir, ".Alpha_Workspace"), { recursive: true });

  // Create project.json with aspect and source file
  const project = {
    schemaVersion: 3, name, versionLabel: "test", summaryMarkdown: "Test",
    sourceOwnership: { "src/feature.ts": ["Backend ENV.Workspace.TestFeature"] },
    environments: [{
      name: "Backend ENV", parts: { domains: [{
        name: "Workspace", documents: [{
          aspect: "TestFeature", resolvedImplementationFiles: ["src/feature.ts"]
        }]
      }] }
    }]
  };
  fs.writeFileSync(path.join(dir, ".Alpha_Workspace", "project.json"), JSON.stringify(project));

  // Create source file
  fs.mkdirSync(path.join(dir, "src"), { recursive: true });
  fs.writeFileSync(path.join(dir, "src", "feature.ts"), "function hello() { return 'original'; }\n");

  // Initialize git, commit, tag
  execSync(`git init`, { cwd: dir });
  execSync(`git config user.email "test@test.com"`);
  execSync(`git config user.name "Test"`);
  execSync(`git add .`);
  execSync(`git commit -m "initial"`);
  execSync(`git tag alpha-1.0.000`);

  // Modify content (same path)
  fs.writeFileSync(path.join(dir, "src", "feature.ts"), "function hello() { return 'modified'; }\n");

  t.after(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  const result = loadSourceDiff(name, "alpha-1.0.000", "Backend ENV.Workspace.TestFeature");
  assert.equal(result.status, 200);
  assert.equal(result.body.aspectStatus, "modified");
  assert.ok(result.body.files.length >= 1);
  assert.equal(result.body.files[0].path, "src/feature.ts");
  assert.ok(result.body.files[0].patch.includes("'modified'"));
  assert.ok(result.body.files[0].patch.includes("'original'"));
});

test("project source diff: file renamed but same content -> modified (not added+removed)", (t) => {
  const name = "test-diff-rename-" + Date.now();
  const dir = path.join(PROJECTS_ROOT, name);
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(path.join(dir, ".Alpha_Workspace"), { recursive: true });

  const project = {
    schemaVersion: 3, name, versionLabel: "test", summaryMarkdown: "Test",
    sourceOwnership: { "src/feature.ts": ["Backend ENV.Workspace.TestFeature"] },
    environments: [{
      name: "Backend ENV", parts: { domains: [{
        name: "Workspace", documents: [{
          aspect: "TestFeature", resolvedImplementationFiles: ["src/feature.ts"]
        }]
      }] }
    }]
  };
  fs.writeFileSync(path.join(dir, ".Alpha_Workspace", "project.json"), JSON.stringify(project));

  fs.mkdirSync(path.join(dir, "src"), { recursive: true });
  fs.writeFileSync(path.join(dir, "src", "feature.ts"), "function hello() { return 'same'; }\n");

  execSync(`git init`, { cwd: dir });
  execSync(`git config user.email "test@test.com"`);
  execSync(`git config user.name "Test"`);
  execSync(`git add .`);
  execSync(`git commit -m "initial"`);
  execSync(`git tag alpha-1.0.000`);

  // Rename file (same content)
  fs.unlinkSync(path.join(dir, "src", "feature.ts"));
  fs.writeFileSync(path.join(dir, "src", "renamed.ts"), "function hello() { return 'same'; }\n");

  // Update project.json to point to new file
  project.sourceOwnership = { "src/renamed.ts": ["Backend ENV.Workspace.TestFeature"] };
  project.environments[0].parts.domains[0].documents[0].resolvedImplementationFiles = ["src/renamed.ts"];
  fs.writeFileSync(path.join(dir, ".Alpha_Workspace", "project.json"), JSON.stringify(project));

  t.after(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  const result = loadSourceDiff(name, "alpha-1.0.000", "Backend ENV.Workspace.TestFeature");
  assert.equal(result.status, 200);
  // Aspect-level: content is the same, just path changed -> modified (not added+removed)
  assert.equal(result.body.aspectStatus, "modified");
  // But individual files show added/removed for display
  const added = result.body.files.find(f => f.status === "added");
  const removed = result.body.files.find(f => f.status === "removed");
  assert.ok(added, "renamed file should appear as added");
  assert.ok(removed, "old file should appear as removed");
});

test("project source diff: file split into two -> modified (not removed+2 added)", (t) => {
  const name = "test-diff-split-" + Date.now();
  const dir = path.join(PROJECTS_ROOT, name);
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(path.join(dir, ".Alpha_Workspace"), { recursive: true });

  const project = {
    schemaVersion: 3, name, versionLabel: "test", summaryMarkdown: "Test",
    sourceOwnership: { "src/combined.ts": ["Backend ENV.Workspace.TestFeature"] },
    environments: [{
      name: "Backend ENV", parts: { domains: [{
        name: "Workspace", documents: [{
          aspect: "TestFeature", resolvedImplementationFiles: ["src/combined.ts"]
        }]
      }] }
    }]
  };
  fs.writeFileSync(path.join(dir, ".Alpha_Workspace", "project.json"), JSON.stringify(project));

  fs.mkdirSync(path.join(dir, "src"), { recursive: true });
  fs.writeFileSync(path.join(dir, "src", "combined.ts"), "function partA() { return 'A'; }\nfunction partB() { return 'B'; }\n");

  execSync(`git init`, { cwd: dir });
  execSync(`git config user.email "test@test.com"`);
  execSync(`git config user.name "Test"`);
  execSync(`git add .`);
  execSync(`git commit -m "initial"`);
  execSync(`git tag alpha-1.0.000`);

  // Split into two files
  fs.unlinkSync(path.join(dir, "src", "combined.ts"));
  fs.writeFileSync(path.join(dir, "src", "partA.ts"), "function partA() { return 'A'; }\n");
  fs.writeFileSync(path.join(dir, "src", "partB.ts"), "function partB() { return 'B'; }\n");

  project.sourceOwnership = {
    "src/partA.ts": ["Backend ENV.Workspace.TestFeature"],
    "src/partB.ts": ["Backend ENV.Workspace.TestFeature"]
  };
  project.environments[0].parts.domains[0].documents[0].resolvedImplementationFiles = ["src/partA.ts", "src/partB.ts"];
  fs.writeFileSync(path.join(dir, ".Alpha_Workspace", "project.json"), JSON.stringify(project));

  t.after(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  const result = loadSourceDiff(name, "alpha-1.0.000", "Backend ENV.Workspace.TestFeature");
  assert.equal(result.status, 200);
  // Aspect-level: content is same, just split -> modified
  assert.equal(result.body.aspectStatus, "modified");
  // Individual files show split
  assert.ok(result.body.files.some(f => f.path === "src/partA.ts" && f.status === "added"));
  assert.ok(result.body.files.some(f => f.path === "src/partB.ts" && f.status === "added"));
  assert.ok(result.body.files.some(f => f.path === "src/combined.ts" && f.status === "removed"));
});

test("project source diff: aspect exists only in current -> added", (t) => {
  const name = "test-diff-added-" + Date.now();
  const dir = path.join(PROJECTS_ROOT, name);
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(path.join(dir, ".Alpha_Workspace"), { recursive: true });

  // Tag version has no files for this aspect
  const project = {
    schemaVersion: 3, name, versionLabel: "test", summaryMarkdown: "Test",
    sourceOwnership: {},
    environments: [{
      name: "Backend ENV", parts: { domains: [{
        name: "Workspace", documents: [{
          aspect: "TestFeature", resolvedImplementationFiles: []
        }]
      }] }
    }]
  };
  fs.writeFileSync(path.join(dir, ".Alpha_Workspace", "project.json"), JSON.stringify(project));

  execSync(`git init`, { cwd: dir });
  execSync(`git config user.email "test@test.com"`);
  execSync(`git config user.name "Test"`);
  execSync(`git add .`);
  execSync(`git commit -m "initial"`);
  execSync(`git tag alpha-1.0.000`);

  // Current version adds files for the aspect
  fs.mkdirSync(path.join(dir, "src"), { recursive: true });
  fs.writeFileSync(path.join(dir, "src", "new.ts"), "function new() { return 'new'; }\n");

  project.sourceOwnership = { "src/new.ts": ["Backend ENV.Workspace.TestFeature"] };
  project.environments[0].parts.domains[0].documents[0].resolvedImplementationFiles = ["src/new.ts"];
  fs.writeFileSync(path.join(dir, ".Alpha_Workspace", "project.json"), JSON.stringify(project));

  t.after(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  const result = loadSourceDiff(name, "alpha-1.0.000", "Backend ENV.Workspace.TestFeature");
  assert.equal(result.status, 200);
  assert.equal(result.body.aspectStatus, "added");
});

test("project source diff: aspect exists only in tag -> removed", (t) => {
  const name = "test-diff-removed-" + Date.now();
  const dir = path.join(PROJECTS_ROOT, name);
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(path.join(dir, ".Alpha_Workspace"), { recursive: true });

  // Tag version has files
  const project = {
    schemaVersion: 3, name, versionLabel: "test", summaryMarkdown: "Test",
    sourceOwnership: { "src/old.ts": ["Backend ENV.Workspace.TestFeature"] },
    environments: [{
      name: "Backend ENV", parts: { domains: [{
        name: "Workspace", documents: [{
          aspect: "TestFeature", resolvedImplementationFiles: ["src/old.ts"]
        }]
      }] }
    }]
  };
  fs.writeFileSync(path.join(dir, ".Alpha_Workspace", "project.json"), JSON.stringify(project));

  fs.mkdirSync(path.join(dir, "src"), { recursive: true });
  fs.writeFileSync(path.join(dir, "src", "old.ts"), "function old() { return 'old'; }\n");

  execSync(`git init`, { cwd: dir });
  execSync(`git config user.email "test@test.com"`);
  execSync(`git config user.name "Test"`);
  execSync(`git add .`);
  execSync(`git commit -m "initial"`);
  execSync(`git tag alpha-1.0.000`);

  // Current version removes files
  fs.unlinkSync(path.join(dir, "src", "old.ts"));

  project.sourceOwnership = {};
  project.environments[0].parts.domains[0].documents[0].resolvedImplementationFiles = [];
  fs.writeFileSync(path.join(dir, ".Alpha_Workspace", "project.json"), JSON.stringify(project));

  t.after(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  const result = loadSourceDiff(name, "alpha-1.0.000", "Backend ENV.Workspace.TestFeature");
  assert.equal(result.status, 200);
  assert.equal(result.body.aspectStatus, "removed");
});

test("project source diff: no changes -> unchanged", (t) => {
  const name = "test-diff-unchanged-" + Date.now();
  const dir = path.join(PROJECTS_ROOT, name);
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(path.join(dir, ".Alpha_Workspace"), { recursive: true });

  const project = {
    schemaVersion: 3, name, versionLabel: "test", summaryMarkdown: "Test",
    sourceOwnership: { "src/same.ts": ["Backend ENV.Workspace.TestFeature"] },
    environments: [{
      name: "Backend ENV", parts: { domains: [{
        name: "Workspace", documents: [{
          aspect: "TestFeature", resolvedImplementationFiles: ["src/same.ts"]
        }]
      }] }
    }]
  };
  fs.writeFileSync(path.join(dir, ".Alpha_Workspace", "project.json"), JSON.stringify(project));

  fs.mkdirSync(path.join(dir, "src"), { recursive: true });
  fs.writeFileSync(path.join(dir, "src", "same.ts"), "function same() { return 'same'; }\n");

  execSync(`git init`, { cwd: dir });
  execSync(`git config user.email "test@test.com"`);
  execSync(`git config user.name "Test"`);
  execSync(`git add .`);
  execSync(`git commit -m "initial"`);
  execSync(`git tag alpha-1.0.000`);

  // No changes to source
  t.after(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  const result = loadSourceDiff(name, "alpha-1.0.000", "Backend ENV.Workspace.TestFeature");
  assert.equal(result.status, 200);
  assert.equal(result.body.aspectStatus, "unchanged");
  assert.equal(result.body.files.length, 0);
});
