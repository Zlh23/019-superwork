import test from "node:test";
import assert from "node:assert/strict";
import { validateAnnotationTarget } from "../../src/AnnotationStore/targetValidation.ts";

const project = {
  ir: { stages: ["Plan"] },
  environments: [{ name: "UI ENV", parts: { domains: [{
    name: "Layout",
    interfaces: [{ sig: "renderDocs()", steps: [{ stepId: "layout.renderDocs|step-1" }] }],
    documents: [{ id: "docs-surface.md", implementedInterfaces: ["renderDocs()"] }],
  }] } }],
};

test("Annotation target：真实语义链通过", () => {
  assert.equal(validateAnnotationTarget({ environment: "UI", domain: "Layout", internalFile: "docs-surface", interface: "renderDocs" }, project), null);
  assert.equal(validateAnnotationTarget({ stage: "Plan" }, project), null);
  assert.equal(validateAnnotationTarget({ stage: "Plan", flowElementId: "msg-1" }, project), null);
  assert.equal(validateAnnotationTarget({ environment: "UI", domain: "Layout", interface: "renderDocs", stepId: "layout.renderDocs|step-1" }, project), null);
});

test("Annotation target：不存在或未注册目标明确报错", () => {
  assert.match(validateAnnotationTarget({ environment: "UI", domain: "Missing" }, project), /Domain 不存在/);
  assert.match(validateAnnotationTarget({ environment: "UI", domain: "Layout", internalFile: "missing" }, project), /内部文档不存在/);
  assert.match(validateAnnotationTarget({ elementId: "global-styles" }, project), /elementId 未注册/);
  assert.match(validateAnnotationTarget({ flowElementId: "msg-1" }, project), /同时指定 Stage/);
  assert.match(validateAnnotationTarget({ environment: "UI", domain: "Layout", interface: "renderDocs", stepId: "missing" }, project), /不属于目标 Interface/);
});
