import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { routeOverlayCurve, routeOverlayCurvePlan, samplePath, pathToSegmentObstacles } from "../../../src/Diagram/overlayRouter.ts";

const near = (actual, expected, epsilon = 1e-6) => assert.ok(Math.abs(actual - expected) <= epsilon, `${actual} != ${expected}`);

describe("routeOverlayCurve", () => {
  it("keeps the route cubic and selects a corridor around a blocking node", () => {
    const d = routeOverlayCurve(
      { x: 0, y: 50 },
      { x: 200, y: 50 },
      [{ x: 80, y: 20, width: 40, height: 60 }],
    );
    assert.match(d, /^M 0 50 C /);
    assert.ok((d.match(/ C /g) || []).length >= 2, d);
    assert.doesNotMatch(d, /\bL\b|\bQ\b/);
  });

  it("uses one cubic when the direct curve is clear", () => {
    const d = routeOverlayCurve(
      { x: 0, y: 10 },
      { x: 100, y: 20 },
      [{ x: 30, y: 80, width: 20, height: 20 }],
    );
    assert.equal((d.match(/ C /g) || []).length, 1);
    assert.notEqual(d, "M 0 10 C 38 10, 62 20, 100 20");
  });

  it("keeps a right-facing first tangent for pseudo-code connectors", () => {
    const d = routeOverlayCurve(
      { x: 50, y: 50 },
      { x: 180, y: 90 },
      [{ x: 80, y: 35, width: 45, height: 65 }],
      { fromDirection: "right" },
    );
    const controlX = Number(d.match(/^M \S+ \S+ C ([^ ]+)/)?.[1]);
    const controlY = Number(d.match(/^M \S+ \S+ C [^ ]+ ([^,]+)/)?.[1]);
    assert.ok(controlX > 50, d);
    assert.equal(controlY, 50, d);
  });

  it("keeps every routed curve inside the supplied page bounds", () => {
    const d = routeOverlayCurve(
      { x: 20, y: 30 },
      { x: 180, y: 170 },
      [{ x: 70, y: 40, width: 80, height: 100 }],
      { fromDirection: "right", bounds: { x: 0, y: 0, width: 200, height: 200 } },
    );
    const values = [...d.matchAll(/-?\d+(?:\.\d+)?/g)].map((m) => Number(m[0]));
    for (let index = 0; index < values.length; index += 2) {
      assert.ok(values[index] >= 0 && values[index] <= 200, d);
      assert.ok(values[index + 1] >= 0 && values[index + 1] <= 200, d);
    }
  });

  it("keeps a local connector inside its endpoint span", () => {
    const d = routeOverlayCurve(
      { x: 250, y: 320 },
      { x: 780, y: 240 },
      [{ x: 500, y: 250, width: 80, height: 80 }],
      {
        fromDirection: "right",
        localOnly: true,
        lane: 2,
        bounds: { x: 0, y: 0, width: 1040, height: 720 },
      },
    );
    const xs = [...d.matchAll(/(?:M|C|,)\s*(-?\d+(?:\.\d+)?)/g)].map((m) => Number(m[1]));
    assert.ok(xs.every((x) => x >= 250 && x <= 780), d);
    assert.equal((d.match(/ C /g) || []).length, 1, d);
  });

  it("uses rounded-boundary normals for the first and last tangents", () => {
    const from = { x: 20, y: 30 };
    const to = { x: 180, y: 120 };
    const fromNormal = { x: Math.SQRT1_2, y: Math.SQRT1_2 };
    const toNormal = { x: -Math.SQRT1_2, y: -Math.SQRT1_2 };
    const d = routeOverlayCurve(from, to, [], { fromNormal, toNormal });
    const match = d.match(/^M ([^ ]+) ([^ ]+) C ([^ ]+) ([^,]+), ([^ ]+) ([^,]+), ([^ ]+) ([^ ]+)$/);
    assert.ok(match, d);
    const c1 = { x: Number(match[3]), y: Number(match[4]) };
    const c2 = { x: Number(match[5]), y: Number(match[6]) };
    near((c1.x - from.x) / (c1.y - from.y), fromNormal.x / fromNormal.y);
    near((c2.x - to.x) / (c2.y - to.y), toNormal.x / toNormal.y);
  });

  it("keeps remote obstacles from creating a long V-shaped detour", () => {
    const d = routeOverlayCurve(
      { x: 100, y: 100 },
      { x: 220, y: 150 },
      [{ x: 900, y: 700, width: 80, height: 80 }],
      { maxDetour: 72, bounds: { x: 0, y: 0, width: 1100, height: 900 } },
    );
    const values = [...d.matchAll(/-?\d+(?:\.\d+)?/g)].map((match) => Number(match[0]));
    for (let index = 0; index < values.length; index += 2) {
      assert.ok(values[index] >= 28 && values[index] <= 292, d);
      assert.ok(values[index + 1] >= 28 && values[index + 1] <= 222, d);
    }
  });

  it("keeps the previous route topology across near-tie geometry jitter", () => {
    const first = routeOverlayCurvePlan(
      { x: 100, y: 100 },
      { x: 300, y: 100 },
      [{ x: 190, y: 82, width: 20, height: 36 }],
      { maxDetour: 72 },
    );
    const second = routeOverlayCurvePlan(
      { x: 100, y: 100.2 },
      { x: 300, y: 99.8 },
      [{ x: 190, y: 82, width: 20, height: 36 }],
      { maxDetour: 72, preferredCandidateId: first.candidateId, routeHysteresis: 48 },
    );
    assert.equal(second.candidateId, first.candidateId);
  });
});

describe("samplePath", () => {
  it("samples M and C commands correctly", () => {
    const path = "M 10 10 C 20 10, 30 20, 40 20";
    const points = samplePath(path, 16);
    assert.ok(points.length > 1, `Expected many sampled points, got ${points.length}`);
    assert.equal(points[0].x, 10);
    assert.equal(points[0].y, 10);
    assert.equal(points[points.length - 1].x, 40);
    assert.equal(points[points.length - 1].y, 20);
  });

  it("parses multiple C commands", () => {
    const path = "M 0 0 C 10 0, 10 10, 20 10 C 30 10, 30 20, 40 20";
    const points = samplePath(path, 8);
    assert.ok(points.length > 10);
    assert.equal(points[points.length - 1].x, 40);
    assert.equal(points[points.length - 1].y, 20);
  });
});

describe("pathToSegmentObstacles", () => {
  it("returns non-empty obstacles for a real path", () => {
    const path = "M 10 10 C 20 10, 30 20, 40 20";
    const obstacles = pathToSegmentObstacles(path, 8);
    assert.ok(obstacles.length > 0, "Expected at least one segment obstacle");
    assert.ok(obstacles[0].width > 0);
    assert.ok(obstacles[0].height > 0);
  });

  it("second curve avoids first curve's segment obstacles", () => {
    const firstPath = routeOverlayCurve(
      { x: 100, y: 100 },
      { x: 300, y: 100 },
      [],
      { prefer: "horizontal" },
    );
    const firstObstacles = pathToSegmentObstacles(firstPath, 10);

    // Route second curve parallel - should avoid first's segment obstacles
    const secondPath = routeOverlayCurve(
      { x: 100, y: 115 },
      { x: 300, y: 115 },
      firstObstacles,
      { prefer: "horizontal" },
    );

    // Verify second path's interior points don't collide with first path's obstacles
    const secondSamples = samplePath(secondPath, 48);
    // Skip first 3 and last 3 samples (endpoint contact zones)
    const interiorPoints = secondSamples.slice(3, secondSamples.length - 3);
    let collisions = 0;
    for (const point of interiorPoints) {
      if (firstObstacles.some(box => point.x > box.x && point.x < box.x + box.width &&
        point.y > box.y && point.y < box.y + box.height)) {
        collisions++;
      }
    }
    assert.equal(collisions, 0, "Second path should not collide with first path's segment obstacles");
  });

  it("label rect blocks subsequent curve", () => {
    const labelObstacle = { x: 150, y: 90, width: 40, height: 20 };
    const path = routeOverlayCurve(
      { x: 100, y: 100 },
      { x: 300, y: 100 },
      [labelObstacle],
      { prefer: "horizontal" },
    );
    // Path should route around the label
    const points = samplePath(path);
    const nearLabel = points.filter((p) =>
      p.x >= labelObstacle.x - 10 && p.x <= labelObstacle.x + labelObstacle.width + 10 &&
      p.y >= labelObstacle.y - 10 && p.y <= labelObstacle.y + labelObstacle.height + 10
    );
    assert.ok(nearLabel.length < 5, "Path should avoid the label area");
  });
});