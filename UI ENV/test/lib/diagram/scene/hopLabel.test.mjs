import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import fs from "node:fs";

const HERE = path.dirname(fileURLToPath(import.meta.url));

// primitives.ts 经 strip-types 直接测纯函数
const {
  splitHopLabel,
} = await import("../../../../src/Diagram/scene/render/primitives.ts");


test("splitHopLabel：载荷 / Port · event", () => {
  const s = splitHopLabel("«Snapshot» / Http · event Http.In");
  assert.equal(s?.payload, "«Snapshot»");
  assert.equal(s?.port, "Http");
  assert.equal(s?.event, "Http.In");
});

test("跨 Environment hop 不渲染边界圆圈", () => {
  const source = fs.readFileSync(
    path.join(HERE, "../../../../src/Diagram/scene/render/layers/calls.ts"),
    "utf8",
  );
  assert.doesNotMatch(source, /appendChild\(port\(/);
});
