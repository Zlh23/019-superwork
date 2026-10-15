import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import Ajv2020 from "ajv/dist/2020.js";
import { parse } from "yaml";
import {
  annotationChoiceRequest,
  annotationView,
  catalog,
  clearSelectionRequest,
  controlFlowProjection,
  controlFlowRequest,
  expandedInterfaceProjection,
  identityPortOrderRequest,
  legacyPortOrderRequest,
  minimalSnapshot,
  projectUpdate,
  selectedAnnotationView,
  snapshot,
  stageMapProjection,
  stageMapRequest,
} from "./appBridge.fixtures.ts";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const contract = parse(fs.readFileSync(path.join(projectRoot, "_docs/bridge/app-bridge.openapi.yaml"), "utf8"));
const contractId = "https://local.invalid/app-bridge.openapi.yaml";
const ajv = new Ajv2020({ allErrors: true, strict: false });
ajv.addSchema({ ...contract, $id: contractId });
for (const schemaName of Object.keys(contract.components.schemas)) {
  ajv.compile({ $ref: `${contractId}#/components/schemas/${schemaName}` });
}

function validateSchema(schemaName, value) {
  const validate = ajv.getSchema(`${contractId}#/components/schemas/${schemaName}`);
  assert.ok(validate, `missing schema ${schemaName}`);
  assert.equal(validate(value), true, `${schemaName}: ${JSON.stringify(validate.errors)}`);
}

test("UI DTOs and fixtures conform to the frozen App Bridge contract", () => {
  assert.equal(contract.openapi, "3.1.0");
  assert.equal(contract.info.version, "Alpha 1.0.002");
  assert.deepEqual(Object.keys(contract.paths).sort(), [
    "/api/annotations",
    "/api/project",
    "/api/project/updates",
    "/api/projects",
  ]);
  assert.deepEqual(Object.fromEntries(Object.entries(contract.paths).map(([route, item]) => [
    route,
    Object.keys(item).filter((method) => ["get", "post", "put", "patch", "delete"].includes(method)).sort(),
  ])), {
    "/api/annotations": ["get", "post"],
    "/api/project": ["get", "post"],
    "/api/project/updates": ["get"],
    "/api/projects": ["get"],
  });
  for (const [schema, value] of [
    ["ProjectCatalog", catalog],
    ["ProjectSnapshot", snapshot],
    ["ProjectSnapshot", minimalSnapshot],
    ["ControlFlowProjectionRequest", controlFlowRequest],
    ["ControlFlowProjection", controlFlowProjection],
    ["ControlFlowProjection", expandedInterfaceProjection],
    ["StageMapProjectionRequest", stageMapRequest],
    ["StageMapProjectionRequest", legacyPortOrderRequest],
    ["StageMapProjectionRequest", identityPortOrderRequest],
    ["StageMapProjection", stageMapProjection],
    ["ProjectUpdate", projectUpdate],
    ["AnnotationView", annotationView],
    ["AnnotationView", selectedAnnotationView],
    ["AnnotationChoiceRequest", annotationChoiceRequest],
    ["AnnotationChoiceRequest", clearSelectionRequest],
  ]) validateSchema(schema, value);

  // The no-flow fixture must stay minimal: optional compiled-flow fields absent.
  assert.ok(!("envs" in minimalSnapshot.ir) && !("blocks" in minimalSnapshot.ir), "minimal FlowIR must omit compiled-flow fields");
  // The expansion fixture must exercise the real observable shape.
  const expansion = expandedInterfaceProjection.viewModel.interfaceExpansion;
  assert.ok(expansion && Array.isArray(expansion.target.steps), "expansion target must carry steps");
  assert.ok(expansion.steps.every((step) => Number.isInteger(step.index)), "expansion steps carry index");
  assert.equal(expansion.sequenceOps, null, "expansion sequenceOps may be null");

  const branches = [
    [controlFlowRequest, "ControlFlowProjectionRequest"],
    [stageMapRequest, "StageMapProjectionRequest"],
  ];
  for (const [candidate, expectedBranch] of branches) {
    const validBranches = ["ControlFlowProjectionRequest", "StageMapProjectionRequest"]
      .filter((schema) => ajv.getSchema(`${contractId}#/components/schemas/${schema}`)(candidate));
    assert.deepEqual(validBranches, [expectedBranch], "POST /api/project branches must stay mutually exclusive");
  }
  const mixedRequest = { ...controlFlowRequest, viewKind: "stageMap", stages: [] };
  assert.equal(
    ["ControlFlowProjectionRequest", "StageMapProjectionRequest"]
      .filter((schema) => ajv.getSchema(`${contractId}#/components/schemas/${schema}`)(mixedRequest)).length,
    0,
    "hybrid projection requests must not match either branch",
  );
});


test("source plan wire schemas retain pending paths and validate action/state separately", () => {
  const pending = { path: "UI ENV/src/Annotations/Example.tsx", status: "pending", kind: "file", lineCount: null };
  const emptyFile = { ...pending, status: "existing", lineCount: 0 };
  validateSchema("SourceClaim", pending);
  validateSchema("SourceClaim", emptyFile);
  for (const action of ["keep", "create", "modify", "deprecate", "delete", "move"]) {
    for (const status of ["pending", "in-progress", "completed", "blocked", "cancelled"]) {
      const change = {id: `${action}-${status}`, action, status, path: "UI ENV/src/Review/Example.tsx", reason: "计划",
        ...(action === "move" ? {target: pending.path, targetDesign: "_docs/_UI-ENV/Annotations/annotation-workflow.md"} : {})};
      validateSchema("SourceChange", change);
    }
  }
  const validateChange = ajv.getSchema(`${contractId}#/components/schemas/SourceChange`);
  assert.equal(validateChange({id:"bad",action:"move",status:"pending",path:"x",reason:"r"}), false);
  assert.equal(validateChange({id:"bad",action:"execute",status:"pending",path:"x",reason:"r"}), false);
});
