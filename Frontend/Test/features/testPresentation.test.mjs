import assert from "node:assert/strict";
import { testStatusCounts, testTreeNodeCounts, buildTestTree } from "../../../Frontend/src/ProjectTestView/testPresentation.ts";
import { superworkTest } from "../testKit.mjs";

const environments = [
  { id: "env-z", name: "Zulu" },
  { id: "env-a", name: "Alpha" },
];
const domains = [
  { id: "domain-z", name: "ZuluDomain", environmentId: "env-z", data: [], features: [], interfaces: [{ id: "interface-z", title: "ZuluInterface" }] },
  { id: "domain-a", name: "AlphaDomain", environmentId: "env-a", data: [], features: [], interfaces: [{ id: "interface-a", title: "AlphaInterface" }] },
];
const cases = [
  { testId: "project-test", title: "Project", state: "passed", requiresReview: false, review: { state: "not-required" }, targetIds: ["project-id"] },
  { testId: "environment-test", title: "Environment", state: "failed", requiresReview: false, review: { state: "not-required" }, targetIds: ["env-a"] },
  { testId: "domain-test", title: "Domain", state: "untested", requiresReview: false, review: { state: "not-required" }, targetIds: ["domain-z"] },
  { testId: "interface-test", title: "Interface", state: "passed", requiresReview: false, review: { state: "not-required" }, targetIds: ["interface-z"] },
];

superworkTest(
  { testId: "test-domain-project-validation-presentation", targetIds: ["project-validation"], requiresReview: false, expectedOutput: "测试树按 Project、Environment、Domain、Interface 嵌套并按名称排序；汇总统计三种状态，不虚构未登记测试。" },
  import.meta.url,
  "Test presentation preserves document hierarchy and counts only real tests",
  () => {
    const tree = buildTestTree("project-id", "Project", environments, domains, cases);
    assert.deepEqual(tree.children.map(node => node.id), ["env-a", "env-z"]);
    assert.deepEqual(tree.children[0].children.map(node => node.id), ["domain-a"]);
    assert.deepEqual(tree.children[1].children[0].children.map(node => node.id), ["interface-z"]);

    const counts = testStatusCounts("project-id", environments, domains, cases);
    assert.deepEqual(counts, { passed: 2, failed: 1, untested: 1 });
    assert.deepEqual(testTreeNodeCounts(tree, cases), counts);
  },
);

superworkTest(
  { testId: "test-owned-rows", targetIds: ["project-test-view"], requiresReview: false, expectedOutput: "Feature 和 Interface 是测试行的归属，Domain 只汇总。" },
  import.meta.url,
  "owned tests appear only under their feature or interface, regardless of coverage tags",
  () => {
    const withFeature = [{ ...domains[1], features: [{ id: "search", title: "Search" }] }, domains[0]];
    const owners = new Map([
      ["project-test", { kind: "feature", domainId: "domain-a", id: "search" }],
      ["environment-test", { kind: "interface", domainId: "domain-a", id: "interface-a" }],
    ]);
    const tree = buildTestTree("project-id", "Project", environments, withFeature, cases.slice(0, 2), owners);
    const domain = tree.children[0].children[0];
    assert.deepEqual(tree.cases, []);
    assert.deepEqual(domain.cases, []);
    assert.deepEqual(domain.children.map(child => [child.kind, child.cases[0]?.testId]), [
      ["feature", "project-test"], ["interface", "environment-test"],
    ]);
    assert.deepEqual(testTreeNodeCounts(domain, cases), { passed: 1, failed: 1, untested: 0 });
  },
);
