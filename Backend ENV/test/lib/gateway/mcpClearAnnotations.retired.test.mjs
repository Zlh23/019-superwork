import test from "node:test";
import assert from "node:assert/strict";
import { replaceAnnotationSet, getAnnotationSet } from "../../../src/DesignReview/store.ts";
import { CLEAR_WORKSPACE_ANNOTATIONS_TOOL, serveClearAnnotations } from "../../../src/Gateway/mcpClearAnnotationsTool.ts";

const payload = (response) => JSON.parse(response.result.content[0].text);

test("clear_workspace_annotations：工具描述符保留以便 G-04 清理", () => {
  assert.equal(CLEAR_WORKSPACE_ANNOTATIONS_TOOL.name, "clear_workspace_annotations");
  assert.equal(CLEAR_WORKSPACE_ANNOTATIONS_TOOL.inputSchema.required.length, 1);
  assert.equal(CLEAR_WORKSPACE_ANNOTATIONS_TOOL.inputSchema.required[0], "project");
});

test("clear_workspace_annotations：任意输入立即返回退役错误", () => {
  const empty = payload(serveClearAnnotations(1, {}));
  assert.equal(empty.ok, false);
  assert.ok(empty.reason.includes("已退役"));

  const withProject = payload(serveClearAnnotations(2, { project: "some-project" }));
  assert.equal(withProject.ok, false);
  assert.ok(withProject.reason.includes("已退役"));

  const withAnnotations = payload(serveClearAnnotations(3, { project: "p", annotations: [] }));
  assert.equal(withAnnotations.ok, false);
  assert.ok(withAnnotations.reason.includes("已退役"));
});

test("clear_workspace_annotations：退役调用不修改内存 AnnotationSet", () => {
  replaceAnnotationSet({
    project: "clear-retire-test",
    annotations: [{ message: "should survive", target: { domain: "Layout" } }],
  });
  const existing = getAnnotationSet("clear-retire-test");
  assert.ok(existing, "setup: annotation set should exist before retired call");

  const response = serveClearAnnotations(4, { project: "clear-retire-test" });
  assert.equal(response.result.isError, true);

  const after = getAnnotationSet("clear-retire-test");
  assert.ok(after, "retired clear call must not remove annotation set");
  assert.equal(after.id, existing.id, "annotation set id must be unchanged");
  assert.equal(after.annotations.length, 1, "annotation set contents must be unchanged");
});
