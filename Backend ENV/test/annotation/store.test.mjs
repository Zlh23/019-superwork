import test from "node:test";
import assert from "node:assert/strict";
import {
  clearAnnotationSet,
  getAnnotationSet,
  replaceAnnotationSet,
  selectAnnotationSolution,
} from "../../src/AnnotationStore/store.ts";

test("AnnotationStore：按项目原子替换并保持 Agent 顺序", () => {
  clearAnnotationSet("demo");
  const first = replaceAnnotationSet({
    project: "demo",
    title: "结构建议",
    annotations: [
      { id: "a", title: "入口", message: "入口职责过重", target: { environment: "UI ENV", domain: "Layout" } },
      { id: "b", title: "图", message: "图层需要拆分", target: { stage: "Plan" } },
    ],
  });
  assert.deepEqual(first.annotations.map((item) => item.id), ["a", "b"]);
  const second = replaceAnnotationSet({
    project: "demo",
    annotations: [{ id: "c", message: "只保留新一轮", target: { interface: "renderDocs()" } }],
  });
  assert.notEqual(first.id, second.id);
  assert.deepEqual(getAnnotationSet("demo")?.annotations.map((item) => item.id), ["c"]);
});

test("AnnotationStore：方案选择绑定当前 set 并拒绝过期选择", () => {
  const set = replaceAnnotationSet({
    project: "decision-demo",
    annotations: [{ id: "issue", message: "问题", target: { domain: "Layout" }, solutions: [
      { id: "a", title: "方案 A", description: "执行 A" },
      { id: "b", title: "方案 B", description: "执行 B" },
    ] }],
  });
  const selected = selectAnnotationSolution({ project: "decision-demo", setId: set.id, annotationId: "issue", solutionId: "b" });
  assert.equal(selected.selections.issue, "b");
  const cleared = selectAnnotationSolution({ project: "decision-demo", setId: set.id, annotationId: "issue", solutionId: "b" });
  assert.equal(cleared.selections.issue, undefined);
  assert.throws(() => selectAnnotationSolution({ project: "decision-demo", setId: "old", annotationId: "issue", solutionId: "a" }), /更新/);
  assert.throws(() => selectAnnotationSolution({ project: "decision-demo", setId: set.id, annotationId: "issue", solutionId: "missing" }), /Solution/);
});

test("AnnotationStore：拒绝无语义目标和重复 id", () => {
  assert.throws(() => replaceAnnotationSet({
    project: "demo",
    annotations: [{ id: "bad", message: "无目标", target: {} }],
  }), /target/);
  assert.throws(() => replaceAnnotationSet({
    project: "demo",
    annotations: [
      { id: "same", message: "一", target: { domain: "A" } },
      { id: "same", message: "二", target: { domain: "B" } },
    ],
  }), /重复/);
});

test("AnnotationStore：描述注释无方案且不能进入选择状态", () => {
  const set = replaceAnnotationSet({
    project: "description-demo",
    annotations: [{ id: "done", kind: "description", message: "结构拆分已经完成", target: { domain: "Layout" } }],
  });
  assert.equal(set.annotations[0].kind, "description");
  assert.deepEqual(set.annotations[0].solutions, []);
  assert.throws(() => selectAnnotationSolution({ project: "description-demo", setId: set.id, annotationId: "done", solutionId: "anything" }), /描述注释/);
  assert.throws(() => replaceAnnotationSet({
    project: "bad-description",
    annotations: [{ id: "bad", kind: "description", message: "说明", target: { domain: "Layout" }, solutions: [{ id: "x", title: "不应存在", description: "混合状态" }] }],
  }), /不能包含 solutions/);
});
