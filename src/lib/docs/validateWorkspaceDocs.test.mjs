import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { validateWorkspaceDocs } = require("./validateWorkspaceDocs.cjs");

const docsDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../../T004/docs",
);

test("T004 validateWorkspaceDocs：无硬错误", () => {
  const r = validateWorkspaceDocs(docsDir);
  assert.equal(r.ok, true, r.errors.join("\n"));
  assert.ok(Array.isArray(r.warnings));
});
