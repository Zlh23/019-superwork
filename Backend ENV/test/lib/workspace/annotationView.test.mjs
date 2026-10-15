import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { mock } from "node:test";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const validationModule = require("../../../src/Workspace/validateWorkspaceDocs.cjs");
const projectDocuments = require("../../../src/ProjectDocuments/readProject.cjs");
const validateWorkspaceDocs = validationModule.validateWorkspaceDocs;
const commitSourceUpdate = projectDocuments.commitSourceUpdate;
let forcedValidation = null;
let forcedCommitResult = null;
let validationCalls = 0;
mock.method(validationModule, "validateWorkspaceDocs", (...args) => {
  validationCalls += 1;
  return forcedValidation || validateWorkspaceDocs(...args);
});
mock.method(projectDocuments, "commitSourceUpdate", (...args) => (
  forcedCommitResult || commitSourceUpdate(...args)
));
const { PROJECTS_ROOT } = await import("../../../src/Workspace/catalogRoot.ts");
const { readAnnotationView, selectAnnotationSolution } = await import("../../../src/Workspace/compileProject.ts");

const annotationBlock = `
\`\`\`workspace-annotations
version: 1
annotations:
  - key: review-a
    message: Review the anchored sentence.
    anchorText: Anchor sentence for review.
    kind: debug
    severity: suggestion
    placement: auto
    solutions:
      - id: fix-a
        title: Apply the fix
    selectedSolutionId: null
\`\`\`
`;

function fixture(t, { flow = "" } = {}) {
  const root = fs.mkdtempSync(path.join(PROJECTS_ROOT, "workspace-annotation-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const docsDir = path.join(root, "_docs");
  fs.mkdirSync(docsDir);
  const source = [
    "# Fixture Project",
    "",
    "<!-- workspace-annotation: review-a -->",
    "Anchor sentence for review.",
    annotationBlock.trimEnd(),
    flow,
    "",
  ].filter(Boolean).join("\n");
  fs.writeFileSync(path.join(docsDir, "__Project.md"), source, "utf8");
  return { name: path.basename(root), docsDir, sourcePath: path.join(docsDir, "__Project.md") };
}

function setFileRulesResult(t, result) {
  const prior = forcedValidation;
  forcedValidation = result;
  t.after(() => { forcedValidation = prior; });
}

function setCommitResult(t, result) {
  const prior = forcedCommitResult;
  forcedCommitResult = result;
  t.after(() => { forcedCommitResult = prior; });
}

test("readAnnotationView retains document targets when the source anchor has no Flow projection", (t) => {
  const project = fixture(t);
  const result = readAnnotationView(project.name);
  assert.equal(result.ok, true);
  assert.equal(typeof result.value.sourceRevision, "string");
  assert.equal(result.value.annotations.length, 1);
  assert.deepEqual(result.value.annotations[0].viewTargets, [
    { kind: "document", elementRef: "__Project.md" },
  ]);
  assert.equal(result.value.annotations[0].sourceMarker.anchorRange.endByte > result.value.annotations[0].sourceMarker.anchorRange.startByte, true);
});

test("readAnnotationView returns domain errors for invalid and missing projects", () => {
  assert.deepEqual(readAnnotationView("../escape"), {
    ok: false,
    kind: "invalid-project",
    diagnostics: ["非法项目名"],
  });
  assert.equal(readAnnotationView("missing-workspace-annotation-fixture").kind, "project-not-found");
});

test("selectAnnotationSolution rejects malformed requests and stale source revisions before validation", (t) => {
  const project = fixture(t);
  assert.equal(selectAnnotationSolution(null).kind, "invalid-request");
  const before = fs.readFileSync(project.sourcePath, "utf8");
  const result = selectAnnotationSolution({
    project: project.name,
    sourceRevision: "stale-revision",
    annotationKey: "review-a",
    solutionId: "fix-a",
  });
  assert.equal(result.kind, "conflict");
  assert.equal(typeof result.sourceRevision, "string");
  assert.equal(fs.readFileSync(project.sourcePath, "utf8"), before);
  assert.equal(validationCalls, 0);
});

test("selection validation errors leave source bytes unchanged", (t) => {
  const project = fixture(t);
  const view = readAnnotationView(project.name);
  const before = fs.readFileSync(project.sourcePath, "utf8");
  const result = selectAnnotationSolution({
    project: project.name,
    sourceRevision: view.value.sourceRevision,
    annotationKey: "missing-key",
    solutionId: "fix-a",
  });
  assert.equal(result.kind, "invalid-annotations");
  assert.equal(fs.readFileSync(project.sourcePath, "utf8"), before);
});

test("candidate FileRules errors prevent commit and preserve the original source", (t) => {
  const project = fixture(t);
  setFileRulesResult(t, { ok: false, errors: ["candidate documents are invalid"], warnings: [] });
  const view = readAnnotationView(project.name);
  const before = fs.readFileSync(project.sourcePath, "utf8");
  const callsBefore = validationCalls;
  const result = selectAnnotationSolution({
    project: project.name,
    sourceRevision: view.value.sourceRevision,
    annotationKey: "review-a",
    solutionId: "fix-a",
  });
  assert.equal(result.kind, "validation-error");
  assert.deepEqual(result.diagnostics, ["candidate documents are invalid"]);
  assert.equal(validationCalls, callsBefore + 1);
  assert.equal(fs.readFileSync(project.sourcePath, "utf8"), before);
});

test("candidate compile errors prevent commit and preserve the original source", (t) => {
  const project = fixture(t, { flow: "```controlled-flow\nproject: Fixture\nphase Legacy\n```" });
  const view = readAnnotationView(project.name);
  assert.equal(view.ok, true);
  assert.equal(view.value.annotations[0].viewTargets.length, 1);
  const before = fs.readFileSync(project.sourcePath, "utf8");
  const result = selectAnnotationSolution({
    project: project.name,
    sourceRevision: view.value.sourceRevision,
    annotationKey: "review-a",
    solutionId: "fix-a",
  });
  assert.equal(result.kind, "validation-error");
  assert.equal(fs.readFileSync(project.sourcePath, "utf8"), before);
});

test("valid selection atomically persists the choice and returns the committed revision", (t) => {
  const project = fixture(t);
  setFileRulesResult(t, { ok: true, errors: [], warnings: [] });
  const view = readAnnotationView(project.name);
  const result = selectAnnotationSolution({
    project: project.name,
    sourceRevision: view.value.sourceRevision,
    annotationKey: "review-a",
    solutionId: "fix-a",
  });
  assert.equal(result.ok, true);
  assert.notEqual(result.value.sourceRevision, view.value.sourceRevision);
  assert.equal(result.value.annotations[0].selectedSolutionId, "fix-a");
  const fresh = readAnnotationView(project.name);
  assert.equal(fresh.ok, true);
  assert.equal(fresh.value.sourceRevision, result.value.sourceRevision);
  assert.equal(fresh.value.annotations[0].selectedSolutionId, "fix-a");
});

test("ProjectDocuments write errors become a Workspace domain error without an HTTP status", (t) => {
  const project = fixture(t);
  setFileRulesResult(t, { ok: true, errors: [], warnings: [] });
  setCommitResult(t, { ok: false, kind: "write-error", diagnostics: ["simulated write failure"] });
  const view = readAnnotationView(project.name);
  const before = fs.readFileSync(project.sourcePath, "utf8");
  const result = selectAnnotationSolution({
    project: project.name,
    sourceRevision: view.value.sourceRevision,
    annotationKey: "review-a",
    solutionId: "fix-a",
  });
  assert.equal(result.kind, "write-error");
  assert.deepEqual(result.diagnostics, ["simulated write failure"]);
  assert.equal(fs.readFileSync(project.sourcePath, "utf8"), before);
});
