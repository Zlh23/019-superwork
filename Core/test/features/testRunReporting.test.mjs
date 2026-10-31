import assert from "node:assert/strict";
import { checkTestRunForTag } from "../../scripts/test-run-gate.mjs";
import { previewTestOutput, resolveTestScopeFiles, selectProjectTestRunDetails, summarizeNonPassingTestCases } from "../../src/ProjectValidation/testRunService.ts";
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
  { testId: "test-interface-project-validation-tag-gate", targetIds: ["project-validation-test-runs"], requiresReview: false, expectedOutput: "完整且证据齐全的通过报告不产生门禁问题。" },
  import.meta.url,
  "Tag gate accepts a complete passing report for the exact commit",
  () => {
    const report = { schemaVersion: 3, scope: { kind: "project" }, commit: "a".repeat(40), complete: true, exitCode: 0, state: "passed", cases: [{ testId: "case-a", state: "passed", targetIds: ["example-interface"], expectedOutput: "结果通过", actualOutput: "Node.js 测试运行器报告断言通过。", requiresReview: false }] };
    assert.deepEqual(checkTestRunForTag(report, "a".repeat(40)), []);
  },
);

superworkTest(
  { testId: "test-interface-project-validation-tag-gate-blocks-incomplete", targetIds: ["project-validation-test-runs"], requiresReview: false, expectedOutput: "缺少 commit、未完成报告、失败用例或缺少证据都关闭门禁。" },
  import.meta.url,
  "Tag gate rejects incomplete, failed, stale, empty, and unresolved-review reports",
  () => {
    const base = { schemaVersion: 3, scope: { kind: "project" }, commit: "a".repeat(40), complete: true, exitCode: 0, state: "passed", cases: [{ testId: "case-a", state: "passed", targetIds: ["example-interface"], expectedOutput: "结果通过", actualOutput: "Node.js 测试运行器报告断言通过。", requiresReview: false }] };
    assert.ok(checkTestRunForTag({ ...base, commit: "b".repeat(40) }, "a".repeat(40)).some(item => item.includes("commit")));
    assert.ok(checkTestRunForTag({ ...base, complete: false }, base.commit).some(item => item.includes("不完整")));
    assert.ok(checkTestRunForTag({ ...base, scope: { kind: "interface", id: "example-interface" } }, base.commit).some(item => item.includes("完整项目测试")));
    assert.ok(checkTestRunForTag({ ...base, cases: [] }, base.commit).some(item => item.includes("没有测试项")));
    assert.ok(checkTestRunForTag({ ...base, cases: [{ testId: "case-b", state: "failed", targetIds: ["example-interface"], requiresReview: false }] }, base.commit).some(item => item.includes("failed")));
    assert.ok(checkTestRunForTag({ ...base, cases: [{ testId: "case-c", state: "passed", targetIds: ["example-interface"], requiresReview: true, review: { state: "pending" } }] }, base.commit).some(item => item.includes("语义审查")));
    assert.ok(checkTestRunForTag({ ...base, cases: [{ testId: "case-d", state: "passed", targetIds: [], requiresReview: false }] }, base.commit).some(item => item.includes("没有关联 Superwork 目标")));
  },
);

superworkTest(
  { testId: "test-interface-project-validation-scoped-test-selection", targetIds: ["project-validation-test-runs"], requiresReview: false, expectedOutput: "Interface、Domain、Environment 目标解析到关联测试文件；Project 目标选择完整 Core 测试目录。" },
  import.meta.url,
  "MCP test scopes resolve the registered project hierarchy to test files",
  async () => {
    const interfaceFiles = await resolveTestScopeFiles("019-superwork", { kind: "interface", id: "superwork-mcp-api" });
    assert.ok(interfaceFiles.includes("test/features/superworkMcp.test.mjs"));
    assert.ok(!interfaceFiles.includes("test/layout/workbench.test.mjs"));
    const domainFiles = await resolveTestScopeFiles("019-superwork", { kind: "domain", id: "project-validation" });
    assert.ok(domainFiles.includes("test/features/testPresentation.test.mjs"));
    const environmentFiles = await resolveTestScopeFiles("019-superwork", { kind: "environment", id: "core" });
    assert.ok(environmentFiles.includes("test/features/projectCoverage.test.mjs"));
    const projectFiles = await resolveTestScopeFiles("019-superwork", { kind: "project" });
    assert.ok(projectFiles.length > domainFiles.length);
    await assert.rejects(resolveTestScopeFiles("019-superwork", { kind: "interface", id: "missing-interface" }), /找不到 Interface/u);
  },
);

superworkTest(
  { testId: "test-interface-project-validation-bounded-run-details", targetIds: ["project-validation-test-runs"], requiresReview: false, expectedOutput: "测试运行详情默认分页、限长并省略事件；单项原始详情仅在指定 testId 后显式请求。" },
  import.meta.url,
  "test run details are paged and raw events require an explicit case selection",
  () => {
    const longOutput = "0123456789".repeat(400);
    const report = {
      schemaVersion: 3,
      runId: "12345678-1234-1234-1234-123456789012",
      projectKey: "019-superwork",
      scope: { kind: "project" },
      commit: "a".repeat(40),
      startedAt: "2026-10-31T00:00:00.000Z",
      finishedAt: "2026-10-31T00:00:01.000Z",
      state: "failed",
      exitCode: 1,
      complete: true,
      summary: { total: 7, passed: 6, failed: 1, untested: 0 },
      cases: [
        { testId: "case-one", title: "First", state: "passed", expectedOutput: "Pass", actualOutput: "Pass", targetIds: ["domain-a"], requiresReview: false, review: { state: "not-required" }, events: [{ type: "test:result", message: "Pass" }] },
        { testId: "case-two", title: "Second", state: "failed", expectedOutput: longOutput, actualOutput: longOutput, targetIds: ["domain-a"], requiresReview: false, review: { state: "not-required" }, events: [{ type: "test:fail", message: longOutput }] },
        ...Array.from({ length: 5 }, (_, index) => ({ testId: `case-${index + 3}`, title: `Case ${index + 3}`, state: "passed", expectedOutput: "Pass", actualOutput: "Pass", targetIds: ["domain-a"], requiresReview: false, review: { state: "not-required" }, events: [] })),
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
