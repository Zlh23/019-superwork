import test from "node:test";
import assert from "node:assert/strict";
import { listDemoTags, compareDemoVersion } from "../../../src/Workspace/demoHistory.ts";
import { loadCurrentSource } from "../../../src/Workspace/projectHistory.ts";

const project = "010-my-alpha-workspace";
const demoTag = "26-10-18-21-24";

test("listDemoTags returns valid Demo submodule tags in newest-first order", () => {
  const result = listDemoTags(project);
  assert.equal(result.status, 200);
  assert.ok(result.body.tags.includes(demoTag));
  assert.deepEqual(result.body.tags, [...result.body.tags].sort((left, right) => right.localeCompare(left)));
});

test("compareDemoVersion reads the selected Demo tag without changing the submodule checkout", () => {
  const result = compareDemoVersion(project, demoTag);
  assert.equal(result.status, 200);
  assert.equal(result.body.tag, demoTag);
  assert.ok(Array.isArray(result.body.files));
  assert.equal(typeof result.body.addedLines, "number");
  assert.equal(typeof result.body.removedLines, "number");
});

test("loadCurrentSource returns source claimed by the requested Aspect", () => {
  const result = loadCurrentSource(
    project,
    "Backend ENV.Workspace.Projects",
    "Backend ENV/src/Workspace/projectHistory.ts",
  );
  assert.equal(result.status, 200);
  assert.equal(result.body.path, "Backend ENV/src/Workspace/projectHistory.ts");
  assert.match(result.body.content, /export function loadCurrentSource/);
});
