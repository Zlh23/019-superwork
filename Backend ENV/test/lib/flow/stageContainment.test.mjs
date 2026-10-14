import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const Flow = require("../../../src/Compiler/flow.cjs");
const source = (declarations) => "```controlled-flow\nproject: Directory\n" + declarations + "\n```";

test("Stage containment supports arbitrary names, three levels and forward parent declarations", () => {
  const ir = Flow.parseFlow(source("stage Inspect parent Work\nstage Work parent Session\nstage Session\nstage Close"));
  assert.deepEqual(ir.stages, ["Inspect", "Work", "Session", "Close"]);
  assert.deepEqual(ir.stageParents, { Inspect: "Work", Work: "Session" });
  assert.equal(Flow.validatePlanIR(ir).ok, true);
});

test("Stage containment rejects a missing parent, duplicate names and cycles", () => {
  for (const declarations of ["stage A parent Missing", "stage A\nstage A", "stage A parent A", "stage A parent B\nstage B parent A"]) {
    const result = Flow.validatePlanIR(Flow.parseFlow(source(declarations)));
    assert.equal(result.ok, false, declarations);
    assert.ok(result.errors.some(error => /父 Stage|重复 Stage|包含关系/.test(error)));
  }
});

test("Adding containment preserves original Stage inputs, expanded calls and tab identities", () => {
  const load = require("../../../src/ProjectDocuments/loadProjectSource.cjs").loadProjectSource;
  const current = load("./_docs");
  const flat = current.replace(/stage (Plan|Build) parent Update/g, "stage $1").replace(/"parent":"Update"/g, '"parent":""');
  const before = Flow.parseFlow(flat);
  const after = Flow.parseFlow(current);
  assert.deepEqual(after.tabGroups, before.tabGroups);
  const withoutSourceRanges = value => {
    if (Array.isArray(value)) return value.map(withoutSourceRanges);
    if (!value || typeof value !== "object") return value;
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => key !== "sourceRange")
        .map(([key, item]) => [key, withoutSourceRanges(item)]),
    );
  };
  const shape = blocks => withoutSourceRanges(blocks.map(({parent, ...block}) => block))
    .sort((a,b) => a.label.localeCompare(b.label));
  assert.deepEqual(shape(after.blocks), shape(before.blocks));
  assert.deepEqual(after.stageParents, { Plan: "Update", Build: "Update" });
});
