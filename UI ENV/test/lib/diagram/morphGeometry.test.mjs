import test from "node:test";
import assert from "node:assert/strict";
import { screenDeltaToLocal } from "../../../src/Diagram/morphGeometry.ts";

test("FLIP starts at the old screen position at reduced and enlarged SVG scales", () => {
  for (const scale of [0.25, 0.61, 1, 2]) {
    const old = { x: 500, y: 350 };
    const next = { x: 550, y: 390 };
    const delta = screenDeltaToLocal(old.x - next.x, old.y - next.y,
      { a: scale, b: 0, c: 0, d: scale });
    assert.equal(next.x + delta.dx * scale, old.x);
    assert.equal(next.y + delta.dy * scale, old.y);
  }
});

test("FLIP vector handles a transformed parent without adding its translation", () => {
  const matrix = { a: 0, b: 2, c: -0.5, d: 0 };
  const delta = screenDeltaToLocal(30, -20, matrix);
  assert.equal(matrix.a * delta.dx + matrix.c * delta.dy, 30);
  assert.equal(matrix.b * delta.dx + matrix.d * delta.dy, -20);
});
