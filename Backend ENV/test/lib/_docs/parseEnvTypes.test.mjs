import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { parseEnvTypesMarkdown } = require("../../../src/ProjectDocuments/parseEnvTypes.cjs");

test("parseEnvTypesMarkdown 按 ## Name 切段", () => {
  const types = parseEnvTypesMarkdown(
    `# Types

前言忽略。

## Cell

格子。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| \`x\` | number | 列 |

## Profile

档案。
`,
    "Web UI ENV",
  );
  assert.deepEqual(Object.keys(types), ["Cell", "Profile"]);
  assert.match(types.Cell.markdown, /^## Cell\n/);
  assert.match(types.Cell.markdown, /\| 字段 \|/);
  assert.match(types.Profile.markdown, /档案/);
  assert.equal(types.Cell.envName, "Web UI ENV");
});
