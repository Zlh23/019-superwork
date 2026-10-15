import { describe, test } from "node:test";
import { strictEqual, ok } from "node:assert/strict";
import { serveAnnotationSelections, READ_ANNOTATION_SELECTIONS_TOOL } from "@backend/Gateway/mcpAnnotationSelectionsTool";
import { replaceAnnotationSet, getAnnotationSet } from "@backend/DesignReview/store";

describe("retired read_workspace_annotation_selections handler", () => {
  test("returns deterministic retirement error for any input", () => {
    const result = serveAnnotationSelections(1, { project: "test" });

    strictEqual(result.jsonrpc, "2.0");
    strictEqual(result.id, 1);
    strictEqual(result.result.isError, true, "result must be marked as error");
    const content = result.result.content[0].text;
    const parsed = JSON.parse(content);
    strictEqual(parsed.ok, false, "parsed result must indicate failure");
    ok(content.includes("已退役"), "error message must indicate retirement");
  });

  test("returns retirement error with no args", () => {
    const result = serveAnnotationSelections("test-id", {});
    strictEqual(result.result.isError, true, "result must be marked as error");
    const parsed = JSON.parse(result.result.content[0].text);
    strictEqual(parsed.ok, false, "parsed result must indicate failure");
  });

  test("does not read AnnotationSet store", () => {
    // Seed a legacy annotation set
    replaceAnnotationSet({
      project: "test-project",
      title: "test",
      annotations: [
        { id: "seed-1", title: "seed", message: "seed message", target: { domain: "test" }, severity: "note" }
      ],
    });
    const before = getAnnotationSet("test-project");
    ok(before, "seeded annotation set must exist");

    // Call the retired handler - it should not interact with the store
    const result = serveAnnotationSelections(999, { project: "test-project" });
    strictEqual(result.result.isError, true, "result must be error");

    // The store should be completely unchanged
    const after = getAnnotationSet("test-project");
    ok(after, "annotation set must still exist after calling retired handler");
    strictEqual(after.annotations.length, 1, "retired handler must not mutate store");
    strictEqual(after.annotations[0].id, "seed-1", "retired handler must not alter store");
  });

  test("tool descriptor is preserved for G-04 route cleanup", () => {
    strictEqual(READ_ANNOTATION_SELECTIONS_TOOL.name, "read_workspace_annotation_selections",
      "tool descriptor name must remain for route cleanup");
    ok(typeof READ_ANNOTATION_SELECTIONS_TOOL.description === "string",
      "tool descriptor must have description");
    ok(typeof READ_ANNOTATION_SELECTIONS_TOOL.inputSchema === "object",
      "tool descriptor must have inputSchema");
  });

  test("ignores all input values", () => {
    const result1 = serveAnnotationSelections(1, { project: "a" });
    const result2 = serveAnnotationSelections(2, { project: "b" });
    const result3 = serveAnnotationSelections(3, null);

    ok(result1.result.isError && result2.result.isError && result3.result.isError,
      "all calls must return error regardless of input");
  });
});
