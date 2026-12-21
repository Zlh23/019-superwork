import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

test("MCP reads stay scoped and ID roadmap edits are atomic", async () => {
  const sourceProject = fileURLToPath(new URL("../../../", import.meta.url));
  const root = await mkdtemp(path.join(os.tmpdir(), "superwork-mcp-scope-"));
  const fixture = path.join(root, "fixture");
  process.env.SUPERWORK_PROJECTS_ROOT = root;
  try {
    await mkdir(fixture, { recursive: true });
    await cp(path.join(sourceProject, ".Superwork"), path.join(fixture, ".Superwork"), { recursive: true });
    for (const directory of ["Backend", "Frontend", "Agent"]) {
      await symlink(path.join(sourceProject, directory), path.join(fixture, directory), process.platform === "win32" ? "junction" : "dir");
    }

    const [{ registerSuperworkMcpTools }, roadmapMcp, roadmap] = await Promise.all([
      import("../../../Backend/src/ProjectData/superworkMcp.ts"),
      import("../../../Backend/src/ProjectData/roadmapMcp.ts"),
      import("../../../Backend/src/ProjectData/roadmapService.ts"),
    ]);
    const tools = new Map();
    const server = { registerTool(name, _definition, handler) { tools.set(name, handler); } };
    registerSuperworkMcpTools(server);
    roadmapMcp.registerProjectRoadmapMcpTools(server);
    const payload = async (tool, input) => {
      const response = await tools.get(tool)(input);
      assert.equal(response.isError, false, JSON.stringify(response));
      return JSON.parse(response.content[0].text);
    };

    const map = await payload("read_project_map", { projectKey: "fixture" });
    assert.equal("testCatalog" in map, false);
    assert.equal("graph" in map, false);
    assert.ok(map.environments.every(environment => environment.domains.every(domain => Array.isArray(domain.features))));

    const roadmapDocument = JSON.parse(await readFile(path.join(fixture, ".Superwork/roadmap.json"), "utf8"));
    const task = roadmapDocument.launchPlans.current.tasks[0];
    assert.ok(tools.has("complete_project_task"), "task completion test gate is registered");
    const registeredTargets = task.testTargets;
    const registeredStatus = task.status;
    task.status = "planned";
    task.testTargets = [];
    await writeFile(path.join(fixture, ".Superwork/roadmap.json"), `${JSON.stringify(roadmapDocument, null, 2)}\n`);
    const noScope = await tools.get("complete_project_task")({ projectKey: "fixture", taskId: task.id });
    assert.equal(noScope.isError, true);
    assert.match(noScope.content[0].text, /没有登记测试范围/u);
    assert.equal((await roadmap.readProjectTask("fixture", task.id)).task.status, "planned");
    task.testTargets = registeredTargets;
    task.status = "planned";
    await writeFile(path.join(fixture, ".Superwork/roadmap.json"), `${JSON.stringify(roadmapDocument, null, 2)}\n`);
    for (const state of ["failed", "review", "untested"]) {
      await assert.rejects(roadmapMcp.completeTaskWithTestReport("fixture", task.id, {
        scope: { kind: "task", id: task.id }, runId: `blocked-${state}`, state, complete: true,
        summary: { total: 1, passed: 0, failed: state === "failed" ? 1 : 0, review: state === "review" ? 1 : 0, untested: state === "untested" ? 1 : 0 },
      }));
      assert.equal((await roadmap.readProjectTask("fixture", task.id)).task.status, "planned");
    }
    const passedRunId = "passed-task-run";
    const completion = await roadmapMcp.completeTaskWithTestReport("fixture", task.id, {
      scope: { kind: "task", id: task.id }, runId: passedRunId, state: "passed", complete: true,
      summary: { total: 1, passed: 1, failed: 0, review: 0, untested: 0 },
    });
    assert.equal(completion.status, "completed");
    assert.equal((await roadmap.readProjectTask("fixture", task.id)).task.status, "completed");
    await assert.rejects(roadmapMcp.completeTaskWithTestReport("fixture", task.id, {
      scope: { kind: "task", id: task.id }, runId: "duplicate", state: "passed", complete: true,
      summary: { total: 1, passed: 1, failed: 0, review: 0, untested: 0 },
    }), /已完成/u);
    task.status = registeredStatus;
    await writeFile(path.join(fixture, ".Superwork/roadmap.json"), `${JSON.stringify(roadmapDocument, null, 2)}\n`);
    task.acceptanceEvidence = Array.from({ length: 500 }, (_, index) => `${index}: ${"historical evidence ".repeat(80)}`);
    await writeFile(path.join(fixture, ".Superwork/roadmap.json"), `${JSON.stringify(roadmapDocument, null, 2)}\n`);
    const compactTask = await payload("read_project_task", { projectKey: "fixture", taskId: task.id });
    assert.equal("acceptanceEvidence" in compactTask.task, false);
    const fullTask = await payload("read_project_task", { projectKey: "fixture", taskId: task.id, evidence: "full" });
    assert.ok(Buffer.byteLength(JSON.stringify(compactTask)) * 100 < Buffer.byteLength(JSON.stringify(fullTask)));

    const testEntry = JSON.parse(await readFile(path.join(fixture, ".Superwork/test.json"), "utf8")).testCatalog.features[0];
    const tests = await payload("read_project_tests", { projectKey: "fixture", domainId: testEntry.owner.domainId, limit: 1 });
    assert.equal(tests.tests.length, 1);
    const singleTest = await payload("read_entity", { projectKey: "fixture", target: { kind: "test", id: testEntry.id } });
    assert.equal(singleTest.entity.id, testEntry.id);
    assert.equal(Array.isArray(singleTest.entity.targets), true);

    const compactContext = await payload("read_task_context", { projectKey: "fixture", taskId: task.id });
    assert.equal(compactContext.evidenceCount, 500);
    for (const key of ["documents", "historicalEvidence", "selectedTests", "currentTests"]) assert.equal(key in compactContext, false);
    const found = await payload("find_project_work", { projectKey: "fixture", query: task.title });
    assert.equal(found.tasks.find(item => item.id === task.id)?.milestones[0].id, task.milestoneIds[0]);
    const context = await payload("read_task_context", { projectKey: "fixture", taskId: task.id, include: ["documents", "tests", "evidence"] });
    assert.equal(context.historicalEvidence.total, 500);
    assert.equal(context.historicalEvidence.items.length, 3);
    assert.ok(context.historicalEvidence.items.every(item => item.truncated));
    assert.deepEqual(context.task.acceptanceCriteria, task.acceptanceCriteria);
    assert.equal(context.documents.length, task.relatedDocuments.length);
    assert.equal(context.milestones[0].id, task.milestoneIds[0]);
    assert.equal(context.currentTests.targets.length, task.testTargets.length);
    assert.ok((await tools.get("read_task_context")({ projectKey: "fixture", taskId: "does-not-exist" })).isError);
    const relations = await payload("read_document_relations", { projectKey: "fixture", depth: 1,
      target: { kind: "interface", domainId: "project-data", id: "superwork-mcp-api" } });
    assert.ok(relations.edges.some(e => e.from === "external:external-agent" && e.to === "domain:project-data"));
    assert.ok(relations.edges.every(e => e.interfaceId === "superwork-mcp-api"));

    const original = structuredClone(task);
    const writePlan = () => writeFile(path.join(fixture, ".Superwork/roadmap.json"), JSON.stringify(roadmapDocument));
    const readContext = () => payload("read_task_context", { projectKey: "fixture", taskId: task.id, include: ["documents", "tests"] });
    task.relatedDocuments = [];
    task.testTargets = [];
    await writePlan();
    const empty = await readContext();
    assert.deepEqual(empty.documents, []);
    assert.deepEqual(empty.currentTests.targets, []);
    task.relatedDocuments = [{ kind: "domain", id: "absent" }];
    await writePlan();
    assert.equal((await readContext()).documents[0].missing, true);
    Object.assign(task, original);
    await writePlan();

    const changedStatus = "planned";
    const receipt = await roadmap.applyProjectRoadmapPatch("fixture", [
      { op: "reorder_tasks", taskIds: [...roadmapDocument.launchPlans.current.tasks].reverse().map(item => item.id) },
      { op: "set_task_status", taskId: task.id, status: changedStatus },
    ]);
    assert.equal(receipt.changed[1].status, changedStatus);
    assert.equal((await roadmap.readProjectTask("fixture", task.id)).task.status, changedStatus);

    const beforeRejectedChange = await readFile(path.join(fixture, ".Superwork/roadmap.json"), "utf8");
    const referencedMilestoneId = task.milestoneIds[0];
    await assert.rejects(roadmap.applyProjectRoadmapPatch("fixture", [{ op: "remove_milestone", milestoneId: referencedMilestoneId }]));
    assert.equal(await readFile(path.join(fixture, ".Superwork/roadmap.json"), "utf8"), beforeRejectedChange);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("relations follow registered directions, handle cycles and distinguish Feature ownership", async () => {
  const { recordedRelations } = await import("../../../Backend/src/ProjectData/agentContext.ts");
  const target = { kind: "feature", domainId: "a", id: "f" };
  const snapshot = { environments: [{ domains: [{ id: "a", features: [{ id: "f" }] }] }],
    project: { projectGraph: { communications: [["a","b"],["b","c"],["c","a"],["a","b"]].map(([from,to]) =>
      ({ callerDomainId: from, definitionDomainId: to, interfaceId: from + to })) } } };
  const document = { launchPlans: { current: { tasks: [{ id: "t", relatedDocuments: [target] }] } } };
  const read = depth => recordedRelations(snapshot, document, target, depth);
  assert.equal(read(1).edges.length, 2);
  assert.equal(read(5).edges.length, 3);
  assert.equal(read(5).edges.find(e => e.interfaceId === "bc").hop, 2);
  assert.equal(read(1).tasks[0].taskId, "t");
  assert.match(read(1).scope, /不代表/u);
  snapshot.project.projectGraph.communications = [];
  assert.match(read(1).notice, /不能据此/u);
});
