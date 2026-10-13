import test from "node:test";
import assert from "node:assert/strict";
import { loadProject } from "../../src/Workspace/compileProject.ts";
import { project as projectFlow } from "../../src/Compiler/flow/project.ts";
import { validateAnnotationTarget } from "../../src/DesignReview/targetValidation.ts";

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
  assert.match(validateAnnotationTarget({ stage: "Plan", flowElementId: "missing" }, project), /flowElementId 不存在/);
  assert.equal(validateAnnotationTarget({ environment: "UI", domain: "Layout", interface: "renderDocs", stepId: "layout.renderDocs|step-1" }, project), null);
});

test("Annotation target：不存在或未注册目标明确报错", () => {
  assert.match(validateAnnotationTarget({ environment: "UI", domain: "Missing" }, project), /Domain 不存在/);
  assert.match(validateAnnotationTarget({ environment: "UI", domain: "Layout", internalFile: "missing" }, project), /内部文档不存在/);
  assert.match(validateAnnotationTarget({ flowElementId: "msg-1" }, project), /同时指定 Stage/);
  assert.match(validateAnnotationTarget({ environment: "UI", domain: "Layout", interface: "renderDocs", stepId: "missing" }, project), /不属于目标 Interface/);
});

test("Annotation target：Control Flow id 必须来自目标 Stage 的实际投影", () => {
  const loaded = loadProject("010-my-ai-workspace");
  assert.equal(loaded.status, 200);
  const view = { ir: loaded.body.ir, environments: loaded.body.environments };
  const flow = projectFlow(loaded.body.ir, { openStages: ["Plan"], activeTabs: null, collapsedEnvs: [] });
  const row = flow.sequenceModel.rows.find((item) =>
    item.executionScope?.stage === "Plan" && item.message?.annotationId,
  );
  assert.ok(row, "Plan Stage 应包含至少一条可定位消息");
  assert.equal(validateAnnotationTarget({ stage: "Plan", flowElementId: row.message.annotationId }, view), null);
  assert.match(validateAnnotationTarget({ stage: "Plan", flowElementId: "msg-does-not-exist" }, view), /flowElementId 不存在/);
  const stepOwner = loaded.body.environments.flatMap((environment) =>
    (environment.parts?.domains || []).flatMap((domain) =>
      (domain.interfaces || []).flatMap((iface) => (iface.steps || [])
        .filter((step) => step.stepId)
        .map((step) => ({ environment, domain, iface, step }))),
    ),
  )[0];
  assert.ok(stepOwner, "ProjectSnapshot 的 Interface 步骤应带 stepId");
  assert.equal(validateAnnotationTarget({
    environment: stepOwner.environment.name,
    domain: stepOwner.domain.name,
    interface: stepOwner.iface.sig,
    stepId: stepOwner.step.stepId,
  }, view), null);
});
