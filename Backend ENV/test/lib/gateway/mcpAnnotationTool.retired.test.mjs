import { describe, test } from "node:test";
import { strictEqual, ok } from "node:assert/strict";
import { serveAnnotations, ANNOTATE_WORKSPACE_TOOL } from "@backend/Gateway/mcpAnnotationTool";
import { replaceAnnotationSet, getAnnotationSet } from "@backend/DesignReview/store";

describe("retired annotate_workspace handler", () => {
  test("returns deterministic retirement error for any input", () => {
    const result = serveAnnotations(1, { project: "test", annotations: [] });

    strictEqual(result.jsonrpc, "2.0");
    strictEqual(result.id, 1);
    strictEqual(result.result.isError, true, "result must be marked as error");
    const content = result.result.content[0].text;
    const parsed = JSON.parse(content);
    strictEqual(parsed.ok, false, "parsed result must indicate failure");
    ok(content.includes("已退役"), "error message must indicate retirement");
  });

  test("returns retirement error with no args", () => {
    const result = serveAnnotations("test-id", {});
    strictEqual(result.result.isError, true, "result must be marked as error");
    const parsed = JSON.parse(result.result.content[0].text);
    strictEqual(parsed.ok, false, "parsed result must indicate failure");
  });

  test("does not mutate in-memory AnnotationSet store", () => {
    // Seed a legacy annotation set with a valid semantic target
    replaceAnnotationSet({
      project: "test-project",
      title: "test",
      annotations: [{ id: "seed-1", title: "seed", message: "seed message", target: { domain: "test" }, severity: "note" }],
    });
    const before = getAnnotationSet("test-project");
    ok(before, "seeded annotation set must exist");
    strictEqual(before.annotations.length, 1, "seeded set must have one annotation");

    // Call the retired handler
    serveAnnotations(999, { project: "test-project", title: "test", annotations: [] });

    // The seeded set must be unchanged
    const after = getAnnotationSet("test-project");
    ok(after, "annotation set must still exist after calling retired handler");
    strictEqual(after.annotations.length, 1, "retired handler must not mutate annotation set");
    strictEqual(after.annotations[0].id, "seed-1", "retired handler must not replace annotations");
  });

  test("tool descriptor is preserved for G-04 route cleanup", () => {
    strictEqual(ANNOTATE_WORKSPACE_TOOL.name, "annotate_workspace",
      "tool descriptor name must remain for route cleanup");
    ok(typeof ANNOTATE_WORKSPACE_TOOL.description === "string",
      "tool descriptor must have description");
    ok(typeof ANNOTATE_WORKSPACE_TOOL.inputSchema === "object",
      "tool descriptor must have inputSchema");
  });

  test("ignores all input values", () => {
    const result1 = serveAnnotations(1, { project: "a", annotations: [] });
    const result2 = serveAnnotations(2, { project: "b", annotations: [] });
    const result3 = serveAnnotations(3, null);

    ok(result1.result.isError && result2.result.isError && result3.result.isError,
      "all calls must return error regardless of input");
  });
});