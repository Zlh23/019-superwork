"use client";

import { useMemo } from "react";
import {
  FreePortGraphCanvas,
  measureFreePortNodeSize,
  type FreePortGraph,
  type FreePortNode,
  type FreePortPortEdge,
} from "@021/frontend-engine-ui";
import type { ProjectGraph } from "../../../../Backend/src/ProjectData/localWorkspaceContract";
import { sortByName } from "../nameOrder";
import { DISTRIBUTION_PALETTE } from "../domainColors";

type EnvironmentGraphSpaceCanvasProps = {
  graph: ProjectGraph;
  environmentId: string;
  onSelectEnvironment?: (environmentName: string) => void;
  onSelectDomain?: (domainId: string) => void;
  onSelectInterface?: (interfaceId: string) => void;
};

type NodeDraft = {
  id: string;
  label: string;
  color: string;
  containerGroupId?: string;
  outputs: Array<{ id: string; label: string }>;
  inputs: string[];
};

export type EnvironmentGraphModel = {
  graph: FreePortGraph;
  nodeSelections: Map<string, { kind: "domain" | "environment"; id: string; name?: string }>;
  portInterfaces: Map<string, string>;
};

const fallbackColor = "#8290a0";
const externalColor = "#a95ab8";
const idPart = (value: string) => encodeURIComponent(value);

function peerColor(graph: ProjectGraph, environmentId: string, external: boolean) {
  if (external) return externalColor;
  const index = sortByName(graph.environments).findIndex(item => item.id === environmentId);
  return index < 0 ? fallbackColor : DISTRIBUTION_PALETTE[index % DISTRIBUTION_PALETTE.length];
}

/** Convert the 019 Environment contract directly into 021's component input. */
export function environmentFreePortGraph(graph: ProjectGraph, environmentId: string): EnvironmentGraphModel {
  const environment = graph.environments.find(item => item.id === environmentId);
  if (!environment) return { graph: { nodes: [], edges: [] }, nodeSelections: new Map(), portInterfaces: new Map() };

  const localDomains = sortByName(graph.domains.filter(domain => domain.environmentId === environmentId));
  const drafts = new Map<string, NodeDraft>();
  const nodeSelections = new Map<string, EnvironmentGraphModel["nodeSelections"] extends Map<string, infer T> ? T : never>();
  const portInterfaces = new Map<string, string>();
  const edgesBySource = new Map<string, FreePortPortEdge[]>();
  const usedInputs = new Set<string>();

  const addNode = (draft: NodeDraft) => { drafts.set(draft.id, draft); };
  for (const domain of localDomains) {
    const id = `domain:${domain.id}`;
    addNode({ id, label: domain.name, color: domain.accent || fallbackColor, containerGroupId: environmentId, outputs: [], inputs: [] });
    nodeSelections.set(id, { kind: "domain", id: domain.id });
  }

  const getPeer = (peerId: string, external: boolean) => {
    const prefix = external ? "peer-external-environment:" : "peer-environment:";
    const id = `${prefix}${peerId}`;
    if (!drafts.has(id)) {
      const peer = external
        ? graph.externalEnvironments.find(item => item.id === peerId)
        : graph.environments.find(item => item.id === peerId);
      const label = peer?.name || peerId;
      addNode({ id, label, color: peerColor(graph, peerId, external), outputs: [], inputs: [] });
      if (!external && peer) nodeSelections.set(id, { kind: "environment", id: peer.id, name: peer.name });
    }
    return drafts.get(id)!;
  };

  const addOutput = (owner: NodeDraft, key: string, label: string, interfaceId?: string) => {
    const id = `out:${idPart(owner.id)}:${idPart(key)}`;
    if (!owner.outputs.some(port => port.id === id)) owner.outputs.push({ id, label });
    if (interfaceId) portInterfaces.set(id, interfaceId);
    return id;
  };

  const addInput = (owner: NodeDraft, key: string) => {
    const id = `in:${idPart(owner.id)}:${idPart(key)}`;
    if (!usedInputs.has(id)) { usedInputs.add(id); owner.inputs.push(id); }
    return id;
  };

  const addEdge = (sourcePortId: string, targetPortId: string, id: string, label?: string) => {
    const current = edgesBySource.get(sourcePortId) || [];
    current.push({ id, label, sourcePortId, targetPortId });
    edgesBySource.set(sourcePortId, current);
  };

  // Every declared local Interface gets a visible output Port, even when unused.
  for (const iface of graph.interfaces) {
    const owner = iface.definitionDomainId ? drafts.get(`domain:${iface.definitionDomainId}`) : undefined;
    if (!owner) continue;
    const externallyOwned = graph.communications.some(call => call.interfaceId === iface.interfaceId && call.interfaceOwnerExternalEnvironmentId);
    if (externallyOwned) continue;
    addOutput(owner, `interface:${iface.interfaceId}`, iface.title, iface.interfaceId);
  }

  for (const call of graph.communications) {
    const caller = call.callerDomainId ? graph.domains.find(domain => domain.id === call.callerDomainId) : undefined;
    const definition = call.definitionDomainId ? graph.domains.find(domain => domain.id === call.definitionDomainId) : undefined;
    const localCaller = caller?.environmentId === environmentId ? drafts.get(`domain:${caller!.id}`) : undefined;
    const localDefinition = definition?.environmentId === environmentId ? drafts.get(`domain:${definition!.id}`) : undefined;

    if (call.interfaceOwnerExternalEnvironmentId) {
      if (!localCaller) continue;
      const peer = getPeer(call.interfaceOwnerExternalEnvironmentId, true);
      const externalInterface = graph.externalEnvironments.find(item => item.id === call.interfaceOwnerExternalEnvironmentId)?.interfaces.find(item => item.id === call.interfaceId);
      const source = addOutput(peer, `provided:${call.interfaceId}`, externalInterface?.title || call.title, call.interfaceId);
      const target = addInput(localCaller, `call:${call.id}`);
      addEdge(source, target, `external-call:${call.id}`, call.title);
      continue;
    }

    if (!definition || !call.definitionDomainId) continue;
    if (localDefinition) {
      // Local provider to a local or peer caller.
      if (!caller && call.callerExternalEnvironmentId) {
        const peer = getPeer(call.callerExternalEnvironmentId, true);
        const source = addOutput(localDefinition, `interface:${call.interfaceId}`, call.title, call.interfaceId);
        const target = addInput(peer, `boundary:${call.interfaceId}`);
        addEdge(source, target, `boundary-call:${call.id}`, call.title);
      } else if (caller && caller.id !== definition.id) {
        const targetNode = localCaller || getPeer(caller.environmentId, false);
        const source = addOutput(localDefinition, `interface:${call.interfaceId}`, call.title, call.interfaceId);
        const target = localCaller ? addInput(targetNode, `call:${call.id}`) : addInput(targetNode, `boundary:${call.interfaceId}`);
        addEdge(source, target, `domain-call:${call.id}`, call.title);
        if (call.bidirectional && localCaller) {
          const returnSource = addOutput(localCaller, `callback:${call.id}`, "回调");
          const returnTarget = addInput(localDefinition, `callback:${call.id}`);
          addEdge(returnSource, returnTarget, `domain-callback:${call.id}`, "回调");
        }
      }
      continue;
    }

    // A peer provider exposes only the Interface Port needed by this Environment.
    if (localCaller && caller && caller.id !== definition.id) {
      const peer = getPeer(definition.environmentId, false);
      const source = addOutput(peer, `provided:${call.interfaceId}`, call.title, call.interfaceId);
      const target = addInput(localCaller, `call:${call.id}`);
      addEdge(source, target, `boundary-call:${call.id}`, call.title);
      if (call.bidirectional) {
        const returnSource = addOutput(localCaller, `callback:${call.id}`, "回调");
        const returnTarget = addInput(peer, `callback:${call.id}`);
        addEdge(returnSource, returnTarget, `boundary-callback:${call.id}`, "回调");
      }
    }
  }

  // Callback collaboration is a separate Domain-to-Domain relationship.
  for (const relation of graph.callbackRelations || []) {
    const [fromId, toId] = relation.domainIds;
    const from = drafts.get(`domain:${fromId}`), to = drafts.get(`domain:${toId}`);
    if (!from || !to || fromId === toId) continue;
    const label = relation.callbacks.length ? relation.callbacks.join("、") : "回调";
    const forwardSource = addOutput(from, `callback:${relation.id}:forward`, label);
    const forwardTarget = addInput(to, `callback:${relation.id}:forward`);
    addEdge(forwardSource, forwardTarget, `callback:${relation.id}:forward`, label);
    const reverseSource = addOutput(to, `callback:${relation.id}:reverse`, label);
    const reverseTarget = addInput(from, `callback:${relation.id}:reverse`);
    addEdge(reverseSource, reverseTarget, `callback:${relation.id}:reverse`, label);
  }

  const nodes: FreePortNode[] = [...drafts.values()].map(draft => {
    const outputLabels = draft.outputs.map(port => port.label);
    const size = measureFreePortNodeSize(draft.label, outputLabels, draft.inputs.length);
    const groups = [];
    if (draft.outputs.length) groups.push({
      id: `outputs:${idPart(draft.id)}`,
      portIds: draft.outputs.map(port => port.id),
      portLabels: Object.fromEntries(draft.outputs.map(port => [port.id, port.label])),
      order: "variable" as const,
      direction: "output" as const,
    });
    if (draft.inputs.length) groups.push({
      id: `inputs:${idPart(draft.id)}`,
      portIds: draft.inputs,
      order: "variable" as const,
      direction: "input" as const,
    });
    return { id: draft.id, label: draft.label, color: draft.color, width: size.width, height: size.height, groups, ...(draft.containerGroupId ? { containerGroupId: draft.containerGroupId } : {}) };
  });

  const edges = [...edgesBySource.values()].flatMap(sourceEdges => {
    const uniqueTargets = [...new Map(sourceEdges.map(edge => [edge.targetPortId!, edge])).values()];
    return uniqueTargets.length > 1
      ? [{ id: `fanout:${uniqueTargets[0].id}`, label: uniqueTargets[0].label, sourcePortId: uniqueTargets[0].sourcePortId, targetPortIds: uniqueTargets.map(edge => edge.targetPortId!) }]
      : uniqueTargets;
  });
  return {
    graph: { nodes, edges, containerGroups: [{ id: environmentId, label: environment.name }] },
    nodeSelections,
    portInterfaces,
  };
}

export function EnvironmentGraphSpaceCanvas({ graph, environmentId, onSelectEnvironment, onSelectDomain, onSelectInterface }: EnvironmentGraphSpaceCanvasProps) {
  const model = useMemo(() => environmentFreePortGraph(graph, environmentId), [graph, environmentId]);
  const onSelect = (selection: { kind: "node" | "port"; id: string }) => {
    if (selection.kind === "port") {
      const interfaceId = model.portInterfaces.get(selection.id);
      if (interfaceId) onSelectInterface?.(interfaceId);
      return;
    }
    const target = model.nodeSelections.get(selection.id);
    if (target?.kind === "domain") onSelectDomain?.(target.id);
    else if (target?.kind === "environment" && target.name) onSelectEnvironment?.(target.name);
  };
  const name = graph.environments.find(item => item.id === environmentId)?.name || environmentId;
  return <div className="project-graph__free-port-environment">
    <FreePortGraphCanvas graph={model.graph} ariaLabel={`${name} Environment 关系图`} onSelect={onSelect}/>
  </div>;
}
