import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { checkTestRunForTag } from "../../scripts/test-run-gate.mjs";
import { isGeneratedTestFilePresent, previewTestOutput, readProjectTestRun, resolveCurrentTestCase, resolveTestScopeFiles, selectCurrentTestStatus, selectLatestGeneratedIdsByFile, selectProjectTestRunDetails, summarizeNonPassingTestCases } from "../../../Backend/src/ProjectValidation/testRunService.ts";
import { POST as receiveTestRun } from "../../../Backend/src/http/routes/test-runs/route.ts";
import { superworkTest } from "../testKit.mjs";

superworkTest(
  { testId: "test-interface-project-validation-test-runs", targetIds: ["project-validation-test-runs"], requiresReview: false, expectedOutput: "superworkTest 校验并登记稳定测试 ID、目标和预期结果。" },
  import.meta.url,
  "testKit records stable Superwork test identity and target",
  () => {
    assert.equal(typeof superworkTest, "function");
  },
);

superworkTest(
  { testId: "test-interface-test-report-ingress", targetIds: ["test-report-ingress"], requiresReview: false, expectedOutput: "POST /api/test-runs 接收完整报告并持久化到报告所属项目；读取结果与提交的运行 ID、用例及源码指纹一致。" },
  import.meta.url,
  "test report ingress accepts and stores a complete project report",
  async () => {
    const previousProjectsRoot = process.env.SUPERWORK_PROJECTS_ROOT;
    const projectsRoot = await mkdtemp(path.join(os.tmpdir(), "superwork-report-ingress-"));
    const projectKey = `ingress-${randomUUID()}`;
    const projectDirectory = path.join(projectsRoot, projectKey);
    const reportDirectory = path.resolve("test-results/superwork-runs", projectKey);
    const runId = randomUUID();
    const timestamp = new Date().toISOString();
    const fingerprint = "a".repeat(64);
    const report = {
      schemaVersion: 5,
      runId,
      projectKey,
      scope: { kind: "project" },
      commit: "a".repeat(40),
      startedAt: timestamp,
      finishedAt: timestamp,
      state: "passed",
      exitCode: 0,
      complete: true,
      summary: { total: 1, passed: 1, failed: 0, review: 0, untested: 0 },
      sourceFingerprints: { [`project:${projectKey}`]: fingerprint },
      cases: [{
        testId: "ingress-contract-case",
        title: "完整报告已保存",
        state: "passed",
        expectedOutput: "报告可读取且内容保持一致。",
        actualOutput: "报告可读取且内容保持一致。",
        targetIds: ["test-report-ingress"],
        sourceScopes: [`project:${projectKey}`],
        requiresReview: false,
        review: { state: "not-required" },
        events: [],
      }],
    };

    try {
      await mkdir(projectDirectory, { recursive: true });
      process.env.SUPERWORK_PROJECTS_ROOT = projectsRoot;
      const response = await receiveTestRun(new Request("http://127.0.0.1/api/test-runs", {
        method: "POST",
        headers: { host: "127.0.0.1:9664", "content-type": "application/json" },
        body: JSON.stringify(report),
      }));
      assert.equal(response.status, 201);
      assert.deepEqual(await response.json(), { runId, stored: true });
      const stored = await readProjectTestRun(projectKey, runId);
      assert.equal(stored.cases[0].testId, "ingress-contract-case");
      assert.equal(stored.sourceFingerprints[`project:${projectKey}`], fingerprint);
    } finally {
      if (previousProjectsRoot === undefined) delete process.env.SUPERWORK_PROJECTS_ROOT;
      else process.env.SUPERWORK_PROJECTS_ROOT = previousProjectsRoot;
      await rm(projectDirectory, { recursive: true, force: true });
      await rm(projectsRoot, { recursive: true, force: true });
      await rm(reportDirectory, { recursive: true, force: true });
    }
  },
);

superworkTest(
  { testId: "test-interface-project-validation-tag-gate", targetIds: ["project-validation-test-runs"], requiresReview: false, expectedOutput: "完整且证据齐全的通过报告不产生门禁问题。" },
  import.meta.url,
  "Tag gate accepts a complete passing report for the exact commit",
  () => {
    const report = { schemaVersion: 5, scope: { kind: "project" }, commit: "a".repeat(40), complete: true, exitCode: 0, state: "passed", cases: [{ testId: "case-a", state: "passed", targetIds: ["example-interface"], sourceScopes: ["interface:example-interface"], expectedOutput: "结果通过", actualOutput: "Node.js 测试运行器报告断言通过。", requiresReview: false }] };
    assert.deepEqual(checkTestRunForTag(report, "a".repeat(40)), []);
    assert.ok(checkTestRunForTag({ ...report, schemaVersion: 4 }, report.commit).some(item => item.includes("报告格式无效")));
  },
);

superworkTest(
  { testId: "test-interface-project-validation-tag-gate-blocks-incomplete", targetIds: ["project-validation-test-runs"], requiresReview: false, expectedOutput: "缺少 commit、未完成报告、失败用例或缺少证据都关闭门禁。" },
  import.meta.url,
  "Tag gate rejects incomplete, failed, stale, empty, and unresolved-review reports",
  () => {
    const base = { schemaVersion: 5, scope: { kind: "project" }, commit: "a".repeat(40), complete: true, exitCode: 0, state: "passed", cases: [{ testId: "case-a", state: "passed", targetIds: ["example-interface"], sourceScopes: ["interface:example-interface"], expectedOutput: "结果通过", actualOutput: "Node.js 测试运行器报告断言通过。", requiresReview: false }] };
    assert.ok(checkTestRunForTag({ ...base, commit: "b".repeat(40) }, "a".repeat(40)).some(item => item.includes("commit")));
    assert.ok(checkTestRunForTag({ ...base, complete: false }, base.commit).some(item => item.includes("不完整")));
    assert.ok(checkTestRunForTag({ ...base, scope: { kind: "interface", id: "example-interface" } }, base.commit).some(item => item.includes("完整项目测试")));
    assert.ok(checkTestRunForTag({ ...base, cases: [] }, base.commit).some(item => item.includes("没有测试项")));
    assert.ok(checkTestRunForTag({ ...base, cases: [{ testId: "case-b", state: "failed", targetIds: ["example-interface"], expectedOutput: "结果通过", actualOutput: "断言失败", requiresReview: false }] }, base.commit).some(item => item.includes("failed")));
    assert.ok(checkTestRunForTag({ ...base, cases: [{ testId: "case-c", state: "passed", targetIds: ["example-interface"], requiresReview: true, review: { state: "pending" } }] }, base.commit).some(item => item.includes("语义审查")));
    assert.ok(checkTestRunForTag({ ...base, cases: [{ testId: "case-d", state: "passed", targetIds: [], requiresReview: false }] }, base.commit).some(item => item.includes("没有关联 Superwork 目标")));
  },
);

superworkTest(
  { testId: "test-interface-project-validation-scoped-test-selection", targetIds: ["project-validation-test-runs"], requiresReview: false, expectedOutput: "Interface、Domain、Environment 目标解析到关联项目测试文件；Project 目标选择该项目登记的全部测试。" },
  import.meta.url,
  "MCP test scopes resolve project-relative files across the registered hierarchy",
  async () => {
    const interfaceFiles = await resolveTestScopeFiles("019-superwork", { kind: "interface", id: "superwork-mcp-api" });
    assert.ok(interfaceFiles.includes("Frontend/Test/features/superworkMcp.test.mjs"));
    assert.ok(!interfaceFiles.includes("Frontend/Test/layout/workbench.test.mjs"));
    const domainFiles = await resolveTestScopeFiles("019-superwork", { kind: "domain", id: "project-validation" });
    assert.ok(domainFiles.includes("Frontend/Test/features/testPresentation.test.mjs"));
    const environmentFiles = await resolveTestScopeFiles("019-superwork", { kind: "environment", id: "frontend" });
    assert.ok(environmentFiles.includes("Frontend/Test/features/projectCoverage.test.mjs"));
    const projectFiles = await resolveTestScopeFiles("019-superwork", { kind: "project" });
    assert.ok(projectFiles.length > domainFiles.length);
    await assert.rejects(resolveTestScopeFiles("019-superwork", { kind: "interface", id: "missing-interface" }), /找不到 Interface/u);
  },
);

superworkTest(
  { testId: "test-interface-project-validation-project-directory-names", targetIds: ["project-validation-test-runs"], requiresReview: false, expectedOutput: "项目目录名按本地项目发现规则解析；含空格的合法目录名仍可用于选择和解析项目测试。" },
  import.meta.url,
  "project test selection accepts a discovered project directory name containing spaces",
  async () => {
    const previousRoot = process.env.SUPERWORK_PROJECTS_ROOT;
    const root = await mkdtemp(path.join(os.tmpdir(), "superwork-space-project-"));
    const projectKey = "Test Snake";
    const projectRoot = path.join(root, projectKey);
    const frontendRoot = path.join(projectRoot, "Frontend", "Test");
    const documents = path.join(projectRoot, ".Superwork");
    await mkdir(path.join(projectRoot, "Backend/src/ProjectValidation"), { recursive: true });
    await mkdir(path.join(documents, "environments"), { recursive: true });
    await mkdir(path.join(documents, "domains"), { recursive: true });
    await writeFile(path.join(projectRoot, "Backend/src/ProjectValidation/.keep"), "");
    await mkdir(frontendRoot, { recursive: true });
    await writeFile(path.join(frontendRoot, "probe.mjs"), "process.exit(0);\n");
    await writeFile(path.join(documents, "project.json"), JSON.stringify({
      schemaVersion: 8,
      id: projectKey,
      name: projectKey,
      purposeMarkdown: "Temporary test fixture.",
      startupInstructionsMarkdown: "No startup required.",
      environmentIds: ["backend", "frontend"],
      projectGraph: { environments: [{ id: "backend", name: "Backend" }, { id: "frontend", name: "Frontend" }], externalEnvironments: [], domains: [], interfaces: [], callbackRelations: [] },
    }));
    await writeFile(path.join(documents, "test.json"), JSON.stringify({ schemaVersion: 1, id: "test", testCatalog: { interfaces: [], domains: [], environments: [], project: [{ id: "space-name-test", title: "Space name test", targets: [{ kind: "project", id: projectKey }], verification: "Resolve one project-local test file.", expectedOutput: "The project-local test file is selected.", files: ["Test/probe.mjs"], command: ["node"], workingDirectory: "Frontend", judge: "exit-code" }] } }));
    await writeFile(path.join(documents, "environments/backend.json"), JSON.stringify({ id: "backend", name: "Backend", file: "environments/backend.json", introduction: "Fixture.", deploymentConfigs: [], domainIds: [] }));
    await writeFile(path.join(documents, "environments/frontend.json"), JSON.stringify({ id: "frontend", name: "Frontend", file: "environments/frontend.json", introduction: "Fixture.", deploymentConfigs: [], domainIds: [] }));
    process.env.SUPERWORK_PROJECTS_ROOT = root;
    try {
      const files = await resolveTestScopeFiles(projectKey, { kind: "project" });
      assert.deepEqual(files, ["Frontend/Test/probe.mjs"]);
      assert.ok(files.every(file => !path.isAbsolute(file) && !file.split(path.sep).includes("..")));
    } finally {
      if (previousRoot === undefined) delete process.env.SUPERWORK_PROJECTS_ROOT;
      else process.env.SUPERWORK_PROJECTS_ROOT = previousRoot;
      await rm(root, { recursive: true, force: true });
    }
  },
);

superworkTest(
  { testId: "test-interface-project-validation-bounded-run-details", targetIds: ["project-validation-test-runs"], requiresReview: false, expectedOutput: "测试运行详情默认分页、限长并省略事件；单项原始详情仅在指定 testId 后显式请求。" },
  import.meta.url,
  "test run details are paged and raw events require an explicit case selection",
  () => {
    const longOutput = "0123456789".repeat(400);
    const report = {
      schemaVersion: 5,
      runId: "12345678-1234-1234-1234-123456789012",
      projectKey: "019-superwork",
      scope: { kind: "project" },
      commit: "a".repeat(40),
      startedAt: "2026-10-31T00:00:00.000Z",
      finishedAt: "2026-10-31T00:00:01.000Z",
      state: "failed",
      exitCode: 1,
      complete: true,
      summary: { total: 7, passed: 6, failed: 1, review: 0, untested: 0 },
      cases: [
        { testId: "case-one", title: "First", state: "passed", expectedOutput: "Pass", actualOutput: "Pass", targetIds: ["domain-a"], sourceScopes: ["domain:domain-a"], requiresReview: false, review: { state: "not-required" }, events: [{ type: "test:result", message: "Pass" }] },
        { testId: "case-two", title: "Second", state: "failed", expectedOutput: longOutput, actualOutput: longOutput, targetIds: ["domain-a"], sourceScopes: ["domain:domain-a"], requiresReview: false, review: { state: "not-required" }, events: [{ type: "test:fail", message: longOutput }] },
        ...Array.from({ length: 5 }, (_, index) => ({ testId: `case-${index + 3}`, title: `Case ${index + 3}`, state: "passed", expectedOutput: "Pass", actualOutput: "Pass", targetIds: ["domain-a"], sourceScopes: ["domain:domain-a"], requiresReview: false, review: { state: "not-required" }, events: [] })),
      ],
    };
    const firstPage = selectProjectTestRunDetails(report, { limit: 1 });
    assert.equal(firstPage.totalCases, 7);
    assert.equal(firstPage.nextOffset, 1);
    assert.equal(firstPage.cases.length, 1);
    assert.equal("events" in firstPage.cases[0], false);
    assert.equal(firstPage.cases[0].eventCount, 1);

    const defaultPage = selectProjectTestRunDetails(report);
    assert.equal(defaultPage.cases.length, 5);
    assert.equal(defaultPage.nextOffset, 5);

    const selected = selectProjectTestRunDetails(report, { testId: "case-two", includeRaw: true });
    assert.equal(selected.totalCases, 1);
    assert.equal(selected.cases[0].actualOutput, longOutput);
    assert.equal(selected.cases[0].events[0].message, longOutput);
    assert.equal(previewTestOutput(longOutput).truncated, true);
    const failures = summarizeNonPassingTestCases(Array.from({ length: 8 }, (_, index) => ({
      testId: `failed-${index}`, title: `Failed ${index}`, state: "failed", expectedOutput: longOutput, actualOutput: longOutput, targetIds: [], events: [], requiresReview: false, review: { state: "not-required" },
    })));
    assert.equal(failures.nonPassingCases.length, 5);
    assert.equal(failures.omittedNonPassingCases, 3);
    assert.ok(failures.nonPassingCases.every(item => item.expectedOutput.length <= 400 && item.actualOutput.length <= 400));
    assert.throws(() => selectProjectTestRunDetails(report, { testId: "missing" }), /找不到测试项/u);
  },
);

superworkTest(
  { testId: "test-interface-project-validation-retired-generated-cases", targetIds: ["project-validation-test-runs"], requiresReview: false, expectedOutput: "已删除测试文件产生的旧自动生成用例不进入当前有效测试状态；有效文件仍可映射到登记的测试工作目录，历史报告保持可读。" },
  import.meta.url,
  "removed generated test files are absent from current test inventory",
  async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "superwork-retired-test-file-"));
    try {
      const existingFile = path.join(root, "Core", "Test", "kept.test.mjs");
      await mkdir(path.dirname(existingFile), { recursive: true });
      await writeFile(existingFile, "export {};\n", "utf8");
      assert.equal(await isGeneratedTestFilePresent(root, "Test/kept.test.mjs", ["Core"]), true);
      assert.equal(await isGeneratedTestFilePresent(root, "Test/removed.test.mjs", ["Core"]), false);
      assert.equal(await isGeneratedTestFilePresent(root, "../../outside.test.mjs", ["Core"]), false);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
);

superworkTest(
  { testId: "test-interface-project-validation-retired-generated-cases-on-stable-id-migration", targetIds: ["project-validation-test-runs"], requiresReview: false, expectedOutput: "完整项目运行会为当前目录中改用稳定 Superwork ID 的测试文件建立空生成用例清单，从而从当前状态中移除旧 file#title 项。" },
  import.meta.url,
  "complete project inventory retires generated cases after stable-ID migration",
  () => {
    const file = "Frontend/Test/features/projectGraphLayout.test.mjs";
    const historicalFileAlias = "Test/features/projectGraphLayout.test.mjs";
    const olderGeneratedRun = {
      runId: "old-generated-run-00000001",
      startedAt: "2026-10-01T00:00:00.000Z",
      complete: true,
      scope: { kind: "project" },
      cases: [{ file: historicalFileAlias, title: "removed case", testId: `${historicalFileAlias}#removed case` }],
    };
    const latestStableIdRun = {
      runId: "new-stable-run-00000001",
      startedAt: "2026-10-02T00:00:00.000Z",
      complete: true,
      scope: { kind: "project" },
      cases: [{ file, title: "current registered case", testId: "test-domain-project-graph-layout" }],
    };
    const inventory = selectLatestGeneratedIdsByFile([olderGeneratedRun, latestStableIdRun], new Set([file]));
    assert.deepEqual(inventory.get(file), new Set());
    assert.deepEqual(inventory.get(historicalFileAlias), new Set());
  },
);

superworkTest(
  { testId: "test-domain-project-validation-current-test-freshness", targetIds: ["project-validation"], requiresReview: false, expectedOutput: "当前状态保留未受影响测试，源码变化只将已过期测试置为未测，并保留历史运行。" },
  import.meta.url,
  "current test status pages cases without merging their historical reports",
  () => {
    const status = {
      projectKey: "fixture", observedAt: "2026-11-02T00:00:00.000Z", sourceRevision: "a".repeat(64), state: "untested",
      summary: { total: 3, passed: 1, failed: 1, review: 0, untested: 1 },
      cases: [
        { testId: "pass", title: "Pass", state: "passed", expectedOutput: "yes", actualOutput: "yes", targetIds: ["interface-a"], sourceScopes: ["interface:interface-a"], requiresReview: false, review: { state: "not-required" }, events: [] },
        { testId: "stale", title: "Stale", state: "untested", expectedOutput: "yes", actualOutput: "source changed", targetIds: ["interface-b"], sourceScopes: ["interface:interface-b"], requiresReview: false, review: { state: "not-required" }, events: [] },
        { testId: "fail", title: "Fail", state: "failed", expectedOutput: "yes", actualOutput: "no", targetIds: ["domain-a"], sourceScopes: ["domain:domain-a"], requiresReview: false, review: { state: "not-required" }, events: [] },
      ],
    };
    const page = selectCurrentTestStatus(status, { targetIds: ["interface-b"], limit: 1 });
    assert.equal(page.totalCases, 1);
    assert.equal(page.cases[0].state, "untested");
    assert.deepEqual(page.targetIds, ["interface-b"]);
    assert.deepEqual(page.summary, { total: 1, passed: 0, failed: 0, review: 0, untested: 1 });
    const filteredPass = selectCurrentTestStatus({ ...status, cases: [status.cases[0]], state: "failed" }, { targetIds: ["interface-a"] });
    assert.equal(filteredPass.state, "passed", "the selected scope status is derived only from its filtered cases");
    const source = {
      testId: "freshness-check", title: "Freshness", state: "passed", expectedOutput: "pass", actualOutput: "pass",
      targetIds: ["interface-a"], sourceScopes: ["interface:interface-a"], requiresReview: false,
      review: { state: "not-required" }, events: [],
    };
    const current = { "interface:interface-a": "b".repeat(64), "interface:interface-b": "c".repeat(64) };
    const unchanged = resolveCurrentTestCase(source, current, current, status.observedAt);
    assert.equal(unchanged.state, "passed", "unrelated interface changes preserve a passing result");
    const stale = resolveCurrentTestCase(source, current, { ...current, "interface:interface-a": "d".repeat(64) }, status.observedAt);
    assert.equal(stale.state, "untested", "a changed source scope invalidates only its case");
    assert.match(stale.actualOutput, /源码.*变化/u);
    assert.equal(stale.events.at(-1).type, "test:invalidated");
    const multiScopeCase = { ...source, sourceScopes: ["domain:domain-a", "interface:interface-a"] };
    const multiScopeRevision = { ...current, "domain:domain-a": "e".repeat(64) };
    assert.equal(resolveCurrentTestCase(multiScopeCase, multiScopeRevision, multiScopeRevision, status.observedAt).state, "passed");
    assert.equal(resolveCurrentTestCase(multiScopeCase, multiScopeRevision, { ...multiScopeRevision, "domain:domain-a": "f".repeat(64) }, status.observedAt).state, "untested", "a change to any bound scope invalidates the case");
    const conservativeCase = { ...source, sourceScopes: ["project:fixture"] };
    assert.equal(resolveCurrentTestCase(conservativeCase, { "project:fixture": "1".repeat(64) }, { "project:fixture": "2".repeat(64) }, status.observedAt).state, "untested", "an unknown source binding falls back to project scope");
  },
);
