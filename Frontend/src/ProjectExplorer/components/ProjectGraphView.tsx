"use client";

import { lazy, Suspense } from "react";
import type { ElkExtendedEdge, ElkNode } from "elkjs";
import type { ProjectGraph } from "../../../../Backend/src/ProjectData/localWorkspaceContract";
import { sortByName } from "../nameOrder";
import { MarkdownView } from "./MarkdownView";
import { DocumentChangeMarker } from "./DesignDescription";
import { compareEntity, documentValueChanged } from "../documentComparison";
import { ENVIRONMENT_INTERFACE_CARD_GAP, orderEnvironmentInterfaces } from "./refineEnvironmentGraphLayout";
import { GRAPH_LABEL_FONT_SIZE, graphDomainNodeId, graphExternalProviderInterfaceNodeId, graphInterfaceNodeId, graphPeerInterfaceNodeId, measureTextWidth, wrapGraphLabel } from "./projectGraphUtils";

const EnvironmentGraphSpaceCanvas = lazy(() => import("./EnvironmentGraphSpaceCanvas").then(module => ({ default: module.EnvironmentGraphSpaceCanvas })));
const ProjectGraphSpaceCanvas = lazy(() => import("./ProjectGraphSpaceCanvas").then(module => ({ default: module.ProjectGraphSpaceCanvas })));

type GraphLayoutNode = ElkNode & { superworkTitle?: string; superworkSubtitle?: string; superworkInterfaceId?: string; superworkBoundary?: boolean; superworkBoundaryDirection?: BoundaryInterface["direction"]; superworkExternal?: boolean; superworkAccent?: string; superworkDomainId?: string };

type BoundaryInterface = {
  interfaceId: string;
  title: string;
  subtitle: string;
  direction: "PROVIDED" | "CONSUMED";
  providerDomainId?: string;
  domainIds: string[];
  peerNodeIds: string[];
};

type BoundaryPeer = { id: string; name: string; external: boolean };

type ProjectGraphViewProps = {
  projectKey: string;
  graph: ProjectGraph;
  projectPurpose?: string;
  previousProjectPurpose?: string;
  comparisonActive?: boolean;
  environmentId?: string;
  environmentIntroduction?: string;
  environmentDependencies?: string[];
  previousEnvironmentIntroduction?: string;
  onSelectEnvironment?: (environmentName: string) => void;
  onSelectDomain?: (domainId: string) => void;
  onSelectInterface?: (interfaceId: string) => void;
};

/** Domain Interfaces stay local; peer Environments expose only the boundary plug-ins relevant to this Environment. */
export function environmentBoundaryInterfaces(graph: ProjectGraph, environmentId: string): BoundaryInterface[] {
  const byInterface = new Map<string, BoundaryInterface>();
  for (const call of graph.communications) {
    if (call.interfaceOwnerExternalEnvironmentId) {
      const caller = call.callerDomainId ? graph.domains.find(domain => domain.id === call.callerDomainId) : undefined;
      if (caller?.environmentId !== environmentId) continue;
      const peerNodeId = `peer-external-environment:${call.interfaceOwnerExternalEnvironmentId}`;
      const external = graph.externalEnvironments.find(item => item.id === call.interfaceOwnerExternalEnvironmentId);
      const iface = external?.interfaces.find(item => item.id === call.interfaceId);
      const current = byInterface.get(call.interfaceId);
      if (current) {
        if (!current.domainIds.includes(caller.id)) current.domainIds.push(caller.id);
        continue;
      }
      byInterface.set(call.interfaceId, {
        interfaceId: call.interfaceId,
        title: call.title,
        subtitle: iface?.subtitle || "",
        direction: "CONSUMED",
        domainIds: [caller.id],
        peerNodeIds: [peerNodeId],
      });
      continue;
    }
    const definition = graph.domains.find(domain => domain.id === call.definitionDomainId);
    const caller = call.callerDomainId ? graph.domains.find(domain => domain.id === call.callerDomainId) : undefined;
    const definitionIsLocal = definition?.environmentId === environmentId;
    const callerIsLocal = caller?.environmentId === environmentId;
    const isProvidedHere = definitionIsLocal && !callerIsLocal;
    const isConsumedHere = callerIsLocal && !definitionIsLocal;
    if ((!isProvidedHere && !isConsumedHere) || !definition) continue;
    const localDomainId = isProvidedHere ? definition.id : caller?.id;
    if (!localDomainId) continue;
    const peerNodeId = isProvidedHere
      ? caller ? `peer-environment:${caller.environmentId}`
        : call.callerExternalEnvironmentId ? `peer-external-environment:${call.callerExternalEnvironmentId}` : undefined
      : `peer-environment:${definition.environmentId}`;
    if (!peerNodeId) continue;
    const current = byInterface.get(call.interfaceId);
    if (current) {
      if (!current.domainIds.includes(localDomainId)) current.domainIds.push(localDomainId);
      if (!current.peerNodeIds.includes(peerNodeId)) current.peerNodeIds.push(peerNodeId);
      continue;
    }
    byInterface.set(call.interfaceId, {
      interfaceId: call.interfaceId,
      title: call.title,
      subtitle: graph.interfaces.find(item => item.interfaceId === call.interfaceId)?.name || "",
      direction: isProvidedHere ? "PROVIDED" : "CONSUMED",
      providerDomainId: definition.id,
      domainIds: [localDomainId],
      peerNodeIds: [peerNodeId],
    });
  }
  return [...byInterface.values()];
}

function boundaryPeerNodes(graph: ProjectGraph, boundary: BoundaryInterface[]): BoundaryPeer[] {
  const peers = new Map<string, BoundaryPeer>();
  for (const item of boundary) for (const id of item.peerNodeIds) {
    if (id.startsWith("peer-environment:")) {
      const environmentId = id.slice("peer-environment:".length);
      const environment = graph.environments.find(candidate => candidate.id === environmentId);
      if (environment) peers.set(id, { id, name: environment.name, external: false });
    } else if (id.startsWith("peer-external-environment:")) {
      const externalId = id.slice("peer-external-environment:".length);
      const environment = graph.externalEnvironments.find(candidate => candidate.id === externalId);
      if (environment) peers.set(id, { id, name: environment.name, external: true });
    }
  }
  return sortByName([...peers.values()]);
}

function estimateLabelWidth(text: string, minimum: number, maximum: number, fontSize = GRAPH_LABEL_FONT_SIZE, padding = 18) {
  return Math.min(maximum, Math.max(minimum, Math.ceil(measureTextWidth(text, fontSize) + padding)));
}

function graphDirection(aspectRatio: number) {
  return aspectRatio >= 1 ? "RIGHT" : "DOWN";
}

function interfaceCardLayout(title: string, maxWidth: number) {
  const width = Math.min(maxWidth, Math.max(108, Math.ceil(measureTextWidth(title, 10) + 24)));
  const titleLines = wrapGraphLabel(title, width - 20, 10);
  return { width, height: Math.max(25, titleLines.length * 12 + 8), titleLines };
}

export function environmentLayoutInput(graph: ProjectGraph, environmentId: string, width: number, aspectRatio: number): ElkNode {
  const environment = graph.environments.find(item => item.id === environmentId);
  const domains = sortByName(graph.domains.filter(domain => domain.environmentId === environmentId));
  if (!environment) return { id: "environment-graph", children: [] };
  const boundary = environmentBoundaryInterfaces(graph, environmentId);
  const providedBoundaryById = new Map(boundary.filter(item => item.direction === "PROVIDED").map(item => [item.interfaceId, item]));
  const externalProviderInterfaceIds = new Set(graph.communications
    .filter(call => Boolean(call.interfaceOwnerExternalEnvironmentId))
    .map(call => call.interfaceId));
  const maxCardWidth = Math.max(128, Math.min(216, width * .42));
  const domainChildren: ElkNode[] = domains.map(domain => {
    const inboundConnections = graph.communications.filter(call => call.callerDomainId === domain.id
      && call.definitionDomainId !== domain.id).length;
    return ({
    id: graphDomainNodeId(domain.id),
    // ELK collapses compound nodes with no children to 0×0. A Domain still
    // needs a real surface when it has no declared Interfaces, and its title
    // plus the Interface-count badge must fit even when its cards are narrower.
    width: estimateLabelWidth(domain.name, 112, maxCardWidth, 12, 46),
    // A Domain with several callers needs room for distinct arrowheads along
    // its ingress edge. Keeping every target at 42px stacked the ports so
    // closely that separate relationships looked like one merged line.
    height: Math.max(42, inboundConnections > 2 ? 24 + inboundConnections * 10 : 42),
    layoutOptions: {
      "elk.algorithm": "layered",
      "elk.direction": "DOWN",
      "elk.padding": "[top=24,left=8,bottom=8,right=8]",
      "elk.spacing.nodeNode": String(ENVIRONMENT_INTERFACE_CARD_GAP),
    },
    children: [
      ...orderEnvironmentInterfaces(graph.interfaces.filter(item => item.definitionDomainId === domain.id && !externalProviderInterfaceIds.has(item.interfaceId))).map(iface => {
      const card = interfaceCardLayout(iface.title, maxCardWidth);
      const boundaryInterface = providedBoundaryById.get(iface.interfaceId);
      return {
        id: graphInterfaceNodeId(iface.interfaceId),
        width: card.width,
        height: card.height,
        superworkInterfaceId: iface.interfaceId,
        superworkTitle: iface.title,
        superworkSubtitle: iface.name,
        ...(boundaryInterface ? { superworkBoundary: true } : {}),
      } as ElkNode;
      }),
    ],
    });
  });
  const domainIds = new Set(domains.map(domain => domain.id));
  const internalEdges: ElkExtendedEdge[] = graph.communications.flatMap(call => {
    const caller = call.callerDomainId ? graph.domains.find(item => item.id === call.callerDomainId) : undefined;
    const definition = graph.domains.find(item => item.id === call.definitionDomainId);
    if (!caller || !definition || caller.id === definition.id
      || caller.environmentId !== environmentId || definition.environmentId !== environmentId
      || !domainIds.has(caller.id) || !graph.interfaces.some(item => item.definitionDomainId === definition.id && item.interfaceId === call.interfaceId)) return [];
    return [{
      id: `domain-interface:${call.id}`,
      // Dependency arrows point from the declared Interface to its caller.
      sources: [graphInterfaceNodeId(call.interfaceId)],
      targets: [graphDomainNodeId(caller.id)],
    }];
  });
  const callbackRelations = graph.callbackRelations || [];
  const callbackEdges: ElkExtendedEdge[] = callbackRelations.flatMap(relation => {
    const [firstDomainId, secondDomainId] = relation.domainIds;
    const from = graph.domains.find(domain => domain.id === firstDomainId);
    const to = graph.domains.find(domain => domain.id === secondDomainId);
    if (!from || !to || from.id === to.id || from.environmentId !== environmentId || to.environmentId !== environmentId) return [];
    return [{
      id: `callback:${relation.id}`,
      sources: [graphDomainNodeId(from.id)],
      targets: [graphDomainNodeId(to.id)],
      labels: [{ text: "回调", width: 40, height: 20 }],
    }];
  });
  const peers = boundaryPeerNodes(graph, boundary);
  const peerNodes: ElkNode[] = peers.map(peer => {
    const peerInterfaces = orderEnvironmentInterfaces(boundary.filter(item => item.peerNodeIds.includes(peer.id)));
    const interfaceNodes: ElkNode[] = peerInterfaces.map(item => {
      const card = interfaceCardLayout(item.title, maxCardWidth);
      const externalProviderId = peer.external ? item.peerNodeIds.find(id => id === peer.id)?.slice("peer-external-environment:".length) : undefined;
      return {
        // The external provider's plugin is a separate graph node from the
        // local Domain Interface that describes the integration contract. A
        // peer that consumes a locally provided Interface also gets an exact
        // boundary Port, rather than routing to the peer's bare Environment box.
        id: item.direction === "PROVIDED"
          ? graphPeerInterfaceNodeId(peer.id, item.interfaceId)
          : externalProviderId
            ? graphExternalProviderInterfaceNodeId(externalProviderId, item.interfaceId)
            : graphInterfaceNodeId(item.interfaceId),
        width: card.width,
        height: card.height,
        superworkInterfaceId: item.interfaceId,
        superworkTitle: item.title,
        superworkSubtitle: item.subtitle,
        superworkBoundary: true,
        superworkBoundaryDirection: item.direction,
        superworkAccent: peer.external ? "#a95ab8" : graph.domains.find(domain => domain.id === item.providerDomainId)?.accent,
      } as GraphLayoutNode;
    });
    const contentHeight = interfaceNodes.reduce((total, item) => total + (item.height || 0), 0)
      + Math.max(0, interfaceNodes.length - 1) * ENVIRONMENT_INTERFACE_CARD_GAP;
    const contentWidth = Math.max(...interfaceNodes.map(item => item.width || 0), 0);
    const peerWidth = Math.max(estimateLabelWidth(peer.name, 126, 230, 12, 24), contentWidth + 28);
    const peerHeight = interfaceNodes.length
      ? 34 + contentHeight + 14
      : 52;
    return {
      id: peer.id,
      width: peerWidth,
      height: peerHeight,
      superworkTitle: peer.name,
      superworkExternal: peer.external,
      layoutOptions: {
        "elk.algorithm": "layered",
        "elk.direction": "DOWN",
        "elk.padding": "[top=34,left=14,bottom=14,right=14]",
        "elk.spacing.nodeNode": String(ENVIRONMENT_INTERFACE_CARD_GAP),
      },
      children: interfaceNodes,
    } as GraphLayoutNode;
  });
  const boundaryEdges: ElkExtendedEdge[] = boundary.flatMap(item => item.direction === "PROVIDED"
    ? item.peerNodeIds.map(peerId => ({
      id: `boundary-link:${item.interfaceId}:provided:${peerId}`,
      sources: [graphInterfaceNodeId(item.interfaceId)],
      targets: [graphPeerInterfaceNodeId(peerId, item.interfaceId)],
    }))
    : item.domainIds.flatMap(domainId => {
      return item.peerNodeIds.map(peerId => ({
        id: `boundary-link:${item.interfaceId}:consumed:${domainId}:${peerId}`,
        sources: [peerId.startsWith("peer-external-environment:")
          ? graphExternalProviderInterfaceNodeId(peerId.slice("peer-external-environment:".length), item.interfaceId)
          : graphInterfaceNodeId(item.interfaceId)],
        targets: [graphDomainNodeId(domainId)],
      }));
    }));
  const frame: ElkNode = {
    id: "environment-frame",
    labels: [{ text: environment.name, width: estimateLabelWidth(environment.name, 120, 220, 12, 0), height: 18 }],
    layoutOptions: {
      "elk.algorithm": "layered",
      "elk.direction": "RIGHT",
      "elk.edgeRouting": "ORTHOGONAL",
      "elk.padding": "[top=42,left=14,bottom=14,right=14]",
      "elk.spacing.nodeNode": "20",
      "elk.spacing.edgeEdge": "12",
      "elk.spacing.edgeNode": "12",
      "elk.layered.spacing.nodeNodeBetweenLayers": "24",
      "elk.layered.spacing.edgeNodeBetweenLayers": "12",
      "elk.layered.crossingMinimization.strategy": "LAYER_SWEEP",
      "elk.layered.thoroughness": "8",
      "elk.layered.nodePlacement.strategy": "BRANDES_KOEPF",
      "elk.layered.cycleBreaking.strategy": "GREEDY",
    },
    children: domainChildren,
    edges: [...internalEdges, ...callbackEdges],
  };
  const layout: ElkNode = {
    id: "environment-graph",
    layoutOptions: {
      "elk.algorithm": "layered",
      "elk.direction": graphDirection(aspectRatio),
      "elk.aspectRatio": String(aspectRatio),
      "elk.hierarchyHandling": "INCLUDE_CHILDREN",
      "elk.edgeRouting": "ORTHOGONAL",
      "elk.padding": "[top=12,left=12,bottom=12,right=12]",
      "elk.spacing.nodeNode": "18",
      "elk.spacing.edgeEdge": "10",
      "elk.spacing.edgeNode": "10",
      "elk.layered.spacing.nodeNodeBetweenLayers": "24",
      "elk.layered.spacing.edgeNodeBetweenLayers": "12",
      "elk.layered.crossingMinimization.strategy": "LAYER_SWEEP",
      "elk.layered.thoroughness": "8",
      "elk.layered.nodePlacement.strategy": "BRANDES_KOEPF",
    },
    children: [...peerNodes, frame],
    edges: boundaryEdges,
  };
  return layout;
}

export { EnvironmentDiagram } from "./ProjectGraphDiagrams";

export function ProjectGraphView({ projectKey, graph, projectPurpose, previousProjectPurpose, comparisonActive = false, environmentId, environmentIntroduction, environmentDependencies = [], previousEnvironmentIntroduction, onSelectEnvironment, onSelectDomain, onSelectInterface }: ProjectGraphViewProps) {
  const hasProjectPurpose = !environmentId && Boolean(projectPurpose?.trim() || (comparisonActive && previousProjectPurpose?.trim()));
  const purposeChange = comparisonActive ? (projectPurpose !== previousProjectPurpose ? compareEntity(projectPurpose?.trim() ? { id: "purpose", value: projectPurpose } : undefined, previousProjectPurpose?.trim() ? { id: "purpose", value: previousProjectPurpose } : undefined) : undefined) : undefined;
  const environmentIntroductionChange = comparisonActive && documentValueChanged(environmentIntroduction ?? "", previousEnvironmentIntroduction ?? "")
    ? compareEntity(environmentIntroduction?.trim() ? { id: "introduction", value: environmentIntroduction } : undefined, previousEnvironmentIntroduction?.trim() ? { id: "introduction", value: previousEnvironmentIntroduction } : undefined)
    : undefined;
  return <div className={`project-graph__viewport${environmentId ? " project-graph__viewport--environment" : " project-graph__viewport--project"}`}>
    {hasProjectPurpose || environmentId ? <div className="project-graph__context-row">
      {hasProjectPurpose ? <section className="project-graph__purpose-card" aria-label="项目定位">
        <h3><DocumentChangeMarker change={purposeChange}/>项目定位</h3>
        {purposeChange === "removed" ? <p className="project-plan-tab-empty">当前版本已移除项目定位。</p> : <MarkdownView markdown={projectPurpose!} className="project-graph__purpose-content"/>}
        {(purposeChange === "modified" || purposeChange === "removed") && previousProjectPurpose ? <details className="document-previous-content"><summary>上一版本定位</summary><MarkdownView markdown={previousProjectPurpose} /></details> : null}
      </section> : null}
      {environmentId ? <section className="project-graph__purpose-card project-graph__environment-context" aria-label="Environment 简介与依赖">
        <h3><DocumentChangeMarker change={environmentIntroductionChange}/>{graph.environments.find(item => item.id === environmentId)?.name}</h3>
        {environmentIntroduction?.trim() ? <MarkdownView markdown={environmentIntroduction} className="project-graph__purpose-content"/> : null}
        <p className="project-graph__environment-dependency-list"><strong>依赖：</strong>{environmentDependencies.length ? environmentDependencies.join("、") : "无"}</p>
        {(environmentIntroductionChange === "modified" || environmentIntroductionChange === "removed") && previousEnvironmentIntroduction ? <details className="document-previous-content"><summary>上一版本简介</summary><MarkdownView markdown={previousEnvironmentIntroduction}/></details> : null}
      </section> : null}
    </div> : null}
    {environmentId ? <div className="project-graph__canvas project-graph__canvas--environment-engine">
      <Suspense fallback={null}><EnvironmentGraphSpaceCanvas
          projectKey={projectKey}
          graph={graph}
          environmentId={environmentId}
          onSelectEnvironment={onSelectEnvironment}
          onSelectDomain={onSelectDomain}
          onSelectInterface={onSelectInterface}
      /></Suspense>
    </div> : <div className="project-graph__canvas project-graph__canvas--project-engine">
      <Suspense fallback={null}><ProjectGraphSpaceCanvas projectKey={projectKey} graph={graph} onSelectEnvironment={onSelectEnvironment}/></Suspense>
    </div>}
  </div>;
}
