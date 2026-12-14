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
      await symlink(path.join(sourceProject, directory), path.join(fixture, directory), "dir");
    }

    const [{ registerSuperworkMcpTools }, { registerProjectRoadmapMcpTools }, roadmap] = await Promise.all([
      import("../../../Backend/src/ProjectData/superworkMcp.ts"),
      import("../../../Backend/src/ProjectData/roadmapMcp.ts"),
      import("../../../Backend/src/ProjectData/roadmapService.ts"),
    ]);
    const tools = new Map();
    const server = { registerTool(name, _definition, handler) { tools.set(name, handler); } };
    registerSuperworkMcpTools(server);
    registerProjectRoadmapMcpTools(server);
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
    task.acceptanceEvidence = Array.from({ length: 500 }, (_, index) => `${index}: ${"historical evidence ".repeat(80)}`);
    await writeFile(path.join(fixture, ".Superwork/roadmap.json"), `${JSON.stringify(roadmapDocument, null, 2)}\n`);
    const compactTask = await payload("read_project_task", { projectKey: "fixture", taskId: task.id });
    assert.equal("acceptanceEvidence" in compactTask.task, false);
    const fullTask = await payload("read_project_task", { projectKey: "fixture", taskId: task.id, evidence: "full" });
    assert.ok(Buffer.byteLength(JSON.stringify(compactTask)) * 100 < Buffer.byteLength(JSON.stringify(fullTask)));

    const testEntry = JSON.parse(await readFile(path.join(fixture, ".Superwork/test.json"), "utf8")).testCatalog.domains[0];
    const tests = await payload("read_project_tests", { projectKey: "fixture", domainId: testEntry.targets[0].id, limit: 1 });
    assert.equal(tests.tests.length, 1);
    const singleTest = await payload("read_entity", { projectKey: "fixture", target: { kind: "test", id: testEntry.id } });
    assert.equal(singleTest.entity.id, testEntry.id);
    assert.equal(Array.isArray(singleTest.entity.targets), true);

    const changedStatus = "completed";
    await roadmap.applyProjectRoadmapPatch("fixture", [
      { op: "reorder_tasks", taskIds: [...roadmapDocument.launchPlans.current.tasks].reverse().map(item => item.id) },
      { op: "set_task_status", taskId: task.id, status: changedStatus },
    ]);
    assert.equal((await roadmap.readProjectTask("fixture", task.id)).task.status, changedStatus);

    const beforeRejectedChange = await readFile(path.join(fixture, ".Superwork/roadmap.json"), "utf8");
    const referencedMilestoneId = task.milestoneIds[0];
    await assert.rejects(roadmap.applyProjectRoadmapPatch("fixture", [{ op: "remove_milestone", milestoneId: referencedMilestoneId }]));
    assert.equal(await readFile(path.join(fixture, ".Superwork/roadmap.json"), "utf8"), beforeRejectedChange);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
