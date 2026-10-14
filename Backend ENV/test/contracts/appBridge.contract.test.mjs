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
import { clearAnnotationSet, replaceAnnotationSet } from "../../src/DesignReview/store.ts";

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

test("OpenAPI 3.1 App Bridge contract matches live Backend routes and payloads", async (t) => {
  assert.equal(contract.openapi, "3.1.0");
  assert.equal(contract.info.version, "Alpha 1.0.001");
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
  assert.equal(snapshot.pendingSourceErrors.length, 10);
  assert.deepEqual(snapshot.pendingSourceErrors, snapshot.errors);
  const designFiles = snapshot.environments.flatMap(env => env.parts.domains.flatMap(domain => domain.documents || []));
  const pendingClaims = designFiles.flatMap(doc => doc.sourceClaims || []).filter(claim => claim.status === "pending");
  assert.equal(pendingClaims.length, 7, "all seven declared future files must survive the live snapshot");
  assert.ok(pendingClaims.every(claim => claim.lineCount === null && claim.kind === "file"));
  const plans = designFiles.flatMap(doc => doc.sourceChanges || []);
  assert.equal(plans.filter(plan => plan.action === "move").length, 6);
  assert.equal(plans.filter(plan => plan.action === "delete").length, 1);
  assert.ok(plans.every(plan => plan.status === "pending"));
  for (const plan of plans) {
    validateSchema("SourceChange", plan);
    assert.ok(fs.existsSync(path.join(projectRoot, plan.path)), "reading a planned operation must not execute it");
    if (plan.action === "move") assert.equal(fs.existsSync(path.join(projectRoot, plan.target)), false);
  }
  pendingClaims.forEach(claim => validateSchema("SourceClaim", claim));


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

  const annotationProject = `${projectName}-contract-${process.pid}`;
  t.after(() => clearAnnotationSet(annotationProject));
  const emptyAnnotations = await fetch(`${origin}/api/annotations?project=${encodeURIComponent(annotationProject)}`);
  assert.equal(emptyAnnotations.status, 200);
  validateSchema("AnnotationView", await emptyAnnotations.json());
  const seededSet = replaceAnnotationSet({
    project: annotationProject,
    annotations: [{
      id: "contract-annotation",
      message: "Contract test annotation",
      target: { domain: "Context" },
      solutions: [{ id: "solution-a", title: "A", description: "First option" }],
    }],
  });
  const annotationRead = await fetch(`${origin}/api/annotations?project=${encodeURIComponent(annotationProject)}`);
  assert.equal(annotationRead.status, 200);
  validateSchema("AnnotationView", await annotationRead.json());

  const selectionRequest = {
    project: annotationProject,
    setId: seededSet.id,
    annotationId: "contract-annotation",
    solutionId: "solution-a",
  };
  validateSchema("AnnotationSelectionRequest", selectionRequest);
  for (let selection = 0; selection < 2; selection += 1) {
    const selected = await fetch(`${origin}/api/annotations`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(selectionRequest),
    });
    assert.equal(selected.status, 200);
    validateSchema("AnnotationView", await selected.json());
  }
  const invalidSelection = await fetch(`${origin}/api/annotations`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({}),
  });
  assert.equal(invalidSelection.status, 400);
  validateSchema("ErrorEnvelope", await invalidSelection.json());
  const extraSelectionField = await fetch(`${origin}/api/annotations`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ...selectionRequest, visibility: "hidden" }),
  });
  assert.equal(extraSelectionField.status, 400);
  validateSchema("ErrorEnvelope", await extraSelectionField.json());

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
