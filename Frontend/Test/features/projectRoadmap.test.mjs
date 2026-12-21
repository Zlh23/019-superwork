import assert from "node:assert/strict";
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  applyProjectRoadmapPatch,
  finalizeProjectRelease,
  listEarlierGitHubLaunchVersions,
  listGitHubLaunchVersions,
  listPreviousGitHubLaunchVersion,
  readGitHubLaunchPlan,
  readProjectRoadmap,
  RoadmapError,
} from "../../../Backend/src/ProjectData/roadmapService.ts";

const initialDocument = {
  schemaVersion: 6,
  roadmap: { milestones: [{ id: "build-workbench", title: "Build the workbench", details: "Support project planning.", status: "current" }] },
  launchPlans: {
    current: {
      summary: "紧凑版本计划",
      overview: "Ship a compact plan",
      milestoneIds: ["build-workbench"],
      tasks: [{
        id: "add-structured-data",
        title: "Add structured data",
        details: "Store the version plan.",
        milestoneIds: ["build-workbench"],
        acceptanceCriteria: ["The current plan validates and persists."],
        status: "planned",
        relatedDocuments: [],
        testTargets: [{ kind: "project" }],
        acceptanceEvidence: [],
      }],
    },
  },
};

async function useFixture(t, name, projectKey = "fixture") {
  const root = await mkdtemp(path.join(os.tmpdir(), `superwork-${name}-`));
  const previousRoot = process.env.SUPERWORK_PROJECTS_ROOT;
  process.env.SUPERWORK_PROJECTS_ROOT = root;
  await mkdir(path.join(root, projectKey, ".Superwork"), { recursive: true });
  await mkdir(path.join(root, projectKey, ".Superwork", "environments"), { recursive: true });
  await writeFile(path.join(root, projectKey, ".Superwork", "project.json"), JSON.stringify({
    schemaVersion: 8,
    id: projectKey,
    name: "Roadmap Fixture",
    purposeMarkdown: "A project workbench.",
    startupInstructionsMarkdown: "Fixture project.",
    environmentIds: ["core"],
    projectGraph: { environments: [{ id: "core", name: "Core" }], externalEnvironments: [], domains: [], interfaces: [], callbackRelations: [] },
  }));
  await writeFile(path.join(root, projectKey, ".Superwork", "environments", "core.json"), JSON.stringify({
    id: "core", name: "Core", file: "environments/core.json", introduction: "Test fixture.", deploymentConfigs: [], domainIds: [],
  }));
  t.after(async () => {
    if (previousRoot === undefined) delete process.env.SUPERWORK_PROJECTS_ROOT;
    else process.env.SUPERWORK_PROJECTS_ROOT = previousRoot;
    await rm(root, { recursive: true, force: true });
  });
  return { root, projectKey, projectDir: path.join(root, projectKey) };
}

test("Roadmap JSON Patch preserves the structured contract and serializes concurrent edits", async t => {
  const { projectKey, projectDir } = await useFixture(t, "roadmap");
  const empty = await readProjectRoadmap(projectKey);
  assert.deepEqual(empty.document.roadmap, { milestones: [] });
  assert.equal(empty.path, ".Superwork/roadmap.json");

  await applyProjectRoadmapPatch(projectKey, [{ op: "replace", path: "", value: initialDocument }]);
  await applyProjectRoadmapPatch(projectKey, [
    { op: "add", path: "/roadmap/milestones/-", value: { id: "another-milestone", title: "Another milestone", details: "Details", status: "planned" } },
    { op: "replace", path: "/launchPlans/current/summary", value: "Edited" },
  ]);
  const beforeConcurrentAppend = (await readProjectRoadmap(projectKey)).document;
  await Promise.all([
    applyProjectRoadmapPatch(projectKey, [{ op: "add", path: "/roadmap/milestones/-", value: { id: "concurrent-a", title: "Concurrent A", details: "", status: "planned" } }]),
    applyProjectRoadmapPatch(projectKey, [{ op: "add", path: "/roadmap/milestones/-", value: { id: "concurrent-b", title: "Concurrent B", details: "", status: "planned" } }]),
  ]);
  const after = await readProjectRoadmap(projectKey);
  assert.deepEqual(after.document.roadmap.milestones.map(milestone => milestone.id), ["build-workbench", "another-milestone", "concurrent-a", "concurrent-b"]);
  assert.equal(after.document.launchPlans.current.tasks[0].status, "planned");
  assert.deepEqual(after.document.launchPlans.current.tasks[0].testTargets, [{ kind: "project" }]);
  assert.notDeepEqual(beforeConcurrentAppend.roadmap.milestones, after.document.roadmap.milestones);

  const persisted = JSON.parse(await readFile(path.join(projectDir, ".Superwork", "roadmap.json"), "utf8"));
  assert.equal(persisted.schemaVersion, 6);
  await assert.rejects(
    applyProjectRoadmapPatch(projectKey, [{ op: "remove", path: "/launchPlans/current/overview" }]),
    error => error instanceof RoadmapError && /不符合结构/u.test(error.message),
  );
  await assert.rejects(
    applyProjectRoadmapPatch(projectKey, [{ op: "replace", path: "/launchPlans/current/summary", value: "一二三四五六七八九十一二三四" }]),
    error => error instanceof RoadmapError && /12 个字符/u.test(error.message),
  );
  await assert.rejects(
    applyProjectRoadmapPatch(projectKey, [{ op: "replace", path: "/launchPlans/current/milestoneIds", value: [] }]),
    error => error instanceof RoadmapError && /未认领的里程/u.test(error.message),
  );
  await assert.rejects(
    applyProjectRoadmapPatch(projectKey, [{ op: "replace", path: "/roadmap/notAField", value: "bad" }]),
    error => error instanceof RoadmapError && /路径不存在/u.test(error.message),
  );
  await assert.rejects(
    applyProjectRoadmapPatch(projectKey, [{ op: "add", path: "/roadmap/milestones/-", value: { id: "build-workbench", title: "Duplicate", details: "", status: "planned" } }]),
    error => error instanceof RoadmapError && /ID 重复/u.test(error.message),
  );
  await assert.rejects(
    applyProjectRoadmapPatch("fixture", [{ op: "add", path: "/roadmap/__proto__/polluted", value: true }]),
    error => error instanceof RoadmapError && /禁止/u.test(error.message),
  );
});

test("Roadmap supports parallel current milestones and requires tested completion", async t => {
  const { projectKey, projectDir } = await useFixture(t, "milestone-checkpoint");
  const currentId = "build-workbench";
  const next = { id: "next-milestone", title: "Next milestone", details: "", status: "planned" };
  const completeCurrent = { op: "update_milestone", milestoneId: currentId, fields: { status: "completed" } };
  const completeTask = { op: "set_task_status", taskId: "add-structured-data", status: "completed" };
  const startNext = { op: "update_milestone", milestoneId: next.id, fields: { status: "current" } };
  await applyProjectRoadmapPatch(projectKey, [{ op: "replace", path: "", value: initialDocument }]);
  await applyProjectRoadmapPatch(projectKey, [{ op: "add_milestone", milestone: next }]);

  const roadmapPath = path.join(projectDir, ".Superwork", "roadmap.json");
  const original = await readFile(roadmapPath, "utf8");
  await applyProjectRoadmapPatch(projectKey, [startNext]);
  assert.deepEqual((await readProjectRoadmap(projectKey)).document.roadmap.milestones.map(milestone => milestone.status), ["current", "current"]);
  await assert.rejects(applyProjectRoadmapPatch(projectKey, [
    { op: "replace", path: "/roadmap/milestones/0/status", value: "completed" },
  ]), /未完成任务：Add structured data/u);
  await applyProjectRoadmapPatch(projectKey, [{ op: "update_milestone", milestoneId: currentId, fields: { status: "paused" } }]);
  assert.equal((await readProjectRoadmap(projectKey)).document.launchPlans.current.tasks[0].status, "planned");
  assert.notEqual(await readFile(roadmapPath, "utf8"), original);
  await assert.rejects(applyProjectRoadmapPatch(projectKey, [completeTask]), /complete_project_task/u);
  await assert.rejects(applyProjectRoadmapPatch(projectKey, [{ op: "update_task", taskId: "add-structured-data", fields: { status: "completed" } }]), /complete_project_task/u);
  await assert.rejects(applyProjectRoadmapPatch(projectKey, [{ op: "replace", path: "/launchPlans/current/tasks/0/status", value: "completed" }]), /complete_project_task/u);
  await assert.rejects(applyProjectRoadmapPatch(projectKey, [completeCurrent]), /未完成任务/u);
  await applyProjectRoadmapPatch(projectKey, [completeTask], { allowTaskCompletion: true, taskCompletionEvidence: "测试通过。Run ID fixture" });
  await applyProjectRoadmapPatch(projectKey, [completeCurrent], { allowCompletion: true });
  await applyProjectRoadmapPatch(projectKey, [startNext]);
  const result = await readProjectRoadmap(projectKey);
  assert.deepEqual(result.document.roadmap.milestones.map(milestone => milestone.status), ["completed", "current"]);
  assert.equal(result.document.launchPlans.current.tasks[0].status, "completed");
});

test("Roadmap allows pausing only after an active task is returned to planned", async t => {
  const { projectKey } = await useFixture(t, "pause-active-task");
  const document = structuredClone(initialDocument);
  document.launchPlans.current.tasks[0].status = "in_progress";
  await applyProjectRoadmapPatch(projectKey, [{ op: "replace", path: "", value: document }]);
  await assert.rejects(applyProjectRoadmapPatch(projectKey, [
    { op: "update_milestone", milestoneId: "build-workbench", fields: { status: "paused" } },
  ]), /只能关联当前里程碑/u);
  await applyProjectRoadmapPatch(projectKey, [
    { op: "set_task_status", taskId: "add-structured-data", status: "planned" },
    { op: "update_milestone", milestoneId: "build-workbench", fields: { status: "paused" } },
  ]);
  const result = await readProjectRoadmap(projectKey);
  assert.equal(result.document.roadmap.milestones[0].status, "paused");
  assert.equal(result.document.launchPlans.current.tasks[0].status, "planned");
});

test("Roadmap read returns an empty structured document when .Superwork is absent", async t => {
  const { projectDir } = await useFixture(t, "roadmap-empty");
  await rm(path.join(projectDir, ".Superwork"), { recursive: true, force: true });
  const result = await readProjectRoadmap("fixture");
  assert.deepEqual(result.document, {
    schemaVersion: 6,
    roadmap: { milestones: [] },
    launchPlans: { current: { summary: "暂无计划", overview: "", milestoneIds: [], tasks: [] } },
  });
});

test("Launch Plan reads the structured JSON snapshot from a GitHub Tag commit", async t => {
  const { root } = await useFixture(t, "launch-plan");
  const bin = path.join(root, "bin");
  const previousPath = process.env.PATH;
  const previousFetch = globalThis.fetch;
  const commit = "a".repeat(40);
  process.env.PATH = `${bin}${path.delimiter}${previousPath || ""}`;
  await mkdir(bin);
  const script = [
    "#!/bin/sh",
    'case "$*" in',
    "  *\"remote get-url origin\"*) printf '%s\\n' 'git@github.com:owner/repo.git' ;;",
    `  *"ls-remote --tags origin"*) printf '%s\\n' '${commit} refs/tags/v1.2.0' ;;`,
    '  *"cat-file -e"*) exit 1 ;;',
    "  *) exit 1 ;;",
    "esac",
    "",
  ].join("\n");
  await writeFile(path.join(bin, "git"), script, "utf8");
  await chmod(path.join(bin, "git"), 0o755);
  const snapshot = { ...initialDocument, launchPlans: { current: { ...initialDocument.launchPlans.current, overview: "Version 1.2.0 snapshot" } } };
  globalThis.fetch = async () => new Response(JSON.stringify(snapshot), { status: 200, headers: { "content-type": "application/json" } });
  t.after(async () => {
    globalThis.fetch = previousFetch;
    if (previousPath === undefined) delete process.env.PATH;
    else process.env.PATH = previousPath;
  });

  const versions = await listGitHubLaunchVersions("fixture", true);
  assert.equal(versions.repository, "github.com/owner/repo");
  assert.equal(versions.versions[0].tag, "v1.2.0");
  assert.equal(versions.versions[0].summary, "紧凑版本计划");

  const historical = await readGitHubLaunchPlan("fixture", "v1.2.0");
  assert.equal(historical.hasSnapshot, true);
  assert.equal(historical.hasLaunchPlan, true);
  assert.equal(historical.launchPlan.overview, "Version 1.2.0 snapshot");
  assert.equal(historical.launchPlan.tasks[0].title, "Add structured data");
  assert.deepEqual(historical.milestones.map(item => item.id), ["build-workbench"]);
});

test("Published Tag keeps its completed milestones while the next local Plan drops them", async t => {
  const { root, projectKey, projectDir } = await useFixture(t, "release-archive", "fixture-release-archive");
  const bin = path.join(root, "bin");
  const previousPath = process.env.PATH;
  const previousFetch = globalThis.fetch;
  const refs = path.join(root, "refs");
  const commit = "b".repeat(40);
  const tag = "alpha-2.10";
  const snapshot = structuredClone(initialDocument);
  const plan = snapshot.launchPlans.current;
  plan.tag = tag;
  snapshot.roadmap.milestones[0].status = "completed";
  snapshot.roadmap.milestones.push({ id: "continue", title: "Continue", details: "", status: "paused" });
  plan.milestoneIds.push("continue");
  plan.tasks[0].status = "completed";
  plan.tasks.push({ ...plan.tasks[0], id: "carry-forward", status: "planned", milestoneIds: ["build-workbench", "continue"] });
  const roadmap = path.join(projectDir, ".Superwork", "roadmap.json");
  await writeFile(roadmap, JSON.stringify(snapshot));
  await writeFile(refs, "");
  await mkdir(bin);
  const script = [
    "#!/bin/sh",
    'case "$*" in',
    '  *"remote get-url origin"*) printf "%s\\n" "git@github.com:owner/repo.git" ;;',
    `  *"ls-remote --tags origin"*) cat "${refs}" ;;`,
    "  *) exit 1 ;;",
    "esac",
  ].join("\n");
  await writeFile(path.join(bin, "git"), script, { mode: 0o755 });
  process.env.PATH = `${bin}${path.delimiter}${previousPath || ""}`;
  globalThis.fetch = async () => new Response(JSON.stringify(snapshot));
  t.after(() => {
    globalThis.fetch = previousFetch;
    if (previousPath === undefined) delete process.env.PATH;
    else process.env.PATH = previousPath;
  });

  await assert.rejects(finalizeProjectRelease(projectKey, tag, commit), /尚未指向发布提交/u);
  assert.deepEqual(JSON.parse(await readFile(roadmap, "utf8")), snapshot);
  await writeFile(refs, `${commit} refs/tags/${tag}\n`);
  assert.deepEqual(await finalizeProjectRelease(projectKey, tag, commit), {
    tag, nextTag: "alpha-2.11", removedMilestones: 1, removedTasks: 1,
  });
  const local = JSON.parse(await readFile(roadmap, "utf8"));
  assert.deepEqual(local.roadmap.milestones.map(item => item.id), ["continue"]);
  assert.deepEqual(local.launchPlans.current.milestoneIds, ["continue"]);
  assert.deepEqual(local.launchPlans.current.tasks.map(task => [task.id, task.milestoneIds]), [["carry-forward", ["continue"]]]);
  assert.equal(local.launchPlans.current.tag, "alpha-2.11");
  const history = await readGitHubLaunchPlan(projectKey, tag);
  assert.deepEqual(history.milestones, snapshot.roadmap.milestones);
  assert.deepEqual(history.launchPlan.tasks, plan.tasks);
  assert.equal((await finalizeProjectRelease(projectKey, tag, commit)).removedMilestones, 0);
});

test("default history lookup reads one prior Tag summary; older Tags have no plans read until selected", async t => {
  const { root, projectKey } = await useFixture(t, "previous-launch-tag", "fixture-previous-tags");
  const bin = path.join(root, "bin");
  const previousPath = process.env.PATH;
  const previousFetch = globalThis.fetch;
  const commits = { "alpha-1.8": "8".repeat(40), "alpha-1.9": "9".repeat(40), "alpha-1.4": "4".repeat(40) };
  process.env.PATH = `${bin}${path.delimiter}${previousPath || ""}`;
  await mkdir(bin);
  const refs = Object.entries(commits).map(([tag, commit]) => `${commit} refs/tags/${tag}`).join("\n");
  const script = [
    "#!/bin/sh",
    'case "$*" in',
    "  *\"remote get-url origin\"*) printf '%s\\n' 'git@github.com:owner/repo.git' ;;",
    `  *"ls-remote --tags origin"*) printf '%s\\n' '${refs}' ;;`,
    '  *"cat-file -e"*) exit 1 ;;',
    "  *) exit 1 ;;",
    "esac",
    "",
  ].join("\n");
  await writeFile(path.join(bin, "git"), script, "utf8");
  await chmod(path.join(bin, "git"), 0o755);
  let fetchCalls = 0;
  globalThis.fetch = async () => {
    fetchCalls++;
    return new Response(JSON.stringify(initialDocument), { status: 200, headers: { "content-type": "application/json" } });
  };
  t.after(async () => {
    globalThis.fetch = previousFetch;
    if (previousPath === undefined) delete process.env.PATH;
    else process.env.PATH = previousPath;
  });

  const previous = await listPreviousGitHubLaunchVersion(projectKey, "alpha-2.0");
  assert.deepEqual(previous.versions.map(version => version.tag), ["alpha-1.9"]);
  assert.equal(previous.hasEarlierVersions, true);
  assert.equal(fetchCalls, 1, "only the immediately prior tag's Roadmap is read");

  const earlier = await listEarlierGitHubLaunchVersions(projectKey, previous.versions[0].tag);
  assert.deepEqual(earlier.versions.map(version => version.tag), ["alpha-1.8", "alpha-1.4"]);
  assert.equal(fetchCalls, 1, "enumerating older tags does not read their plans");
});
