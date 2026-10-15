import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import Ajv2020 from "ajv/dist/2020.js";
import { parse } from "yaml";
import { createBackendServer } from "../../src/Gateway/server.ts";
import { compileFlow } from "../../src/Compiler/compileFlow.cjs";
import { publishProjectUpdate } from "../../src/Gateway/projectUpdates.ts";
// No more DesignReview store for contract tests; source annotations live in project source files.

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const contractPath = path.join(projectRoot, "_docs/bridge/app-bridge.openapi.yaml");
const contract = parse(fs.readFileSync(contractPath, "utf8"));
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

test("G-02 StageMap ControlPortOrder variants validate independently of live server", () => {
  const validateRequest = ajv.getSchema(`${contractId}#/components/schemas/StageMapProjectionRequest`);

  // Legacy form: canonical labels
  const legacyRequest = {
    name: "test-project",
    viewKind: "stageMap",
    stages: ["Start"],
    parentStage: null,
    controlPortOrder: {
      stage: "Start",
      inputs: ["start-event"],
      outputs: [{ eventLabel: "done", condition: "success" }],
    },
    controlPortOrderByIdentity: null,
  };
  assert.equal(validateRequest(legacyRequest), true, "legacy variant must validate");

  // Identity form via sibling field
  const identityRequest = {
    name: "test-project",
    viewKind: "stageMap",
    stages: ["Start"],
    parentStage: null,
    controlPortOrder: null,
    controlPortOrderByIdentity: {
      stage: "Start",
      inputs: [{ domain: "Start", interface: "initialize" }],
      outputs: [{ domain: "Start", interface: "complete", condition: "success" }],
    },
  };
  assert.equal(validateRequest(identityRequest), true, "identity variant must validate");

  // Both non-null must fail
  const bothNonNull = {
    name: "test-project",
    viewKind: "stageMap",
    stages: ["Start"],
    parentStage: null,
    controlPortOrder: {
      stage: "Start",
      inputs: ["start-event"],
      outputs: [{ eventLabel: "done", condition: "success" }],
    },
    controlPortOrderByIdentity: {
      stage: "Start",
      inputs: [{ domain: "Start", interface: "initialize" }],
      outputs: [{ domain: "Start", interface: "complete", condition: "success" }],
    },
  };
  assert.equal(validateRequest(bothNonNull), false, "both non-null must fail");

  // Malformed legacy: input not a string
  const malformedLegacyInput = {
    ...legacyRequest,
    controlPortOrder: {
      stage: "Start",
      inputs: [{ domain: "Start", interface: "x" }],
      outputs: [{ eventLabel: "done", condition: "success" }],
    },
  };
  assert.equal(validateRequest(malformedLegacyInput), false, "legacy input must be string");

  // Malformed identity: input missing interface
  const malformedIdentityInput = {
    ...identityRequest,
    controlPortOrderByIdentity: {
      stage: "Start",
      inputs: [{ domain: "Start" }],
      outputs: [{ domain: "Start", interface: "complete", condition: "success" }],
    },
  };
  assert.equal(validateRequest(malformedIdentityInput), false, "identity input missing interface must fail");

  // Malformed legacy: output with extra field
  const malformedLegacyOutputExtra = {
    ...legacyRequest,
    controlPortOrder: {
      stage: "Start",
      inputs: ["start-event"],
      outputs: [{ eventLabel: "done", condition: "success", unexpected: true }],
    },
  };
  assert.equal(validateRequest(malformedLegacyOutputExtra), false, "legacy output with extra field must fail");

  // Malformed identity: output missing condition
  const malformedIdentityOutput = {
    ...identityRequest,
    controlPortOrderByIdentity: {
      stage: "Start",
      inputs: [{ domain: "Start", interface: "initialize" }],
      outputs: [{ domain: "Start", interface: "complete" }],
    },
  };
  assert.equal(validateRequest(malformedIdentityOutput), false, "identity output missing condition must fail");

  // Malformed: controlPortOrder with extra top-level field
  const malformedTopLevel = {
    ...legacyRequest,
    controlPortOrder: {
      stage: "Start",
      inputs: ["start-event"],
      outputs: [{ eventLabel: "done", condition: "success" }],
      unexpected: true,
    },
  };
  assert.equal(validateRequest(malformedTopLevel), false, "controlPortOrder with extra top-level field must fail");

  // Null both remains valid
  const bothNull = {
    name: "test-project",
    viewKind: "stageMap",
    stages: ["Start"],
    parentStage: null,
    controlPortOrder: null,
    controlPortOrderByIdentity: null,
  };
  assert.equal(validateRequest(bothNull), true, "both null must validate");

  // Both omitted entirely must validate
  const bothOmitted = {
    name: "test-project",
    viewKind: "stageMap",
    stages: ["Start"],
    parentStage: null,
  };
  assert.equal(validateRequest(bothOmitted), true, "both omitted must validate");
});

test("G-02 StageMapProjection response requires controlPortOrderByIdentity field", () => {
  const validateResponse = ajv.getSchema(`${contractId}#/components/schemas/StageMapProjection`);

  // Response missing the new field must fail
  const missingField = {
    modelVersion: 4,
    stages: [],
    parentStage: null,
    topology: {
      navigation: {},
      ids: { nodes: {}, inputs: {}, outputs: {} },
      stages: [],
      stageIns: {},
      exitsByStage: {},
      stageOuts: {},
      links: [],
      inputKinds: {},
      stageInContracts: {},
    },
    parentTopology: null,
    tabGroups: [],
    controlPortOrder: null,
  };
  assert.equal(validateResponse(missingField), false, "response missing controlPortOrderByIdentity must fail");

  // Response with null controlPortOrderByIdentity must pass
  const withNull = {
    ...missingField,
    controlPortOrderByIdentity: null,
  };
  assert.equal(validateResponse(withNull), true, "response with null controlPortOrderByIdentity must validate");

  // Response with object controlPortOrderByIdentity must pass
  const withObject = {
    ...missingField,
    controlPortOrderByIdentity: {
      stage: "Start",
      inputs: [{ domain: "Start", interface: "initialize" }],
      outputs: [{ domain: "Start", interface: "complete", condition: "ok" }],
    },
  };
  assert.equal(validateResponse(withObject), true, "response with object controlPortOrderByIdentity must validate");
});

test("G-02 projectRequest validation rejects before loadProject", async () => {
  const { projectRequest } = await import("../../src/Workspace/projectRequest.ts");

  // Malformed legacy controlPortOrder: input not a string → 400 before load
  const malformedLegacy = await projectRequest({
    name: "impossible-project-xyz-999",
    viewKind: "stageMap",
    stages: ["Start"],
    controlPortOrder: {
      stage: "Start",
      inputs: [{ domain: "Start", interface: "x" }],
      outputs: [{ eventLabel: "done", condition: "ok" }],
    },
  });
  assert.equal(malformedLegacy.status, 400, "malformed legacy input type must be rejected");

  // Malformed identity controlPortOrderByIdentity: missing required field → 400 before load
  const malformedIdentity = await projectRequest({
    name: "impossible-project-xyz-999",
    viewKind: "stageMap",
    stages: ["Start"],
    controlPortOrderByIdentity: {
      stage: "Start",
      inputs: [{ domain: "Start" }],
      outputs: [{ domain: "Start", interface: "complete", condition: "ok" }],
    },
  });
  assert.equal(malformedIdentity.status, 400, "malformed identity input missing field must be rejected");

  // Both non-null → 400 before load
  const bothNonNull = await projectRequest({
    name: "impossible-project-xyz-999",
    viewKind: "stageMap",
    stages: ["Start"],
    controlPortOrder: {
      stage: "Start",
      inputs: ["start"],
      outputs: [{ eventLabel: "done", condition: "ok" }],
    },
    controlPortOrderByIdentity: {
      stage: "Start",
      inputs: [{ domain: "Start", interface: "initialize" }],
      outputs: [{ domain: "Start", interface: "complete", condition: "ok" }],
    },
  });
  assert.equal(bothNonNull.status, 400, "both fields non-null must be rejected");

  // Valid legacy shape: passes validation, fails downstream project load → not 400
  const validLegacy = await projectRequest({
    name: "impossible-project-xyz-999",
    viewKind: "stageMap",
    stages: ["Start"],
    controlPortOrder: {
      stage: "Start",
      inputs: ["start"],
      outputs: [{ eventLabel: "done", condition: "ok" }],
    },
  });
  assert.notEqual(validLegacy.status, 400, "valid legacy shape must pass request validation");

  // Valid identity shape: passes validation, fails downstream → not 400
  const validIdentity = await projectRequest({
    name: "impossible-project-xyz-999",
    viewKind: "stageMap",
    stages: ["Start"],
    controlPortOrderByIdentity: {
      stage: "Start",
      inputs: [{ domain: "Start", interface: "initialize" }],
      outputs: [{ domain: "Start", interface: "complete", condition: "ok" }],
    },
  });
  assert.notEqual(validIdentity.status, 400, "valid identity shape must pass request validation");

  // Both omitted: passes validation, fails downstream → not 400
  const bothOmitted = await projectRequest({
    name: "impossible-project-xyz-999",
    viewKind: "stageMap",
    stages: ["Start"],
  });
  assert.notEqual(bothOmitted.status, 400, "both omitted must pass request validation");
});

test("OpenAPI 3.1 App Bridge contract matches live Backend routes and payloads", async (t) => {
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

  const server = createBackendServer();
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const origin = `http://127.0.0.1:${address.port}`;

  const catalogResponse = await fetch(`${origin}/api/projects`);
  assert.equal(catalogResponse.status, 200);
  const catalog = await catalogResponse.json();
  validateSchema("ProjectCatalog", catalog);
  const projectName = path.basename(projectRoot);
  assert.ok(catalog.projects.includes(projectName), `project catalog must include ${projectName}`);

  const snapshotResponse = await fetch(`${origin}/api/project?name=${encodeURIComponent(projectName)}`);
  assert.equal(snapshotResponse.status, 200);
  const snapshot = await snapshotResponse.json();
  validateSchema("ProjectSnapshot", snapshot);
  assert.equal(snapshot.ir?.hasFlow, snapshot.hasFlow);
  // Snapshot assertion: actual count is 14 pending source errors after fixing malformed U-03 source-claim paragraph;
  // docs validation remains ok=false with 43 errors (known unrelated failures).
  // Pending diagnostics must be included in overall errors (subset, not equal).
  assert.equal(snapshot.pendingSourceErrors.length, 14);
  assert.ok(snapshot.pendingSourceErrors.every(error => snapshot.errors.includes(error)));
  const designFiles = snapshot.environments.flatMap(env => env.parts.domains.flatMap(domain => domain.documents || []));
  const pendingClaims = designFiles.flatMap(doc => doc.sourceClaims || []).filter(claim => claim.status === "pending");
  assert.equal(pendingClaims.length, 9, "all nine declared future files must survive the live snapshot");
  assert.ok(pendingClaims.every(claim => claim.lineCount === null && claim.kind === "file"));
  const plans = designFiles.flatMap(doc => doc.sourceChanges || []);
  assert.equal(plans.filter(plan => plan.action === "move").length, 8);
  assert.equal(plans.filter(plan => plan.action === "delete").length, 1);
  assert.ok(plans.every(plan => plan.status === "pending"));
  for (const plan of plans) {
    validateSchema("SourceChange", plan);
    assert.ok(fs.existsSync(path.join(projectRoot, plan.path)), "reading a planned operation must not execute it");
    if (plan.action === "move") assert.equal(fs.existsSync(path.join(projectRoot, plan.target)), false);
  }
  pendingClaims.forEach(claim => validateSchema("SourceClaim", claim));


  // Annotation view: GET /api/annotations returns {sourceRevision, annotations}
  // with source-owned keys, document targets, and optional flow targets.
  const annotationRead = await fetch(`${origin}/api/annotations?project=${encodeURIComponent(projectName)}`);
  assert.equal(annotationRead.status, 200);
  const annotationResponse = await annotationRead.json();
  validateSchema("AnnotationView", annotationResponse);
  assert.equal(typeof annotationResponse.sourceRevision, "string");
  assert.ok(annotationResponse.sourceRevision.length > 0);
  assert.ok(Array.isArray(annotationResponse.annotations));
  for (const annotation of annotationResponse.annotations) {
    validateSchema("SourceAnnotation", annotation);
    assert.equal(typeof annotation.annotationKey, "string");
    assert.ok(annotation.annotationKey.length > 0);
    assert.ok(annotation.documentTarget);
    assert.equal(typeof annotation.documentTarget.sourceFile, "string");
    assert.ok(annotation.documentTarget.sourceFile.length > 0);
    assert.ok(annotation.documentTarget.anchorRange);
    assert.equal(typeof annotation.documentTarget.anchorRange.start, "number");
    assert.equal(typeof annotation.documentTarget.anchorRange.end, "number");
  }

  // Missing/invalid project parameter → 400
  const annotationMissingParam = await fetch(`${origin}/api/annotations`);
  assert.equal(annotationMissingParam.status, 400);
  validateSchema("ProjectReadError", await annotationMissingParam.json());

  // Missing project → 404
  const annotationMissingProject = await fetch(`${origin}/api/annotations?project=__app-bridge-contract-annotation-missing__`);
  assert.equal(annotationMissingProject.status, 404);
  validateSchema("ProjectReadError", await annotationMissingProject.json());

  // POST /api/annotations with stale sourceRevision → 409
  const staleChoice = {
    project: projectName,
    sourceRevision: "stale-revision-that-will-never-match",
    annotationKey: "any-key",
    solutionId: "any-solution",
  };
  validateSchema("AnnotationChoiceRequest", staleChoice);
  const staleChoiceResponse = await fetch(`${origin}/api/annotations`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(staleChoice),
  });
  assert.equal(staleChoiceResponse.status, 409);
  validateSchema("ErrorEnvelope", await staleChoiceResponse.json());

  // POST with invalid annotationKey → 422
  const invalidKeyChoice = {
    project: projectName,
    sourceRevision: annotationResponse.sourceRevision,
    annotationKey: "nonexistent-annotation-key",
    solutionId: null,
  };
  const invalidKeyResponse = await fetch(`${origin}/api/annotations`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(invalidKeyChoice),
  });
  assert.equal(invalidKeyResponse.status, 422);
  validateSchema("ErrorEnvelope", await invalidKeyResponse.json());

  // POST with invalid JSON → 400
  const invalidJsonChoice = await fetch(`${origin}/api/annotations`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{",
  });
  assert.equal(invalidJsonChoice.status, 400);
  validateSchema("ErrorEnvelope", await invalidJsonChoice.json());

  // POST with malformed body → 400
  const malformedChoice = await fetch(`${origin}/api/annotations`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({}),
  });
  assert.equal(malformedChoice.status, 400);
  validateSchema("ErrorEnvelope", await malformedChoice.json());

  // A source without a controlled-flow block yields the minimal observable FlowIR.
  const noFlowIr = compileFlow("# 没有 controlled-flow 块\n").ir;
  validateSchema("FlowIR", noFlowIr);
  assert.equal(noFlowIr.hasFlow, false);
  assert.ok(!("envs" in noFlowIr) && !("blocks" in noFlowIr), "no-flow FlowIR must stay minimal");
  const validateFlowIR = ajv.getSchema(`${contractId}#/components/schemas/FlowIR`);
  assert.equal(snapshot.ir?.hasFlow, true, "project snapshot should exercise the compiled FlowIR branch");
  const incompleteCompiledIr = structuredClone(snapshot.ir);
  delete incompleteCompiledIr.envs;
  assert.equal(validateFlowIR(incompleteCompiledIr), false, "compiled FlowIR must require its analysis fields");
  assert.equal(validateFlowIR({ ...noFlowIr, envs: [] }), false, "no-flow FlowIR must reject compiled-only fields");
  assert.equal(validateFlowIR({ ...snapshot.ir, alts: [] }), false, "compiled FlowIR must omit no-flow alts");

  const missingResponse = await fetch(`${origin}/api/project?name=__app-bridge-contract-missing__`);
  assert.equal(missingResponse.status, 404);
  validateSchema("ProjectReadError", await missingResponse.json());

  const controlRequest = {
    name: projectName,
    viewState: { openStages: [], activeTabs: null, collapsedEnvs: [] },
  };
  validateSchema("ControlFlowProjectionRequest", controlRequest);
  const controlResponse = await fetch(`${origin}/api/project`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(controlRequest),
  });
  assert.equal(controlResponse.status, 200);
  const flowProjection = await controlResponse.json();
  validateSchema("ControlFlowProjection", flowProjection);
  assert.equal(flowProjection.viewModel.modelVersion, 4);

  const stageKey = Object.keys(snapshot.ir?.stageMapTopologies || {})[0];
  assert.ok(stageKey, "project snapshot needs at least one StageMap page for contract coverage");
  const stageRequest = {
    name: projectName,
    viewKind: "stageMap",
    stages: JSON.parse(stageKey),
    parentStage: null,
    controlPortOrder: null,
    controlPortOrderByIdentity: null,
  };
  validateSchema("StageMapProjectionRequest", stageRequest);
  const stageResponse = await fetch(`${origin}/api/project`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(stageRequest),
  });
  assert.equal(stageResponse.status, 200);
  const stageProjection = await stageResponse.json();
  validateSchema("StageMapProjection", stageProjection);
  assert.equal(stageProjection.modelVersion, 4);
  assert.ok(typeof stageProjection.topology.inputKinds === "object" && stageProjection.topology.inputKinds !== null);
  assert.ok(typeof stageProjection.topology.stageInContracts === "object" && stageProjection.topology.stageInContracts !== null);

  // G-02 StageMap wire-contract increment: legacy port order variant
  const legacyPortOrderRequest = {
    ...stageRequest,
    controlPortOrder: {
      stage: "Start",
      inputs: ["start"],
      outputs: [{ eventLabel: "done", condition: "ok" }],
    },
    controlPortOrderByIdentity: null,
  };
  validateSchema("StageMapProjectionRequest", legacyPortOrderRequest);
  const legacyPortOrderResponse = await fetch(`${origin}/api/project`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(legacyPortOrderRequest),
  });
  assert.equal(legacyPortOrderResponse.status, 200);
  const legacyPortOrderProjection = await legacyPortOrderResponse.json();
  validateSchema("StageMapProjection", legacyPortOrderProjection);
  assert.ok(legacyPortOrderProjection.controlPortOrder);
  assert.equal(legacyPortOrderProjection.controlPortOrder.inputs[0], "start");

  // G-02 StageMap wire-contract increment: identity port order variant
  const identityPortOrderRequest = {
    ...stageRequest,
    controlPortOrder: null,
    controlPortOrderByIdentity: {
      stage: "Start",
      inputs: [{ domain: "Start", interface: "initialize" }],
      outputs: [{ domain: "Start", interface: "complete", condition: "ok" }],
    },
  };
  validateSchema("StageMapProjectionRequest", identityPortOrderRequest);
  const identityPortOrderResponse = await fetch(`${origin}/api/project`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(identityPortOrderRequest),
  });
  assert.equal(identityPortOrderResponse.status, 200);
  const identityPortOrderProjection = await identityPortOrderResponse.json();
  validateSchema("StageMapProjection", identityPortOrderProjection);
  assert.ok(identityPortOrderProjection.controlPortOrderByIdentity);
  assert.ok(identityPortOrderProjection.controlPortOrderByIdentity.inputs[0].domain);
  assert.ok(identityPortOrderProjection.controlPortOrderByIdentity.outputs[0].domain);

  const invalidStageResponse = await fetch(`${origin}/api/project`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ...stageRequest, stages: ["__unknown_stage__"] }),
  });
  assert.equal(invalidStageResponse.status, 422);
  validateSchema("ProjectionError", await invalidStageResponse.json());

  // POST /api/project is a strict oneOf: reject hybrid branches and fields the
  // OpenAPI schemas explicitly disallow before doing any projection work.
  const invalidProjectionRequests = [
    { ...controlRequest, viewKind: "stageMap", stages: [] },
    { ...controlRequest, unexpected: true },
    { ...controlRequest, viewState: { ...controlRequest.viewState, unexpected: true } },
    { ...stageRequest, viewState: controlRequest.viewState },
    { ...stageRequest, controlPortOrder: { stage: "x", inputs: [], outputs: [], unexpected: true } },
  ];
  for (const invalidRequest of invalidProjectionRequests) {
    const response = await fetch(`${origin}/api/project`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(invalidRequest),
    });
    assert.equal(response.status, 400, `invalid request must be rejected: ${JSON.stringify(invalidRequest)}`);
    validateSchema("ErrorEnvelope", await response.json());
  }

  // Interface expansion branch: target carries steps, expansion steps carry index,
  // and sequenceOps may be null.
  const envDoc = (snapshot.environments || []).find((env) =>
    (env.parts?.domains || []).some((domain) => (domain.interfaces || []).length),
  );
  assert.ok(envDoc, "project documents need at least one declared interface");
  const domainDoc = envDoc.parts.domains.find((domain) => (domain.interfaces || []).length);
  const ifaceSig = domainDoc.interfaces[0].sig;
  const expandResponse = await fetch(`${origin}/api/project`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      name: projectName,
      viewState: {
        openStages: [],
        collapsedEnvs: [],
        expandedInterface: { envName: envDoc.name, domain: domainDoc.name, interface: ifaceSig },
      },
    }),
  });
  assert.equal(expandResponse.status, 200);
  const expandedProjection = await expandResponse.json();
  validateSchema("ControlFlowProjection", expandedProjection);
  const expansion = expandedProjection.viewModel.interfaceExpansion;
  assert.ok(expansion, "expanded interface must be projected");
  assert.ok(Array.isArray(expansion.target.steps), "expansion target must carry steps");
  assert.ok(expansion.steps.every((step) => Number.isInteger(step.index)), "expansion steps carry index");

  const invalidJsonResponse = await fetch(`${origin}/api/project`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{",
  });
  assert.equal(invalidJsonResponse.status, 400);
  validateSchema("ErrorEnvelope", await invalidJsonResponse.json());

  // Real selection write-back: select a solution for an actual annotation
  if (annotationResponse.annotations.length > 0) {
    const firstAnnotation = annotationResponse.annotations[0];
    if (firstAnnotation.solutions.length > 0) {
      const solutionId = firstAnnotation.solutions[0].id;
      const choiceRequest = {
        project: projectName,
        sourceRevision: annotationResponse.sourceRevision,
        annotationKey: firstAnnotation.annotationKey,
        solutionId,
      };
      validateSchema("AnnotationChoiceRequest", choiceRequest);
      const selectResponse = await fetch(`${origin}/api/annotations`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(choiceRequest),
      });
      assert.equal(selectResponse.status, 200);
      const updatedView = await selectResponse.json();
      validateSchema("AnnotationView", updatedView);
      assert.equal(typeof updatedView.sourceRevision, "string");
      assert.ok(updatedView.sourceRevision.length > 0);
      // Verify the selection was persisted
      const selectedAnnotation = updatedView.annotations.find(
        (a) => a.annotationKey === firstAnnotation.annotationKey,
      );
      assert.equal(selectedAnnotation.selectedSolutionId, solutionId);
    }
  }

  const streamResponse = await fetch(`${origin}/api/project/updates`);
  assert.equal(streamResponse.status, 200);
  assert.match(streamResponse.headers.get("content-type") || "", /^text\/event-stream/);
  const reader = streamResponse.body.getReader();
  t.after(() => reader.cancel().catch(() => {}));
  const decoder = new TextDecoder();
  const initial = await reader.read();
  assert.match(decoder.decode(initial.value), /: connected\n\n/);
  publishProjectUpdate(projectName);
  let eventText = "";
  while (!eventText.includes("event: project-update\n")) {
    const chunk = await reader.read();
    assert.equal(chunk.done, false, "SSE stream closed before update event");
    eventText += decoder.decode(chunk.value);
  }
  assert.match(eventText, /event: project-update\ndata: /);
  const eventData = eventText.match(/data: (.+)\n\n/);
  assert.ok(eventData, "project-update event must contain one JSON data line");
  validateSchema("ProjectUpdate", JSON.parse(eventData[1]));
  await reader.cancel();
});
