import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
import { PROJECTS_ROOT } from "../../../src/Workspace/catalogRoot.ts";
import { listProjectTags, loadProjectAtTag } from "../../../src/Workspace/projectHistory.ts";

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
