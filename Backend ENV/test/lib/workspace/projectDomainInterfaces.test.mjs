import test from "node:test";
import assert from "node:assert/strict";
import { loadCurrentSource } from "../../../src/Workspace/projectHistory.ts";

const project = "010-my-alpha-workspace";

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
