import assert from "node:assert/strict";
import test from "node:test";
import { createAnnotationRoute } from "../../src/Gateway/annotationRoute.ts";

function makeRequest(url, method = "GET", body = null) {
  const headers = {};
  if (body !== null) headers["content-type"] = "application/json";
  return {
    url,
    method,
    headers: {
      get: (name) => headers[name.toLowerCase()] || null,
    },
    json: async () => {
      if (body === null) return null;
      if (typeof body === "string") return body === "not-json" ? (() => { throw new Error("parse"); })() : JSON.parse(body);
      return JSON.parse(JSON.stringify(body));
    },
  };
}

const wireAnnotation = {
  annotationKey: "key-1",
  sourceFile: "_docs/__Project.md",
  sourceMarker: {
    sourceFile: "_docs/__Project.md",
    annotationKey: "key-1",
    markerRange: { startByte: 100, endByte: 150 },
    anchorRange: { startByte: 150, endByte: 200 },
  },
  anchorText: "sample anchor text",
  title: "Title",
  message: "Message text",
  kind: "debug",
  severity: "suggestion",
  placement: "auto",
  solutions: [{ id: "sol-1", title: "Solution 1", description: "Desc" }],
  selectedSolutionId: null,
  viewTargets: [],
};

test("GET returns 400 when project parameter is missing", async () => {
  const route = createAnnotationRoute(() => ({ ok: true, value: {} }), () => ({ ok: true, value: {} }));
  const res = await route.GET(makeRequest("http://localhost/api/annotations"));
  assert.equal(res.status, 400);
  const body = await res.json();
  assert.equal(typeof body.error, "string");
});

test("GET returns 400 when project parameter is empty", async () => {
  const route = createAnnotationRoute(() => ({ ok: true, value: {} }), () => ({ ok: true, value: {} }));
  const res = await route.GET(makeRequest("http://localhost/api/annotations?project="));
  assert.equal(res.status, 400);
});

test("GET returns 404 for project-not-found", async () => {
  const route = createAnnotationRoute(() => ({ ok: false, kind: "project-not-found", diagnostics: ["No project"] }), () => ({ ok: true, value: {} }));
  const res = await route.GET(makeRequest("http://localhost/api/annotations?project=test"));
  assert.equal(res.status, 404);
});

test("GET returns 422 for invalid-annotations", async () => {
  const route = createAnnotationRoute(() => ({ ok: false, kind: "invalid-annotations", diagnostics: ["Bad annotation"] }), () => ({ ok: true, value: {} }));
  const res = await route.GET(makeRequest("http://localhost/api/annotations?project=test"));
  assert.equal(res.status, 422);
});

test("GET returns 500 for source-error", async () => {
  const route = createAnnotationRoute(() => ({ ok: false, kind: "source-error", diagnostics: ["IO error"] }), () => ({ ok: true, value: {} }));
  const res = await route.GET(makeRequest("http://localhost/api/annotations?project=test"));
  assert.equal(res.status, 500);
});

test("GET returns 500 Error envelope without exception details on unexpected throw", async () => {
  const route = createAnnotationRoute(() => { throw new Error("internal crash"); }, () => ({ ok: true, value: {} }));
  const res = await route.GET(makeRequest("http://localhost/api/annotations?project=test"));
  assert.equal(res.status, 500);
  const body = await res.json();
  assert.equal(body.error, "批注读取失败");
  assert.equal(typeof body.details, "undefined");
});

test("GET 200 maps sourceMarker byte offsets to documentTarget.anchorRange and omits flowTarget when absent", async () => {
  const route = createAnnotationRoute(
    () => ({ ok: true, value: { sourceRevision: "rev-1", annotations: [wireAnnotation] } }),
    () => ({ ok: true, value: {} }),
  );
  const res = await route.GET(makeRequest("http://localhost/api/annotations?project=test"));
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.sourceRevision, "rev-1");
  assert.equal(body.annotations.length, 1);
  const wire = body.annotations[0];
  assert.equal(wire.annotationKey, "key-1");
  assert.equal(wire.documentTarget.sourceFile, "_docs/__Project.md");
  assert.equal(wire.documentTarget.anchorRange.start, 150);
  assert.equal(wire.documentTarget.anchorRange.end, 200);
  assert.equal(typeof wire.sourceMarker, "undefined");
  assert.equal(typeof wire.viewTargets, "undefined");
  assert.equal(typeof wire.anchorText, "undefined");
  assert.equal(typeof wire.record, "undefined");
  assert.equal(typeof wire.sourceFile, "undefined");
  assert.equal(typeof wire.flowTarget, "undefined");
});

test("GET 200 includes flowTarget only when a flow view target exists", async () => {
  const annotationWithFlow = {
    ...wireAnnotation,
    viewTargets: [
      { kind: "document", elementRef: "_docs/__Project.md" },
      { kind: "flow", elementRef: "msg-42" },
    ],
  };
  const route = createAnnotationRoute(
    () => ({ ok: true, value: { sourceRevision: "rev-2", annotations: [annotationWithFlow] } }),
    () => ({ ok: true, value: {} }),
  );
  const res = await route.GET(makeRequest("http://localhost/api/annotations?project=test"));
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.annotations[0].flowTarget.elementRef, "msg-42");
});

test("POST returns 400 for invalid JSON", async () => {
  const route = createAnnotationRoute(() => ({ ok: true, value: {} }), () => ({ ok: true, value: {} }));
  const res = await route.POST(makeRequest("http://localhost/api/annotations", "POST", "not-json"));
  assert.equal(res.status, 400);
});

test("POST returns 400 for missing required fields", async () => {
  const route = createAnnotationRoute(() => ({ ok: true, value: {} }), () => ({ ok: true, value: {} }));
  const res = await route.POST(makeRequest("http://localhost/api/annotations", "POST", { project: "test" }));
  assert.equal(res.status, 400);
});

test("POST rejects unknown fields (additionalProperties:false)", async () => {
  const route = createAnnotationRoute(() => ({ ok: true, value: {} }), () => ({ ok: true, value: {} }));
  const res = await route.POST(makeRequest("http://localhost/api/annotations", "POST", {
    project: "test", sourceRevision: "r", annotationKey: "k", solutionId: "s", unexpected: "field"
  }));
  assert.equal(res.status, 400);
});

test("POST returns 404 for project-not-found", async () => {
  const route = createAnnotationRoute(
    () => ({ ok: true, value: {} }),
    () => ({ ok: false, kind: "project-not-found", diagnostics: ["No project"] }),
  );
  const res = await route.POST(makeRequest("http://localhost/api/annotations", "POST", {
    project: "test", sourceRevision: "r", annotationKey: "k", solutionId: "s",
  }));
  assert.equal(res.status, 404);
});

test("POST returns 409 for stale sourceRevision (conflict)", async () => {
  const route = createAnnotationRoute(
    () => ({ ok: true, value: {} }),
    () => ({ ok: false, kind: "conflict", diagnostics: ["Stale"], sourceRevision: "new-rev" }),
  );
  const res = await route.POST(makeRequest("http://localhost/api/annotations", "POST", {
    project: "test", sourceRevision: "r", annotationKey: "k", solutionId: "s",
  }));
  assert.equal(res.status, 409);
});

test("POST returns 422 for invalid-annotations", async () => {
  const route = createAnnotationRoute(
    () => ({ ok: true, value: {} }),
    () => ({ ok: false, kind: "invalid-annotations", diagnostics: ["Bad key"] }),
  );
  const res = await route.POST(makeRequest("http://localhost/api/annotations", "POST", {
    project: "test", sourceRevision: "r", annotationKey: "k", solutionId: "s",
  }));
  assert.equal(res.status, 422);
});

test("POST returns 500 for write-error", async () => {
  const route = createAnnotationRoute(
    () => ({ ok: true, value: {} }),
    () => ({ ok: false, kind: "write-error", diagnostics: ["Write failed"] }),
  );
  const res = await route.POST(makeRequest("http://localhost/api/annotations", "POST", {
    project: "test", sourceRevision: "r", annotationKey: "k", solutionId: "s",
  }));
  assert.equal(res.status, 500);
});

test("POST returns exactly 500 (not 404) Error envelope without details on unexpected throw", async () => {
  const route = createAnnotationRoute(
    () => ({ ok: true, value: {} }),
    () => { throw new Error("unexpected internal"); },
  );
  const res = await route.POST(makeRequest("http://localhost/api/annotations", "POST", {
    project: "test", sourceRevision: "r", annotationKey: "k", solutionId: "s",
  }));
  assert.equal(res.status, 500);
  const body = await res.json();
  assert.equal(body.error, "批注方案选择失败");
  assert.equal(typeof body.details, "undefined");
});

test("POST 200 serializes wire DTO with byte ranges and selection", async () => {
  const route = createAnnotationRoute(
    () => ({ ok: true, value: {} }),
    () => ({
      ok: true,
      value: {
        sourceRevision: "rev-after",
        annotations: [{
          ...wireAnnotation,
          selectedSolutionId: "sol-1",
        }],
      },
    }),
  );
  const res = await route.POST(makeRequest("http://localhost/api/annotations", "POST", {
    project: "test", sourceRevision: "r", annotationKey: "key-1", solutionId: "sol-1",
  }));
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.sourceRevision, "rev-after");
  assert.equal(body.annotations[0].documentTarget.anchorRange.start, 150);
  assert.equal(body.annotations[0].documentTarget.anchorRange.end, 200);
  assert.equal(body.annotations[0].selectedSolutionId, "sol-1");
  assert.equal(typeof body.annotations[0].sourceMarker, "undefined");
  assert.equal(typeof body.annotations[0].viewTargets, "undefined");
});

test("POST 200 with null solutionId clears selection", async () => {
  const route = createAnnotationRoute(
    () => ({ ok: true, value: {} }),
    () => ({
      ok: true,
      value: {
        sourceRevision: "rev-clear",
        annotations: [{ ...wireAnnotation, selectedSolutionId: null }],
      },
    }),
  );
  const res = await route.POST(makeRequest("http://localhost/api/annotations", "POST", {
    project: "test", sourceRevision: "r", annotationKey: "key-1", solutionId: null,
  }));
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.annotations[0].selectedSolutionId, null);
});