import {
  measureFreePortNodeSize,
  type FreePortGraph,
  type FreePortNode,
  type FreePortNodeEdge,
  type FreePortPortEdge,
} from "../../../Frontend/vendor/021-FAE/Frontend Engine/src/ArchitectureEngine/packages/frontend-engine-ui/src/graph/freePortLayout.ts";
import type { ProjectGraph } from "./localWorkspaceContract";

const fallbackColor = "#8290a0";
const externalColor = "#a95ab8";
const palette = Array.from({ length: 12 }, (_, index) => `var(--color-distribution-${index + 1})`);
const idPart = (value: string) => encodeURIComponent(value);
const nameCollator = new Intl.Collator("zh-CN", { numeric: true, sensitivity: "base" });
const sortByName = <T extends { name: string }>(items: T[]) => [...items].sort((left, right) => nameCollator.compare(left.name, right.name));

function peerColor(graph: ProjectGraph, environmentId: string, external: boolean): string {
  if (external) return externalColor;
  const index = sortByName(graph.environments).findIndex(item => item.id === environmentId);
  return index < 0 ? fallbackColor : palette[index % palette.length];
}

/** Build exactly the FreePort Environment input that ProjectExplorer renders. */
export function environmentFreePortGraph(graph: ProjectGraph, environmentId: string): FreePortGraph {
  const environment = graph.environments.find(item => item.id === environmentId);
  if (!environment) return { nodes: [], edges: [] };

  type NodeDraft = {
    id: string;
    label: string;
    color: string;
    containerGroupId?: string;
    outputs: Array<{ id: string; label: string }>;
    inputs: string[];
  };
  const localDomains = sortByName(graph.domains.filter(domain => domain.environmentId === environmentId));
  const drafts = new Map<string, NodeDraft>();
  const edgesBySource = new Map<string, FreePortPortEdge[]>();
  const usedInputs = new Set<string>();
  const addNode = (draft: NodeDraft) => { drafts.set(draft.id, draft); };

  for (const domain of localDomains) {
    addNode({ id: `domain:${domain.id}`, label: domain.name, color: domain.accent || fallbackColor, containerGroupId: environmentId, outputs: [], inputs: [] });
  }

  const getPeer = (peerId: string, external: boolean) => {
    const prefix = external ? "peer-external-environment:" : "peer-environment:";
    const id = `${prefix}${peerId}`;
    if (!drafts.has(id)) {
      const peer = external
        ? graph.externalEnvironments.find(item => item.id === peerId)
        : graph.environments.find(item => item.id === peerId);
      addNode({ id, label: peer?.name || peerId, color: peerColor(graph, peerId, external), outputs: [], inputs: [] });
    }
    return drafts.get(id)!;
  };
  const addOutput = (owner: NodeDraft, key: string, label: string) => {
    const id = `out:${idPart(owner.id)}:${idPart(key)}`;
    if (!owner.outputs.some(port => port.id === id)) owner.outputs.push({ id, label });
    return id;
  };
  const addInput = (owner: NodeDraft, key: string) => {
    const id = `in:${idPart(owner.id)}:${idPart(key)}`;
    if (!usedInputs.has(id)) { usedInputs.add(id); owner.inputs.push(id); }
    return id;
  };
  const addEdge = (sourcePortId: string, targetPortId: string, id: string, label?: string, bidirectional = false) => {
    const edges = edgesBySource.get(sourcePortId) || [];
    edges.push({ id, ...(label ? { label } : {}), ...(bidirectional ? { bidirectional: true } : {}), sourcePortId, targetPortId });
    edgesBySource.set(sourcePortId, edges);
  };

  for (const iface of graph.interfaces) {
    const owner = iface.definitionDomainId ? drafts.get(`domain:${iface.definitionDomainId}`) : undefined;
    if (!owner) continue;
    const externallyOwned = graph.communications.some(call => call.interfaceId === iface.interfaceId && call.interfaceOwnerExternalEnvironmentId);
    if (!externallyOwned) addOutput(owner, `interface:${iface.interfaceId}`, iface.title);
  }

  for (const call of graph.communications) {
    const caller = call.callerDomainId ? graph.domains.find(domain => domain.id === call.callerDomainId) : undefined;
    const definition = call.definitionDomainId ? graph.domains.find(domain => domain.id === call.definitionDomainId) : undefined;
    const localCaller = caller?.environmentId === environmentId ? drafts.get(`domain:${caller.id}`) : undefined;
    const localDefinition = definition?.environmentId === environmentId ? drafts.get(`domain:${definition.id}`) : undefined;

    if (call.interfaceOwnerExternalEnvironmentId) {
      if (!localCaller) continue;
      const peer = getPeer(call.interfaceOwnerExternalEnvironmentId, true);
      const externalInterface = graph.externalEnvironments.find(item => item.id === call.interfaceOwnerExternalEnvironmentId)?.interfaces.find(item => item.id === call.interfaceId);
      addEdge(addOutput(peer, `provided:${call.interfaceId}`, externalInterface?.title || call.title), addInput(localCaller, `call:${call.id}`), `external-call:${call.id}`, call.title, Boolean(call.bidirectional));
      continue;
    }
    if (!definition || !call.definitionDomainId) continue;
    if (localDefinition) {
      if (!caller && call.callerExternalEnvironmentId) {
        const peer = getPeer(call.callerExternalEnvironmentId, true);
        addEdge(addOutput(localDefinition, `interface:${call.interfaceId}`, call.title), addInput(peer, `boundary:${call.interfaceId}`), `boundary-call:${call.id}`, call.title);
      } else if (caller && caller.id !== definition.id) {
        const targetNode = localCaller || getPeer(caller.environmentId, false);
        addEdge(addOutput(localDefinition, `interface:${call.interfaceId}`, call.title), addInput(targetNode, localCaller ? `call:${call.id}` : `boundary:${call.interfaceId}`), `domain-call:${call.id}`, call.title, Boolean(call.bidirectional));
      }
      continue;
    }
    if (localCaller && caller && caller.id !== definition.id) {
      const peer = getPeer(definition.environmentId, false);
      addEdge(addOutput(peer, `provided:${call.interfaceId}`, call.title), addInput(localCaller, `call:${call.id}`), `boundary-call:${call.id}`, call.title, Boolean(call.bidirectional));
    }
  }

  for (const relation of graph.callbackRelations || []) {
    const [fromId, toId] = relation.domainIds;
    const from = drafts.get(`domain:${fromId}`), to = drafts.get(`domain:${toId}`);
    if (!from || !to || fromId === toId) continue;
    const label = relation.callbacks.length ? relation.callbacks.join("、") : "回调";
    addEdge(addOutput(from, `callback:${relation.id}`, label), addInput(to, `callback:${relation.id}`), `callback:${relation.id}`, label, true);
  }

  const nodes: FreePortNode[] = [...drafts.values()].map(draft => {
    const size = measureFreePortNodeSize(draft.label, draft.outputs.map(port => port.label), draft.inputs.length);
    const groups = [];
    if (draft.outputs.length) groups.push({ id: `outputs:${idPart(draft.id)}`, portIds: draft.outputs.map(port => port.id), portLabels: Object.fromEntries(draft.outputs.map(port => [port.id, port.label])), order: "variable" as const, direction: "output" as const });
    if (draft.inputs.length) groups.push({ id: `inputs:${idPart(draft.id)}`, portIds: draft.inputs, order: "variable" as const, direction: "input" as const });
    return { id: draft.id, label: draft.label, color: draft.color, width: size.width, height: size.height, groups, ...(draft.containerGroupId ? { containerGroupId: draft.containerGroupId } : {}) };
  });
  const edges = [...edgesBySource.values()].flatMap(sourceEdges => {
    const uniqueTargets = [...new Map(sourceEdges.map(edge => [edge.targetPortId!, edge])).values()];
    if (uniqueTargets.length <= 1) return uniqueTargets;
    const first = uniqueTargets[0];
    return [{ id: `fanout:${first.id}`, ...(first.label ? { label: first.label } : {}), ...(first.bidirectional ? { bidirectional: true } : {}), sourcePortId: first.sourcePortId, targetPortIds: uniqueTargets.map(edge => edge.targetPortId!) }];
  });
  return { nodes, edges, containerGroups: [{ id: environmentId, label: environment.name }] };
}

/** Derive the Project overview from all Environment FreePort relations. */
export function projectFreePortGraph(project: ProjectGraph): FreePortGraph {
  const environmentColors = new Map(sortByName(project.environments).map((environment, index) => [environment.id, palette[index % palette.length]]));
  const environmentNames = new Map(project.environments.map(environment => [environment.id, environment.name]));
  const externalNames = new Map(project.externalEnvironments.map(environment => [environment.id, environment.name]));
  const endpoints = new Map<string, { id: string; label: string; color: string }>();
  const relations = new Map<string, FreePortNodeEdge>();
  const addEnvironment = (id: string, label: string, external: boolean) => {
    const nodeId = `${external ? "external-environment" : "environment"}:${id}`;
    if (!endpoints.has(nodeId)) endpoints.set(nodeId, { id: nodeId, label, color: external ? externalColor : environmentColors.get(id) || fallbackColor });
    return nodeId;
  };
  const ownerEnvironment = (nodeId: string, localEnvironmentId: string): string | undefined => {
    if (nodeId.startsWith("domain:")) return `environment:${localEnvironmentId}`;
    if (nodeId.startsWith("peer-environment:")) {
      const id = nodeId.slice("peer-environment:".length);
      return environmentNames.has(id) ? `environment:${id}` : undefined;
    }
    if (nodeId.startsWith("peer-external-environment:")) {
      const id = nodeId.slice("peer-external-environment:".length);
      return externalNames.has(id) ? `external-environment:${id}` : undefined;
    }
    return undefined;
  };
  for (const environment of sortByName(project.environments)) {
    const graph = environmentFreePortGraph(project, environment.id);
    const group = graph.containerGroups?.find(item => item.id === environment.id);
    if (group) addEnvironment(group.id, group.label || environment.name, false);
    const ownerByPort = new Map<string, string>();
    for (const node of graph.nodes) {
      const endpointId = ownerEnvironment(node.id, environment.id);
      if (!endpointId) continue;
      const external = endpointId.startsWith("external-environment:");
      const ownerId = endpointId.slice(endpointId.indexOf(":") + 1);
      addEnvironment(ownerId, external ? externalNames.get(ownerId) || ownerId : environmentNames.get(ownerId) || ownerId, external);
      for (const port of node.groups.flatMap(groupPort => groupPort.portIds)) ownerByPort.set(port, endpointId);
    }
    for (const edge of graph.edges) {
      if (!("sourcePortId" in edge)) continue;
      const sourceId = ownerByPort.get(edge.sourcePortId);
      if (!sourceId) continue;
      const targets = edge.targetPortIds ?? (edge.targetPortId ? [edge.targetPortId] : []);
      for (const targetPortId of targets) {
        const targetId = ownerByPort.get(targetPortId);
        if (!targetId || sourceId === targetId) continue;
        const key = `${sourceId}\u0000${targetId}`;
        if (!relations.has(key)) relations.set(key, { id: `project-relation:${encodeURIComponent(sourceId)}:${encodeURIComponent(targetId)}`, sourceNodeId: sourceId, targetNodeId: targetId });
      }
    }
  }
  const nodes: FreePortNode[] = [...endpoints.values()].map(endpoint => {
    const size = measureFreePortNodeSize(endpoint.label, []);
    return { ...endpoint, width: size.width, height: size.height, groups: [] };
  });
  return { nodes, edges: [...relations.values()], containerGroups: [] };
}
