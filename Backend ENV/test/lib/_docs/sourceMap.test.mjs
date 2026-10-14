import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { loadProjectSource, loadProjectSourceModel } = require("../../../src/ProjectDocuments/loadProjectSource.cjs");

function writeFixture(t, files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "source-map-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const [rel, text] of Object.entries(files)) {
    const full = path.join(root, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, text, "utf8");
  }
  return root;
}

function docs() {
  return {
    "__Project.md": [
      "# Source Map Fixture",
      "```controlled-flow",
      "project: Fixture",
      "import bridge Api [[_Bridge/API.md]]",
      "declare environment Backend ENV",
      "stage Start",
      "  in Handler.run",
      "```",
      "",
    ].join("\n"),
    "_Bridge/API.md": [
      "# API",
      "```controlled-flow",
      "bridge Api",
      "  out Request",
      "```",
    ].join("\n"),
    "_Backend-ENV/_Backend-ENV.md": [
      "# Backend",
      "```controlled-flow",
      "environment Backend ENV",
      "domain Handler",
      "  run()",
      "```",
    ].join("\n"),
    "_Backend-ENV/Handler/handler.md": [
      "# Handler implementation",
      "## Pseudocode",
      "```pseudo",
      "run()",
      "  $ 保留工作",
      "```",
    ].join("\n"),
  };
}

test("source map maps identical UTF-8 text in Bridge, Environment, Project, and Domain pseudo source", (t) => {
  const root = writeFixture(t, docs());
  const model = loadProjectSourceModel(root);
  assert.equal(model.source, loadProjectSource(root), "legacy string assembly remains identical");

  const required = ["_Bridge/API.md", "_Backend-ENV/_Backend-ENV.md", "__Project.md", "_Backend-ENV/Handler/handler.md"];
  for (const rel of required) assert.ok(model.sourceMap.some((segment) => segment.sourceFile === rel), `missing source map for ${rel}`);

  const sourceBytes = new Map(required.map((rel) => [rel, fs.readFileSync(path.join(root, rel))]));
  const compiledBytes = Buffer.from(model.source, "utf8");
  for (const segment of model.sourceMap) {
    const sourceSlice = sourceBytes.get(segment.sourceFile).subarray(segment.sourceRange.startByte, segment.sourceRange.endByte);
    const compiledSlice = compiledBytes.subarray(segment.compiledRange.startByte, segment.compiledRange.endByte);
    assert.ok(sourceSlice.equals(compiledSlice), `${segment.sourceFile} source bytes differ from compiled bytes`);
    assert.equal(segment.sourceRange.endByte - segment.sourceRange.startByte, segment.compiledRange.endByte - segment.compiledRange.startByte);
  }

  const domainSegments = model.sourceMap.filter((segment) => segment.sourceFile === "_Backend-ENV/Handler/handler.md");
  assert.ok(domainSegments.some((segment) => compiledBytes.subarray(segment.compiledRange.startByte, segment.compiledRange.endByte).toString("utf8") === "$ 保留工作"));
  assert.ok(!domainSegments.some((segment) => compiledBytes.subarray(segment.compiledRange.startByte, segment.compiledRange.endByte).toString("utf8") === "domain Handler"), "generated Domain headings must not get a Domain pseudo source mapping");
  assert.ok(!model.source.includes("```pseudo"));
});
