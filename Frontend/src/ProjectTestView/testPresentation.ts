import type { SuperworkDomain, SuperworkEnvironment } from "../../../Backend/src/ProjectData/localWorkspaceContract";
import type { TestCaseResult, TestCaseState } from "../../../Backend/src/ProjectValidation/testRunContract";

export type TestTreeNode = {
  id: string;
  kind: "project" | "environment" | "domain" | "interface";
  title: string;
  cases: TestCaseResult[];
  children: TestTreeNode[];
  coverageIds: string[];
};

export type TestStatusCounts = { passed: number; failed: number; untested: number };

export function testCaseState(item: TestCaseResult): TestCaseState {
  if (item.state === "failed" || item.review.state === "rejected") return "failed";
  if (item.state === "untested" || (item.requiresReview && item.review.state !== "accepted")) return "untested";
  return "passed";
}

function domainForEntity(domains: SuperworkDomain[]): Map<string, string> {
  const owners = new Map<string, string>();
  for (const domain of domains) {
    for (const entity of [...domain.data, ...domain.features]) owners.set(entity.id, domain.id);
  }
  return owners;
}

function coverageTargetIds(item: TestCaseResult, interfaceIds: Set<string>, domainIds: Set<string>, environmentIds: Set<string>, projectId: string, entityOwners: Map<string, string>): string[] {
  return item.targetIds.flatMap(id => {
    if (id === projectId || environmentIds.has(id) || domainIds.has(id) || interfaceIds.has(id)) return [id];
    const owner = entityOwners.get(id);
    return owner ? [owner] : [];
  });
}

function primaryTargetId(item: TestCaseResult, interfaceIds: Set<string>, domainIds: Set<string>, environmentIds: Set<string>, projectId: string, entityOwners: Map<string, string>) {
  const targets = coverageTargetIds(item, interfaceIds, domainIds, environmentIds, projectId, entityOwners);
  return targets.find(id => interfaceIds.has(id))
    || targets.find(id => domainIds.has(id))
    || targets.find(id => environmentIds.has(id))
    || targets.find(id => id === projectId);
}

export function buildTestTree(
  projectId: string,
  projectName: string,
  environments: Array<Pick<SuperworkEnvironment, "id" | "name">>,
  domains: SuperworkDomain[],
  cases: TestCaseResult[],
): TestTreeNode {
  const interfaceIds = new Set(domains.flatMap(domain => domain.interfaces.map(item => item.id)));
  const domainIds = new Set(domains.map(domain => domain.id));
  const environmentIds = new Set(environments.map(environment => environment.id));
  const entityOwners = domainForEntity(domains);
  const casesByTarget = new Map<string, TestCaseResult[]>();

  for (const item of cases) {
    const targetId = primaryTargetId(item, interfaceIds, domainIds, environmentIds, projectId, entityOwners);
    if (!targetId) continue;
    casesByTarget.set(targetId, [...(casesByTarget.get(targetId) || []), item]);
  }

  const sorted = <T extends { name: string }>(items: T[]) => [...items].sort((a, b) => a.name.localeCompare(b.name));
  const domainNodes = (environmentId: string): TestTreeNode[] => sorted(domains.filter(domain => domain.environmentId === environmentId)).map(domain => ({
    id: domain.id,
    kind: "domain",
    title: domain.name,
    cases: casesByTarget.get(domain.id) || [],
    coverageIds: [domain.id, ...domain.data.map(item => item.id), ...domain.features.map(item => item.id)],
    children: sorted(domain.interfaces.map(item => ({ id: item.id, name: item.title }))).map(item => ({
      id: item.id,
      kind: "interface",
      title: item.name,
      cases: casesByTarget.get(item.id) || [],
      coverageIds: [item.id],
      children: [],
    })),
  }));

  return {
    id: projectId,
    kind: "project",
    title: projectName,
    cases: casesByTarget.get(projectId) || [],
    coverageIds: [projectId],
    children: sorted(environments.map(item => ({ ...item, name: item.name }))).map(environment => ({
      id: environment.id,
      kind: "environment",
      title: environment.name,
      cases: casesByTarget.get(environment.id) || [],
      coverageIds: [environment.id],
      children: domainNodes(environment.id),
    })),
  };
}

export function testTreeNodeCounts(node: TestTreeNode, allCases: TestCaseResult[]): TestStatusCounts {
  const counts: TestStatusCounts = { passed: 0, failed: 0, untested: 0 };
  const subtreeCases = new Map<string, TestCaseResult>();
  const visit = (current: TestTreeNode) => {
    for (const item of current.cases) subtreeCases.set(item.testId, item);
    for (const child of current.children) visit(child);
  };
  visit(node);
  for (const item of node.cases) counts[testCaseState(item)] += 1;
  for (const child of node.children) {
    const childCounts = testTreeNodeCounts(child, allCases);
    counts.passed += childCounts.passed;
    counts.failed += childCounts.failed;
    counts.untested += childCounts.untested;
  }

  const coveredIds = new Set(allCases.flatMap(item => item.targetIds));
  const isCovered = node.coverageIds.some(id => coveredIds.has(id));
  if (!isCovered) counts.untested += 1;
  return counts;
}

export function testStatusCounts(
  projectId: string,
  environments: Array<Pick<SuperworkEnvironment, "id" | "name">>,
  domains: SuperworkDomain[],
  cases: TestCaseResult[],
): TestStatusCounts {
  const counts: TestStatusCounts = { passed: 0, failed: 0, untested: 0 };
  const interfaceIds = new Set(domains.flatMap(domain => domain.interfaces.map(item => item.id)));
  const domainIds = new Set(domains.map(domain => domain.id));
  const environmentIds = new Set(environments.map(environment => environment.id));
  const entityOwners = domainForEntity(domains);
  const covered = new Set<string>();
  for (const item of cases) {
    counts[testCaseState(item)] += 1;
    for (const targetId of coverageTargetIds(item, interfaceIds, domainIds, environmentIds, projectId, entityOwners)) covered.add(targetId);
  }
  const targets = [projectId, ...environments.map(item => item.id), ...domains.flatMap(domain => [domain.id, ...domain.interfaces.map(item => item.id)])];
  for (const id of targets) if (!covered.has(id)) counts.untested += 1;
  return counts;
}
