"use client";

import { useMemo } from "react";
import {
  measureFreePortNodeSize,
  type FreePortGraph,
  type FreePortNode,
  type FreePortNodeEdge,
} from "@021/frontend-engine-ui";
import { PersistentFreePortGraphCanvas } from "./PersistentFreePortGraphCanvas";
import type { ProjectGraph } from "../../../../Backend/src/ProjectData/localWorkspaceContract";
import { sortByName } from "../nameOrder";
import { DISTRIBUTION_PALETTE } from "../domainColors";
import { environmentFreePortGraph } from "./EnvironmentGraphSpaceCanvas";

type ProjectGraphModel = {
  graph: FreePortGraph;
  environmentNames: Map<string, string>;
};

const fallbackColor = "#8290a0";
const externalColor = "#a95ab8";

/** Build the project overview by collapsing Environment graphs to Node edges. */
export function projectFreePortGraph(project: ProjectGraph): ProjectGraphModel {
  const environmentColors = new Map(sortByName(project.environments).map((environment, index) => [
    environment.id,
    DISTRIBUTION_PALETTE[index % DISTRIBUTION_PALETTE.length] || fallbackColor,
  ]));
  const environmentNames = new Map(project.environments.map(environment => [environment.id, environment.name]));
  const externalNames = new Map(project.externalEnvironments.map(environment => [environment.id, environment.name]));
  const endpoints = new Map<string, { id: string; label: string; color: string }>();
  const relations = new Map<string, FreePortNodeEdge>();

  const addEnvironment = (id: string, label: string, external: boolean) => {
    const nodeId = `${external ? "external-environment" : "environment"}:${id}`;
    if (!endpoints.has(nodeId)) endpoints.set(nodeId, {
      id: nodeId,
      label,
      color: external ? externalColor : environmentColors.get(id) || fallbackColor,
    });
    return nodeId;
  };

  const ownerEnvironment = (nodeId: string, localEnvironmentId: string): string | undefined => {
    if (nodeId.startsWith("domain:")) return `environment:${localEnvironmentId}`;
    if (nodeId.startsWith("peer-environment:")) {
      const environmentId = nodeId.slice("peer-environment:".length);
      return environmentNames.has(environmentId) ? `environment:${environmentId}` : undefined;
    }
    if (nodeId.startsWith("peer-external-environment:")) {
      const externalId = nodeId.slice("peer-external-environment:".length);
      return externalNames.has(externalId) ? `external-environment:${externalId}` : undefined;
    }
    return undefined;
  };

  for (const environment of sortByName(project.environments)) {
    const environmentModel = environmentFreePortGraph(project, environment.id);
    const group = environmentModel.graph.containerGroups?.find(item => item.id === environment.id);
    if (group) addEnvironment(group.id, group.label || environment.name, false);

    const ownerByPort = new Map<string, string>();
    for (const node of environmentModel.graph.nodes) {
      const endpointId = ownerEnvironment(node.id, environment.id);
      if (!endpointId) continue;
      const isExternal = endpointId.startsWith("external-environment:");
      const ownerId = endpointId.slice(endpointId.indexOf(":") + 1);
      addEnvironment(ownerId,
        isExternal ? externalNames.get(ownerId) || ownerId : environmentNames.get(ownerId) || ownerId,
        isExternal);
      for (const port of node.groups.flatMap(portGroup => portGroup.portIds)) ownerByPort.set(port, endpointId);
    }

    for (const edge of environmentModel.graph.edges) {
      if (!("sourcePortId" in edge)) continue;
      const sourceId = ownerByPort.get(edge.sourcePortId);
      if (!sourceId) continue;
      const targets = edge.targetPortIds ?? (edge.targetPortId ? [edge.targetPortId] : []);
      for (const targetPortId of targets) {
        const targetId = ownerByPort.get(targetPortId);
        if (!targetId || sourceId === targetId) continue;
        const key = `${sourceId}\u0000${targetId}`;
        if (!relations.has(key)) relations.set(key, {
          id: `project-relation:${encodeURIComponent(sourceId)}:${encodeURIComponent(targetId)}`,
          sourceNodeId: sourceId,
          targetNodeId: targetId,
        });
      }
    }
  }

  const nodes: FreePortNode[] = [...endpoints.values()].map(endpoint => {
    const size = measureFreePortNodeSize(endpoint.label, []);
    return { id: endpoint.id, label: endpoint.label, color: endpoint.color, width: size.width, height: size.height, groups: [] };
  });
  const edges = [...relations.values()];

  return { graph: { nodes, edges, containerGroups: [] }, environmentNames };
}

export function ProjectGraphSpaceCanvas({ projectKey, graph, onSelectEnvironment }: { projectKey: string; graph: ProjectGraph; onSelectEnvironment?: (environmentName: string) => void }) {
  const model = useMemo(() => projectFreePortGraph(graph), [graph]);
  const onSelect = (selection: { kind: "node" | "port"; id: string }) => {
    if (selection.kind !== "node") return;
    const id = selection.id.startsWith("environment:") ? selection.id.slice("environment:".length) : undefined;
    const name = id ? model.environmentNames.get(id) : undefined;
    if (name) onSelectEnvironment?.(name);
  };
  return <div className="project-graph__free-port-project">
    <PersistentFreePortGraphCanvas projectKey={projectKey} scope="project" graph={model.graph} ariaLabel="项目图：Environment 及其通信关系" onSelect={onSelect}/>
  </div>;
}
