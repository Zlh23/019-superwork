import test from "node:test";
import assert from "node:assert/strict";
import { replaceAnnotationSet, selectAnnotationSolution } from "../../src/AnnotationStore/store.ts";
import { serveAnnotationSelections } from "../../src/McpServer/mcpAnnotationSelectionsTool.ts";

const payload = (response) => JSON.parse(response.result.content[0].text);

test("read_workspace_annotation_selections：返回未选与已选方案", () => {
  const set = replaceAnnotationSet({ project: "selection-view", annotations: [
    { id: "a", message: "A?", target: { domain: "A" }, solutions: [{ id: "yes", title: "做", description: "执行" }] },
    { id: "b", message: "B?", target: { domain: "B" }, solutions: [{ id: "later", title: "以后", description: "暂缓" }] },
  ] });
  selectAnnotationSolution({ project: "selection-view", setId: set.id, annotationId: "a", solutionId: "yes" });
  const view = payload(serveAnnotationSelections(1, { project: "selection-view" }));
  assert.equal(view.annotations[0].selectedSolutionId, "yes");
  assert.equal(view.annotations[0].selectedSolution.title, "做");
  assert.equal(view.annotations[1].selectedSolutionId, null);
});

test("read_workspace_annotation_selections：再次点击当前方案后返回未选", () => {
  const set = replaceAnnotationSet({ project: "selection-toggle", annotations: [
    { id: "a", message: "A?", target: { domain: "A" }, solutions: [{ id: "yes", title: "做", description: "执行" }] },
  ] });
  selectAnnotationSolution({ project: "selection-toggle", setId: set.id, annotationId: "a", solutionId: "yes" });
  selectAnnotationSolution({ project: "selection-toggle", setId: set.id, annotationId: "a", solutionId: "yes" });
  const view = payload(serveAnnotationSelections(2, { project: "selection-toggle" }));
  assert.equal(view.annotations[0].selectedSolutionId, null);
  assert.equal(view.annotations[0].selectedSolution, null);
});

test("read_workspace_annotation_selections：描述注释返回 kind 且永远无选择", () => {
  replaceAnnotationSet({ project: "description-view", annotations: [
    { id: "done", kind: "description", message: "已经完成", target: { domain: "Layout" } },
  ] });
  const view = payload(serveAnnotationSelections(3, { project: "description-view" }));
  assert.equal(view.annotations[0].kind, "description");
  assert.deepEqual(view.annotations[0].solutions, []);
  assert.equal(view.annotations[0].selectedSolutionId, null);
});
