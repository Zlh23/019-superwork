import type { SuperworkProjectData } from "./localWorkspaceContract";
import { loadSuperworkProject } from "./localWorkspaceData";
import type { CurrentVersionDocumentReference, RoadmapDocument } from "./roadmapContract";
import { readProjectRoadmap, RoadmapError } from "./roadmapService";
import { readTaskTestTargets, selectTaskTests } from "../ProjectValidation/testRunService";

type Reference = CurrentVersionDocumentReference | { kind: "interface"; externalEnvironmentId: string; id: string };

function resolveDocument(snapshot: SuperworkProjectData, ref: Reference) {
  if ("externalEnvironmentId" in ref) return snapshot.project.projectGraph.externalEnvironments
    .find(e => e.id === ref.externalEnvironmentId)?.interfaces.find(i => i.id === ref.id);
  if (ref.kind === "environment") return snapshot.environments.find(e => e.id === ref.id);
  const domainId = ref.kind === "domain" ? ref.id : ref.domainId;
  const domain = snapshot.environments.flatMap(e => e.domains).find(d => d.id === domainId);
  if (!domain || ref.kind === "domain") return domain;
  const items = ref.kind === "interface" ? domain.interfaces : ref.kind === "feature" ? domain.features : domain.data;
  return items.find(i => i.id === ref.id);
}

function preview(value: string, size = 600) {
  return { text: value.slice(0, size), truncated: value.length > size };
}

export async function readTaskContext(projectKey: string, taskId: string, include: readonly ("documents" | "tests" | "evidence")[] = []) {
  const { document } = await readProjectRoadmap(projectKey, { localOnly: true });
  const plan = document.launchPlans.current;
  const record = plan.tasks.find(t => t.id === taskId);
  if (!record) throw new RoadmapError(`找不到当前任务: ${taskId}`, "NOT_FOUND");
  const { acceptanceEvidence, ...task } = record;
  const base = {
    projectKey, task,
    milestones: document.roadmap.milestones.filter(m => task.milestoneIds.includes(m.id)).map(({ id, title, status }) => ({ id, title, status })),
    evidenceCount: acceptanceEvidence.length,
  };
  const snapshot = include.includes("documents") || include.includes("tests")
    ? await loadSuperworkProject({ projectName: projectKey, includeSourceLineCounts: false })
    : undefined;
  const documents = snapshot && include.includes("documents") ? task.relatedDocuments.map(target => {
    const item = resolveDocument(snapshot, target);
    if (!item) return { target, missing: true };
    const description = "sections" in item ? item.sections.map(s => s.title + "\n" + s.contentMarkdown).join("\n")
      : "intro" in item ? item.intro : "introduction" in item ? item.introduction : item.descriptionMarkdown;
    return { target, title: "title" in item ? item.title : item.name, ...preview(description) };
  }) : undefined;
  const tests = snapshot && include.includes("tests") ? selectTaskTests(snapshot, record) : undefined;
  const currentTests = snapshot && tests ? await readTaskTestTargets(projectKey, snapshot, task.testTargets, tests.map(test => test.id)) : undefined;
  return {
    ...base,
    ...(documents && { documents }),
    ...(tests && { currentTests, selectedTests: tests.map(({ id, title, owner, execution }) => ({ id, title, owner, execution })) }),
    ...(include.includes("evidence") && { historicalEvidence: { total: acceptanceEvidence.length, offset: Math.max(0, acceptanceEvidence.length - 3),
      items: acceptanceEvidence.slice(-3).map(value => preview(value)) } }),
  };
}

export function recordedRelations(snapshot: SuperworkProjectData, document: RoadmapDocument, target: Reference, depth: number) {
  if (!resolveDocument(snapshot, target)) throw new RoadmapError("找不到指定文档", "NOT_FOUND");
  const graph = snapshot.project.projectGraph;
  const owner = "externalEnvironmentId" in target ? "external:" + target.externalEnvironmentId
    : "domain:" + ("domainId" in target ? target.domainId : target.id);
  const bindings = graph.communications.map(call => ({
    from: call.callerDomainId ? "domain:" + call.callerDomainId : "external:" + call.callerExternalEnvironmentId,
    to: call.definitionDomainId ? "domain:" + call.definitionDomainId : "external:" + call.interfaceOwnerExternalEnvironmentId,
    interfaceId: call.interfaceId, bidirectional: !!call.bidirectional,
    source: call.definitionDomainId ? "projectGraph.interfaces" : "projectGraph.externalEnvironments",
  }));
  const tasks = document.launchPlans.current.tasks.filter(t => t.relatedDocuments.some(r =>
    r.kind === target.kind && r.id === target.id && ("domainId" in r ? "domain:" + r.domainId === owner : true)
  )).map(t => ({ taskId: t.id, source: "relatedDocuments" }));
  const seen = new Set<string>();
  const visited = new Set([owner]);
  const edges = [];
  let frontier = new Set([owner]);
  for (let hop = 1; hop <= depth && frontier.size; hop++) {
    const next = new Set<string>();
    for (const edge of bindings) {
      if (!frontier.has(edge.from) && !frontier.has(edge.to)) continue;
      if (hop === 1 && target.kind === "interface" && (edge.interfaceId !== target.id || edge.to !== owner)) continue;
      const key = JSON.stringify(edge);
      if (seen.has(key)) continue;
      seen.add(key);
      edges.push({ ...edge, hop });
      for (const id of [edge.from, edge.to]) if (!visited.has(id)) { visited.add(id); next.add(id); }
    }
    frontier = next;
  }
  return { target, owner, tasks, depth, edges, scope: target.kind === "feature" ? "所属 Domain 的绑定，不代表 Feature 直接调用" : "接口调用方指向定义方",
    ...(!edges.length ? { notice: "未找到已登记的接口绑定，不能据此断言没有影响。" } : {}) };
}
