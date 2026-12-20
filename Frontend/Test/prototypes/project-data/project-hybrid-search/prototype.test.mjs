import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";

test("Feature prototype has a dedicated test directory and recorded experiment contract", async () => {
  const root = path.resolve("..");
  const feature = JSON.parse(await readFile(path.join(root, ".Superwork/domains/project-data.json"), "utf8"))
    .features.find(item => item.id === "project-hybrid-search");
  assert.ok(feature?.prototype, "Feature prototype instructions must be recorded");
  assert.match(feature.prototype, /关键词/u);
  assert.match(feature.prototype, /语义/u);
  assert.match(feature.prototype, /失败/u);
});
