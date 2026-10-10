import test from "node:test";
import assert from "node:assert/strict";
import { replaceAnnotationSet, getAnnotationSet } from "../../src/AnnotationStore/store.ts";
import { CLEAR_WORKSPACE_ANNOTATIONS_TOOL, serveClearAnnotations } from "../../src/McpServer/mcpClearAnnotationsTool.ts";

const payload = (response) => JSON.parse(response.result.content[0].text);

test("clear_workspace_annotations：工具 schema 只要求 project", () => {
  assert.equal(CLEAR_WORKSPACE_ANNOTATIONS_TOOL.name, "clear_workspace_annotations");
  assert.deepEqual(CLEAR_WORKSPACE_ANNOTATIONS_TOOL.inputSchema.required, ["project"]);
});

test("clear_workspace_annotations：清除当前集合且重复调用幂等", () => {
  replaceAnnotationSet({
    project: "clear-test",
    annotations: [{ message: "x", target: { domain: "Layout" } }],
  });
  const first = payload(serveClearAnnotations(1, { project: "clear-test" }));
  assert.equal(first.ok, true);
  assert.equal(first.cleared, true);
  assert.equal(first.count, 1);
  assert.equal(getAnnotationSet("clear-test"), null);

  const second = payload(serveClearAnnotations(2, { project: "clear-test" }));
  assert.deepEqual(second, { ok: true, cleared: false, setId: null, count: 0 });
});

test("clear_workspace_annotations：拒绝空 project 且不清除其他项目", () => {
  replaceAnnotationSet({
    project: "keep-test",
    annotations: [{ message: "keep", target: { environment: "UI" } }],
  });
  const response = serveClearAnnotations(3, { project: "" });
  assert.equal(response.result.isError, true);
  assert.ok(getAnnotationSet("keep-test"));
});
