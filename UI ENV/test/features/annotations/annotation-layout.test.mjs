import test from "node:test";
import assert from "node:assert/strict";
import {
  annotationEdgeEndpoints,
  expandBox,
  layoutAnnotationCards,
  roundedRectAnchorToward,
} from "@/Annotations/annotationLayout.ts";

const near = (actual, expected, epsilon = 1e-6) =>
  assert.ok(Math.abs(actual - expected) <= epsilon, `${actual} != ${expected}`);

function overlaps(a, b) {
  return Math.min(a.x + a.width, b.x + b.width) > Math.max(a.x, b.x) &&
    Math.min(a.y + a.height, b.y + b.height) > Math.max(a.y, b.y);
}

test("U-19 layout keeps cards within bounds and avoids card overlap", () => {
  const bounds = { x: 8, y: 40, width: 980, height: 650 };
  const layouts = layoutAnnotationCards([
    { id: "a", target: { x: 420, y: 240, width: 80, height: 30 }, placement: "right" },
    { id: "b", target: { x: 425, y: 250, width: 80, height: 30 }, placement: "right" },
    { id: "c", target: { x: 430, y: 260, width: 80, height: 30 }, placement: "right" },
  ], bounds);

  assert.equal(layouts.length, 3);
  for (const card of layouts) {
    assert.ok(card.x >= bounds.x && card.y >= bounds.y);
    assert.ok(card.x + card.width <= bounds.x + bounds.width);
    assert.ok(card.y + card.height <= bounds.y + bounds.height);
  }
  for (let left = 0; left < layouts.length; left += 1) {
    for (let right = left + 1; right < layouts.length; right += 1) {
      assert.equal(overlaps(layouts[left], layouts[right]), false);
    }
  }
});

test("U-19 manual offsets take precedence over automatic card placement", () => {
  const layouts = layoutAnnotationCards([
    { id: "auto", target: { x: 300, y: 220, width: 80, height: 30 }, placement: "right" },
    { id: "manual", target: { x: 300, y: 220, width: 80, height: 30 }, placement: "right", manualOffset: { x: 100, y: -40 } },
  ], { x: 8, y: 40, width: 900, height: 600 });
  const manual = layouts.find((item) => item.id === "manual");
  const automatic = layouts.find((item) => item.id === "auto");

  assert.ok(manual && automatic);
  assert.equal(overlaps(manual, automatic), false);
  near(manual.x, 300 + 40 + 100);
  near(manual.y, 220 + 15 - 40);
});

test("U-19 layout uses measured card dimensions", () => {
  const layouts = layoutAnnotationCards([
    { id: "long", target: { x: 360, y: 220, width: 80, height: 30 }, placement: "right", cardSize: { width: 268, height: 212 } },
    { id: "short", target: { x: 365, y: 225, width: 80, height: 30 }, placement: "right", cardSize: { width: 268, height: 92 } },
  ], { x: 8, y: 40, width: 900, height: 620 });

  assert.equal(layouts.find((item) => item.id === "long")?.height, 212);
  assert.equal(layouts.find((item) => item.id === "short")?.height, 92);
  assert.equal(overlaps(layouts[0], layouts[1]), false);
});

test("U-19 straight connector endpoints meet the nearest rectangle edges", () => {
  const card = { x: 10, y: 20, width: 100, height: 60 };
  const target = { x: 210, y: 50, width: 40, height: 80 };
  const { from, to } = annotationEdgeEndpoints(card, target);

  assert.deepEqual(from, roundedRectAnchorToward(card, 0, { x: 230, y: 90 }));
  assert.deepEqual(to, roundedRectAnchorToward(target, 0, { x: 60, y: 50 }));
  near(from.point.x, 110);
  near(to.point.x, 210);
  assert.notDeepEqual(from.point, { x: 60, y: 50 });
  assert.notDeepEqual(to.point, { x: 230, y: 50 });
});

test("U-19 diagonal and coincident connector endpoints remain finite and on boundaries", () => {
  const diagonal = annotationEdgeEndpoints(
    { x: 0, y: 0, width: 100, height: 100 },
    { x: 150, y: 200, width: 80, height: 40 },
  );
  near(diagonal.from.point.y, 100);
  near(diagonal.to.point.y, 200);
  for (const anchor of Object.values(diagonal)) {
    assert.equal(Number.isFinite(anchor.point.x) && Number.isFinite(anchor.point.y), true);
    near(Math.hypot(anchor.normal.x, anchor.normal.y), 1);
  }

  const coincident = annotationEdgeEndpoints(
    { x: 0, y: 0, width: 100, height: 100 },
    { x: 25, y: 25, width: 50, height: 50 },
  );
  near(coincident.from.point.x, 100);
  near(coincident.from.point.y, 50);
  near(coincident.to.point.x, 25);
  near(coincident.to.point.y, 50);
});

test("U-19 connector ends on the expanded highlight box", () => {
  const card = { x: 0, y: 20, width: 80, height: 40 };
  const target = { x: 200, y: 20, width: 60, height: 40 };
  const highlight = expandBox(target, 4);
  const { to } = annotationEdgeEndpoints(card, highlight);

  near(to.point.x, 196);
  near(to.point.y, 40);
  assert.notEqual(to.point.x, target.x);
});

test("U-19 rounded corner anchors use the circular arc and radial normal", () => {
  const anchor = roundedRectAnchorToward(
    { x: 100, y: 100, width: 100, height: 60 },
    10,
    { x: 260, y: 70 },
  );
  const cornerCenter = { x: 190, y: 110 };
  near(Math.hypot(anchor.point.x - cornerCenter.x, anchor.point.y - cornerCenter.y), 10, 1e-5);
  const radialLength = Math.hypot(anchor.point.x - cornerCenter.x, anchor.point.y - cornerCenter.y);
  near(anchor.normal.x, (anchor.point.x - cornerCenter.x) / radialLength, 1e-5);
  near(anchor.normal.y, (anchor.point.y - cornerCenter.y) / radialLength, 1e-5);
  assert.notEqual(Math.abs(anchor.normal.x), 1);
  assert.notEqual(Math.abs(anchor.normal.y), 1);
});
