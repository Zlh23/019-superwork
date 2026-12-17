import type { TestOwner } from "../../../Backend/src/ProjectData/acceptanceContract";
import type { SuperworkDomain, SuperworkEnvironment } from "../../../Backend/src/ProjectData/localWorkspaceContract";
import type { TestCaseResult, TestCaseState } from "../../../Backend/src/ProjectValidation/testRunContract";

export type TestTreeNode = {
  id: string;
  kind: "project" | "environment" | "domain" | "interface" | "feature";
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
  owners: ReadonlyMap<string, TestOwner> = new Map(),
): TestTreeNode {
  const interfaceIds = new Set(domains.flatMap(domain => domain.interfaces.map(item => item.id)));
  const domainIds = new Set(domains.map(domain => domain.id));
  const environmentIds = new Set(environments.map(environment => environment.id));
  const entityOwners = domainForEntity(domains);
  function ownerKey(owner: TestOwner) {
    return JSON.stringify([owner.domainId, owner.kind, owner.id]);
  }
  const casesByTarget = new Map<string, TestCaseResult[]>();

  for (const item of cases) {
    const targetId = primaryTargetId(item, interfaceIds, domainIds, environmentIds, projectId, entityOwners);

    const assigned = owners.get(item.testId);
    const owner = assigned ? ownerKey(assigned) : targetId ?? projectId;
    casesByTarget.set(owner, [...(casesByTarget.get(owner) || []), item]);
  }

  const sorted = <T extends { name: string }>(items: T[]) => [...items].sort((a, b) => a.name.localeCompare(b.name));
  const domainNodes = (environmentId: string): TestTreeNode[] => sorted(domains.filter(domain => domain.environmentId === environmentId)).map(domain => ({
    id: domain.id,
    kind: "domain",
    title: domain.name,
    cases: casesByTarget.get(domain.id) || [],
    coverageIds: [domain.id, ...domain.data.map(item => item.id), ...domain.features.map(item => item.id)],
    children: (["feature", "interface"] as const).flatMap(kind => {
      const entries = kind === "feature" ? domain.features : domain.interfaces;
      return sorted(entries.map(item => ({ id: item.id, name: item.title }))).map(item => {
        const owned = casesByTarget.get(ownerKey({ kind, domainId: domain.id, id: item.id }));
        return {
          id: item.id, kind, title: item.name,
          cases: owned ?? (kind === "interface" ? casesByTarget.get(item.id) ?? [] : []),
          coverageIds: [item.id], children: [],
        };
      });
    }),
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
  const cases = new Map<string, TestCaseResult>();
  function collect(parent: TestTreeNode) {
    parent.cases.forEach(item => cases.set(item.testId, item));
    parent.children.forEach(collect);
  }
  collect(node);
  return countCases(node.kind === "project" ? allCases : [...cases.values()]);
}

function countCases(cases: TestCaseResult[]) {
  const counts = { passed: 0, failed: 0, untested: 0 };
  for (const item of cases) counts[testCaseState(item)] += 1;
  return counts;
}

export function testStatusCounts(
  projectId: string,
  environments: Array<Pick<SuperworkEnvironment, "id" | "name">>,
  domains: SuperworkDomain[],
  cases: TestCaseResult[],
): TestStatusCounts {
  return countCases(cases);
}
