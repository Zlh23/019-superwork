import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { sortEnvsForSequence, envVisualRank } = require("../../../../src/Compiler/flow/internal/envVisualOrder.cjs");

test("env 阅读序：UI → Backend → Agent", () => {
  const sorted = sortEnvsForSequence([
    { name: "Agent ENV", modules: ["Agent"] },
    { name: "Backend ENV", modules: ["Compiler"] },
    { name: "UI ENV", modules: ["Layout"] },
  ]);
  assert.deepEqual(
    sorted.map((env) => env.name),
    ["UI ENV", "Backend ENV", "Agent ENV"],
  );
});

test("envVisualRank：族内关键字", () => {
  assert.ok(envVisualRank("Web UI ENV") < envVisualRank("Game Backend ENV"));
  assert.ok(envVisualRank("Game Backend ENV") < envVisualRank("Agent ENV"));
});
