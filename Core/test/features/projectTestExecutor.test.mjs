import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { ingestTestRun, listProjectTestRuns, readCurrentProjectTestStatus, runProjectTests } from "../../src/ProjectValidation/testRunService.ts";
import { captureTestSourceFingerprints } from "../../src/ProjectValidation/testSourceState.ts";
import { superworkTest } from "../testKit.mjs";

async function createFixture(root, key, mode = "pass") {
  const projectRoot = path.join(root, key);
  const documents = path.join(projectRoot, ".Superwork");
  const runtimeRoot = path.join(projectRoot, "Runtime");
  const sourceRoot = path.join(runtimeRoot, "src/Demo");
  const testRoot = path.join(runtimeRoot, "test");
  await mkdir(path.join(documents, "environments"), { recursive: true });
  await mkdir(path.join(documents, "domains"), { recursive: true });
  await mkdir(sourceRoot, { recursive: true });
  await mkdir(testRoot, { recursive: true });
  await writeFile(path.join(projectRoot, "AGENTS.md"), "# Fixture\n");
  await writeFile(path.join(sourceRoot, "implementation.mjs"), "export const ready = true;\n");
  await writeFile(path.join(testRoot, "pass.mjs"), "process.exit(0);\n");
  await writeFile(path.join(testRoot, "fail.mjs"), "process.exit(7);\n");
  await writeFile(path.join(testRoot, "hang.mjs"), "setInterval(() => {}, 1000);\n");

  const entries = mode === "pass" ? [
    { id: "test-interface-demo", title: "Interface test", targets: [{ kind: "interface", id: "demo-api" }], files: ["test/pass.mjs"] },
    { id: "test-domain-demo", title: "Domain test", targets: [{ kind: "domain", id: "demo" }], files: ["test/pass.mjs"] },
    { id: "test-environment-runtime", title: "Environment test", targets: [{ kind: "environment", id: "runtime" }], files: ["test/pass.mjs"] },
    { id: "test-project-fixture", title: "Project test", targets: [{ kind: "project", id: key }], files: ["test/pass.mjs"] },
  ] : [
    { id: `test-project-${mode}`, title: `${mode} project test`, targets: [{ kind: "project", id: key }], files: [`test/${mode}.mjs`] },
  ];
  const projectGraph = {
    environments: [{ id: "runtime", name: "Runtime" }],
    externalEnvironments: [{ id: "agent", name: "Agent" }],
    domains: [
      { id: "demo", environmentId: "runtime", name: "Demo", accent: "#336699" },
      { id: "project-validation", environmentId: "runtime", name: "ProjectValidation", accent: "#996633" },
    ],
    interfaces: [{ interfaceId: "demo-api", definitionDomainId: "demo", callers: [{ externalEnvironmentId: "agent" }] }],
    callbackRelations: [],
  };
  await writeFile(path.join(documents, "project.json"), JSON.stringify({
    schemaVersion: 8, id: key, name: key, purposeMarkdown: "Test project executor.",
    startupInstructionsMarkdown: "No startup required.", environmentIds: ["runtime"], projectGraph,
  }));
  await writeFile(path.join(documents, "environments/runtime.json"), JSON.stringify({
    id: "runtime", name: "Runtime", file: "environments/runtime.json", introduction: "Fixture runtime.",
    dependencies: [], domainIds: ["demo", "project-validation"],
  }));
  await writeFile(path.join(documents, "domains/demo.json"), JSON.stringify({
    id: "demo", environmentId: "runtime", name: "Demo", intro: "Fixture domain.", data: [], features: [],
    interfaces: [{
      id: "demo-api", title: "Demo API", subtitle: "Module", descriptionMarkdown: "## 描述\nReturns readiness.",
      operations: [{ name: "ready", input: "ready()", output: "boolean", description: "Reads readiness.", inputExample: "ready()", outputExample: "true" }],
    }],
  }));
  await writeFile(path.join(documents, "domains/project-validation.json"), JSON.stringify({
    id: "project-validation", environmentId: "runtime", name: "ProjectValidation", intro: "Fixture test catalog.", data: [], features: [], interfaces: [],
    testCatalog: {
      interfaces: entries.filter(entry => entry.targets[0].kind === "interface").map(entry => ({ ...entry, verification: "Run selected project test file.", expectedOutput: "The registered project test result is reported.", command: ["node"], workingDirectory: "Runtime", execution: "automated" })),
      domains: entries.filter(entry => entry.targets[0].kind === "domain").map(entry => ({ ...entry, verification: "Run selected project test file.", expectedOutput: "The registered project test result is reported.", command: ["node"], workingDirectory: "Runtime", execution: "automated" })),
      environments: entries.filter(entry => entry.targets[0].kind === "environment").map(entry => ({ ...entry, verification: "Run selected project test file.", expectedOutput: "The registered project test result is reported.", command: ["node"], workingDirectory: "Runtime", execution: "automated" })),
      project: entries.filter(entry => entry.targets[0].kind === "project").map(entry => ({ ...entry, verification: "Run selected project test file.", expectedOutput: "The registered project test result is reported.", command: ["node"], workingDirectory: "Runtime", execution: "automated" })),
    },
  }));
  return { projectRoot, reportDirectory: path.resolve("test-results/superwork-runs", key) };
}

superworkTest(
  { testId: "test-interface-project-validation-project-executor-scopes", targetIds: ["project-validation-test-runs"], requiresReview: false, expectedOutput: "Interface、Domain、Environment 与 Project 范围分别运行所选项目目录中绑定的测试，并返回完整通过报告。" },
  import.meta.url,
  "project test executor filters all four hierarchy scopes against the selected project catalog",
  async t => {
  const projectsRoot = await mkdtemp(path.join(os.tmpdir(), "superwork-test-executor-scope-"));
  const previousRoot = process.env.SUPERWORK_PROJECTS_ROOT;
  const projectKey = `scope-${randomUUID()}`;
  const fixture = await createFixture(projectsRoot, projectKey);
  process.env.SUPERWORK_PROJECTS_ROOT = projectsRoot;
  t.after(async () => {
    if (previousRoot === undefined) delete process.env.SUPERWORK_PROJECTS_ROOT;
    else process.env.SUPERWORK_PROJECTS_ROOT = previousRoot;
    await rm(fixture.reportDirectory, { recursive: true, force: true });
    await rm(projectsRoot, { recursive: true, force: true });
  });

  for (const [target, expectedCount] of [
    [{ kind: "interface", id: "demo-api" }, 1],
    [{ kind: "domain", id: "demo" }, 2],
    [{ kind: "environment", id: "runtime" }, 3],
    [{ kind: "project" }, 4],
  ]) {
    const report = await runProjectTests(projectKey, target);
    assert.equal(report.state, "passed");
    assert.equal(report.summary.total, expectedCount);
    assert.deepEqual(report.sourceFingerprints && Object.keys(report.sourceFingerprints).length > 0, true);
  }
  },
);

superworkTest(
  { testId: "test-interface-project-validation-generated-case-identities", targetIds: ["project-validation-test-runs"], requiresReview: false, expectedOutput: "测试用例改用登记的稳定 ID 后，旧的文件路径派生 ID 不再重复显示为未测；新结果保留，历史运行仍可读取。" },
  import.meta.url,
  "current test status ignores a superseded generated identity while preserving history",
  async t => {
    const projectsRoot = await mkdtemp(path.join(os.tmpdir(), "superwork-test-identity-"));
    const previousRoot = process.env.SUPERWORK_PROJECTS_ROOT;
    const projectKey = `identity-${randomUUID()}`;
    const fixture = await createFixture(projectsRoot, projectKey);
    process.env.SUPERWORK_PROJECTS_ROOT = projectsRoot;
    t.after(async () => {
      if (previousRoot === undefined) delete process.env.SUPERWORK_PROJECTS_ROOT;
      else process.env.SUPERWORK_PROJECTS_ROOT = previousRoot;
      await rm(fixture.reportDirectory, { recursive: true, force: true });
      await rm(projectsRoot, { recursive: true, force: true });
    });

    const { fingerprints } = await captureTestSourceFingerprints(projectKey);
    const now = Date.now();
    const title = "stable identity case";
    const file = "Runtime/test/pass.mjs";
    const base = {
      schemaVersion: 5,
      projectKey,
      scope: { kind: "project" },
      commit: null,
      finishedAt: new Date(now).toISOString(),
      state: "passed",
      exitCode: 0,
      complete: true,
      summary: { total: 1, passed: 1, failed: 0, untested: 0 },
      sourceFingerprints: fingerprints,
      cases: [{ title, file, state: "passed", expectedOutput: "Pass", actualOutput: "Pass", targetIds: ["demo-api"], sourceScopes: ["interface:demo-api"], requiresReview: false, review: { state: "not-required" }, events: [] }],
    };
    await ingestTestRun({ ...base, runId: randomUUID(), startedAt: new Date(now - 1_000).toISOString(), cases: [{ ...base.cases[0], testId: `${file}#${title}` }] });
    await ingestTestRun({ ...base, runId: randomUUID(), startedAt: new Date(now).toISOString(), cases: [{ ...base.cases[0], testId: "stable-identity-case" }] });

    const status = await readCurrentProjectTestStatus(projectKey);
    assert.equal(status.summary.total, 1);
    assert.equal(status.summary.passed, 1);
    assert.equal(status.summary.untested, 0);
    assert.equal(status.cases[0].testId, "stable-identity-case");
    assert.equal((await listProjectTestRuns(projectKey)).length, 2, "both reports remain in run history");
  },
);

superworkTest(
  { testId: "test-interface-project-validation-executor-failure-timeout", targetIds: ["project-validation-test-runs"], requiresReview: false, expectedOutput: "失败命令和超时命令均记录 failed 状态、退出码/超时诊断和 test:fail 事件，且报告完整可读。" },
  import.meta.url,
  "project test executor records failing and timed-out commands as failed with diagnostics",
  async t => {
  const projectsRoot = await mkdtemp(path.join(os.tmpdir(), "superwork-test-executor-outcomes-"));
  const previousRoot = process.env.SUPERWORK_PROJECTS_ROOT;
  const fixtureIds = [`failure-${randomUUID()}`, `timeout-${randomUUID()}`];
  const fixtures = await Promise.all(fixtureIds.map(key => createFixture(projectsRoot, key, key.startsWith("failure-") ? "fail" : "hang")));
  process.env.SUPERWORK_PROJECTS_ROOT = projectsRoot;
  t.after(async () => {
    if (previousRoot === undefined) delete process.env.SUPERWORK_PROJECTS_ROOT;
    else process.env.SUPERWORK_PROJECTS_ROOT = previousRoot;
    await Promise.all(fixtures.map(fixture => rm(fixture.reportDirectory, { recursive: true, force: true })));
    await rm(projectsRoot, { recursive: true, force: true });
  });

  const failed = await runProjectTests(fixtureIds[0], { kind: "project" }, { maxEntryMs: 2_000 });
  assert.equal(failed.state, "failed");
  assert.equal(failed.cases[0].state, "failed");
  assert.match(failed.cases[0].actualOutput, /退出码：7/u);
  assert.ok(failed.cases[0].events.some(event => event.type === "test:fail"));

  const timedOut = await runProjectTests(fixtureIds[1], { kind: "project" }, { maxEntryMs: 100 });
  assert.equal(timedOut.state, "failed");
  assert.equal(timedOut.cases[0].state, "failed");
  assert.match(timedOut.cases[0].actualOutput, /超时终止/u);
  assert.ok(timedOut.cases[0].events.some(event => event.type === "test:fail"));
  },
);
