import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { mock } from "node:test";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { loadProjectSourceModel } = require("../../../src/ProjectDocuments/loadProjectSource.cjs");
const projectDocuments = require("../../../src/ProjectDocuments/readProject.cjs");
const {
  collectCompilationFiles,
  computeSourceRevision,
  parseSourceAnnotations,
  prepareAnnotationSelectionWrite,
  commitSourceUpdate,
  scanFences,
} = require("../../../src/ProjectDocuments/sourceAnnotations.cjs");

test("ProjectDocuments public entry exposes only the declared source selection operations", () => {
  assert.equal(typeof projectDocuments.readProject, "function");
  assert.equal(typeof projectDocuments.prepareAnnotationSelectionWrite, "function");
  assert.equal(typeof projectDocuments.commitSourceUpdate, "function");
  assert.deepEqual(Object.keys(projectDocuments).sort(), [
    "commitSourceUpdate",
    "prepareAnnotationSelectionWrite",
    "readProject",
  ]);
});

const yamlBlock = `\`\`\`workspace-annotations
version: 1
annotations:
  - key: a
    message: 保存失败时返回错误。
    anchorText: 保存失败时旧集合保持不变。
    kind: debug
    severity: suggestion
    placement: auto
    solutions:
      - id: fix-a
        title: 修复错误
    selectedSolutionId: null
  - key: b
    message: 请求应包含身份。
    anchorText: 请求携带身份。
    kind: debug
    severity: note
    placement: auto
    solutions: []
    selectedSolutionId: null
\`\`\`\n`;

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "source-write-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const project = [
    "# Fixture",
    "<!-- workspace-annotation: a -->",
    "保存失败时旧集合保持不变。",
    "<!-- workspace-annotation: b -->",
    "请求携带身份。",
    yamlBlock.trimEnd(),
    "```controlled-flow",
    "project: Fixture",
    "stage Start",
    "```",
    "",
  ].join("\n");
  fs.writeFileSync(path.join(root, "__Project.md"), project, "utf8");
  return root;
}

function modelFor(root) {
  const assembled = loadProjectSourceModel(root);
  const files = collectCompilationFiles(root);
  const parsed = parseSourceAnnotations(root, files);
  return {
    ...assembled,
    sourceRoot: root,
    sourceRevision: computeSourceRevision(files),
    ...parsed,
  };
}

test("candidate updates one selection and preserves all other source facts", (t) => {
  const root = fixture(t);
  const model = modelFor(root);
  const before = fs.readFileSync(path.join(root, "__Project.md"), "utf8");
  const candidate = prepareAnnotationSelectionWrite(model, "a", "fix-a");

  assert.equal(candidate.expectedSourceRevision, model.sourceRevision);
  assert.notEqual(candidate.nextSourceRevision, candidate.expectedSourceRevision);
  assert.equal(candidate.source, model.source);
  assert.deepEqual(candidate.sourceMap, model.sourceMap);
  assert.equal(model.sourceAnnotations.find((item) => item.key === "a").record.selectedSolutionId, null, "preparing does not mutate the current model");
  assert.equal(candidate.sourceAnnotations.find((item) => item.key === "a").record.selectedSolutionId, "fix-a");
  assert.equal(candidate.sourceAnnotations.find((item) => item.key === "b").record.selectedSolutionId, null);

  const after = candidate.replacementContents;
  const beforeRange = scanFences(before).functionalFences[0];
  const afterRange = scanFences(after).functionalFences[0];
  assert.equal(before.slice(0, beforeRange[0]), after.slice(0, afterRange[0]), "marker, anchor, and surrounding prefix are unchanged");
  assert.equal(before.slice(beforeRange[1]), after.slice(afterRange[1]), "all text after storage block is unchanged");
  assert.throws(() => prepareAnnotationSelectionWrite({ ...model, sourceAnnotationDiagnostics: ["__Project.md：YAML 错误"] }, "a", "fix-a"), /__Project.md：YAML 错误/);
  assert.throws(() => prepareAnnotationSelectionWrite(model, "missing", null), /必须唯一存在/);
});

test("commit rejects stale or forged candidates without overwriting project files", (t) => {
  const root = fixture(t);
  const candidate = prepareAnnotationSelectionWrite(modelFor(root), "a", "fix-a");
  const projectPath = path.join(root, "__Project.md");
  fs.appendFileSync(projectPath, "\nexternal edit\n", "utf8");
  const externalText = fs.readFileSync(projectPath, "utf8");
  const stale = commitSourceUpdate(root, candidate);
  assert.equal(stale.ok, false);
  assert.equal(stale.kind, "conflict");
  assert.equal(fs.readFileSync(projectPath, "utf8"), externalText);

  const forged = { ...candidate, sourceFile: "../outside.md" };
  const invalid = commitSourceUpdate(root, forged);
  assert.equal(invalid.ok, false);
  assert.equal(invalid.kind, "invalid-candidate");
  assert.equal(fs.existsSync(path.resolve(root, "../outside.md")), false);

  const otherRoot = fixture(t);
  const wrongRoot = commitSourceUpdate(otherRoot, candidate);
  assert.equal(wrongRoot.ok, false);
  assert.equal(wrongRoot.kind, "invalid-candidate");
});

test("commit atomically replaces one file and reports the rereadable new sourceRevision", (t) => {
  const root = fixture(t);
  const candidate = prepareAnnotationSelectionWrite(modelFor(root), "a", "fix-a");
  const result = commitSourceUpdate(root, candidate);
  assert.deepEqual(result, { ok: true, sourceRevision: candidate.nextSourceRevision });
  const files = collectCompilationFiles(root);
  assert.equal(computeSourceRevision(files), candidate.nextSourceRevision);
  const parsed = parseSourceAnnotations(root, files);
  assert.deepEqual(parsed.sourceAnnotationDiagnostics, []);
  assert.equal(parsed.sourceAnnotations.find((item) => item.key === "a").record.selectedSolutionId, "fix-a");
  assert.equal(parsed.sourceAnnotations.find((item) => item.key === "b").record.selectedSolutionId, null);
});

test("write failure cleans its temporary file and leaves the original source unchanged", (t) => {
  const root = fixture(t);
  const candidate = prepareAnnotationSelectionWrite(modelFor(root), "a", "fix-a");
  const projectPath = path.join(root, "__Project.md");
  const original = fs.readFileSync(projectPath, "utf8");
  const rename = mock.method(fs, "renameSync", () => { throw new Error("simulated rename failure"); });
  t.after(() => rename.mock.restore());

  const result = commitSourceUpdate(root, candidate);
  assert.equal(result.ok, false);
  assert.equal(result.kind, "write-error");
  assert.equal(fs.readFileSync(projectPath, "utf8"), original);
  assert.deepEqual(fs.readdirSync(root).filter((name) => name.endsWith(".tmp")), []);
});
