"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { ElkExtendedEdge, ElkNode } from "elkjs";
import type { ProjectGraph } from "@/ProjectData/localWorkspaceContract";
import { sortByName } from "@/ProjectExplorer/nameOrder";
import { MarkdownView } from "@/ProjectExplorer/components/MarkdownView";
import { fallbackElkLayout, runElkLayout } from "./elkGraphLayout";
import { refineEnvironmentGraphLayout, runOptimizedEnvironmentGraphLayout } from "./refineEnvironmentGraphLayout";
import { EnvironmentDiagram, ProjectDiagram } from "./ProjectGraphDiagrams";
import { GRAPH_LABEL_FONT_SIZE, GRAPH_LABEL_MAX_WIDTH, GRAPH_LABEL_LINE_HEIGHT, graphDomainNodeId, graphInterfaceNodeId, measureTextWidth, safeGraphId, wrapGraphLabel } from "./projectGraphUtils";

type GraphBounds = { width: number; aspectRatio: number };
type ReadyLayout = { graph: ElkNode; errors: string[] };
type ReadyGraphLayout = { graphData: ProjectGraph; environmentId?: string; layout: ReadyLayout };
type GraphLayoutNode = ElkNode & { superworkTitle?: string; superworkInterfaceId?: string; superworkBoundary?: boolean; superworkExternal?: boolean; superworkAccent?: string };

type BoundaryInterface = {
  interfaceId: string;
  title: string;
  direction: "PROVIDED" | "CONSUMED";
  providerDomainId: string;
  domainIds: string[];
  peerNodeIds: string[];
};

type BoundaryPeer = { id: string; name: string; external: boolean };

type ProjectGraphViewProps = {
  graph: ProjectGraph;
  projectPurpose?: string;
  environmentId?: string;
  environmentIntroduction?: string;
  onSelectEnvironment?: (environmentName: string) => void;
  onSelectDomain?: (domainId: string) => void;
  onSelectInterface?: (interfaceId: string) => void;
};

/** Boundary Interfaces stay in their defining Domain; peer Environments show only the relevant Domain previews. */
export function environmentBoundaryInterfaces(graph: ProjectGraph, environmentId: string): BoundaryInterface[] {
  const byInterface = new Map<string, BoundaryInterface>();
  for (const call of graph.communications) {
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

function useContainerSize(environmentId?: string, hasPurposeCard = false) {
  const ref = useRef<HTMLDivElement>(null);
  const purposeCardRef = useRef<HTMLElement>(null);
  const [liveBounds, setLiveBounds] = useState<GraphBounds | null>(null);
  const [layoutBounds, setLayoutBounds] = useState<GraphBounds | null>(null);
  useEffect(() => {
    const viewport = ref.current;
    if (!viewport) return;
    const stableArea = viewport.closest<HTMLElement>(environmentId ? ".env-overview-scroll" : ".workbench-project-summary--main");
    let settleTimer: ReturnType<typeof setTimeout> | undefined;
    const update = () => {
      const width = Math.max(1, Math.round(viewport.clientWidth));
      // The graph's own height comes from ELK, so use its stable content panel
      // for the target ratio instead of feeding the previous layout back in.
      // A project-purpose card occupies part of that panel, so subtract its
      // measured height before choosing the graph's direction and aspect ratio.
      const panelHeight = stableArea?.clientHeight || viewport.clientHeight;
      const purposeHeight = hasPurposeCard && purposeCardRef.current
        ? purposeCardRef.current.getBoundingClientRect().height + 16
        : 0;
      const height = Math.max(1, Math.round(panelHeight - purposeHeight));
      const aspectRatio = Number((width / height).toFixed(3));
      const next = { width, aspectRatio };
      setLiveBounds(current => current?.width === width && current.aspectRatio === aspectRatio ? current : next);
      if (settleTimer) clearTimeout(settleTimer);
      settleTimer = setTimeout(() => {
        setLayoutBounds(current => current?.width === width && current.aspectRatio === aspectRatio ? current : next);
      }, 220);
    };
    const observer = new ResizeObserver(update);
    observer.observe(viewport);
    if (stableArea && stableArea !== viewport) observer.observe(stableArea);
    if (hasPurposeCard && purposeCardRef.current) observer.observe(purposeCardRef.current);
    update();
    return () => {
      observer.disconnect();
      if (settleTimer) clearTimeout(settleTimer);
    };
  }, [environmentId, hasPurposeCard]);
  return { ref, purposeCardRef, liveBounds, layoutBounds };
}

function estimateLabelWidth(text: string, minimum: number, maximum: number, fontSize = 10, padding = 18) {
  return Math.min(maximum, Math.max(minimum, Math.ceil(measureTextWidth(text, fontSize) + padding)));
}

function communicationLabelLayout(label: string, viewportWidth: number) {
  const [protocol, detail] = label.split(/\s*:\s*/, 2);
  const maxWidth = Math.max(86, Math.min(GRAPH_LABEL_MAX_WIDTH, viewportWidth * .8));
  const width = Math.min(maxWidth, Math.max(86, Math.ceil(Math.max(measureTextWidth(protocol, GRAPH_LABEL_FONT_SIZE), detail ? measureTextWidth(detail, GRAPH_LABEL_FONT_SIZE) : 0) + 30)));
  const lineWidth = width - 24;
  const protocolLines = wrapGraphLabel(protocol, lineWidth);
  const detailLines = detail ? wrapGraphLabel(detail, lineWidth) : [];
  const lines = [...protocolLines, ...detailLines];
  return { width, height: Math.max(38, lines.length * GRAPH_LABEL_LINE_HEIGHT + 12), protocolLines, detailLines, lines };
}

function graphDirection(aspectRatio: number) {
  return aspectRatio >= 1 ? "RIGHT" : "DOWN";
}

function projectLayoutInput(graph: ProjectGraph, width: number, aspectRatio: number): ElkNode {
  const count = Math.max(1, graph.environments.length + graph.externalEnvironments.length);
  const nodeWidth = Math.min(230, Math.max(126, (width - 60 * (count - 1)) / count));
  const environmentNodes: ElkNode[] = sortByName([
    ...graph.environments.map(environment => ({
      name: environment.name,
      node: {
        id: `environment:${environment.id}`,
        width: Math.min(nodeWidth, estimateLabelWidth(environment.name, 126, 230, 13, 28)),
        height: 62,
      } as ElkNode,
    })),
    ...graph.externalEnvironments.map(environment => ({
      name: environment.name,
      node: {
        id: `external-environment:${environment.id}`,
        width: Math.min(nodeWidth, estimateLabelWidth(environment.name, 126, 230, 13, 28)),
        height: 62,
      } as ElkNode,
    })),
  ]).map(item => item.node);
  const environmentById = new Map(graph.environments.map(environment => [environment.id, environment]));
  const externalById = new Map(graph.externalEnvironments.map(environment => [environment.id, environment]));
  const edges: ElkExtendedEdge[] = graph.communications.flatMap(communication => {
    const definition = graph.domains.find(domain => domain.id === communication.definitionDomainId);
    const caller = communication.callerDomainId ? graph.domains.find(domain => domain.id === communication.callerDomainId) : undefined;
    const sourceId = definition && environmentById.has(definition.environmentId) ? `environment:${definition.environmentId}` : undefined;
    const targetId = communication.callerExternalEnvironmentId
      ? (externalById.has(communication.callerExternalEnvironmentId) ? `external-environment:${communication.callerExternalEnvironmentId}` : undefined)
      : caller ? `environment:${caller.environmentId}` : undefined;
    if (!definition || !sourceId || !targetId || (caller && caller.environmentId === definition.environmentId)) return [];
    const label = communicationLabelLayout(communication.title, width);
    return [{
      id: `communication:${communication.id}`,
      sources: [sourceId],
      targets: [targetId],
      labels: [{ text: communication.title, width: label.width, height: label.height }],
    }];
  });
  return {
    id: "project-graph",
    layoutOptions: {
      "elk.algorithm": "layered",
      "elk.direction": graphDirection(aspectRatio),
      "elk.aspectRatio": String(aspectRatio),
      "elk.edgeRouting": "ORTHOGONAL",
      "elk.spacing.nodeNode": "44",
      "elk.spacing.edgeEdge": "12",
      "elk.spacing.edgeNode": "16",
      "elk.layered.spacing.nodeNodeBetweenLayers": "72",
      "elk.layered.spacing.edgeNodeBetweenLayers": "26",
      "elk.layered.edgeLabels.placement": "CENTER",
      "elk.layered.crossingMinimization.strategy": "LAYER_SWEEP",
      "elk.layered.thoroughness": "8",
      "elk.layered.nodePlacement.strategy": "BRANDES_KOEPF",
    },
    children: environmentNodes,
    edges,
  };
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
  const maxCardWidth = Math.max(128, Math.min(216, width * .42));
  const domainChildren: ElkNode[] = domains.map(domain => ({
    id: graphDomainNodeId(domain.id),
    // ELK collapses compound nodes with no children to 0×0. A Domain still
    // needs a real surface when it has no declared Interfaces, and its title
    // must fit even when its Interface cards happen to be narrower.
    width: estimateLabelWidth(domain.name, 112, maxCardWidth, 12, 24),
    height: 42,
    layoutOptions: {
      "elk.algorithm": "layered",
      "elk.direction": "DOWN",
      "elk.padding": "[top=24,left=8,bottom=8,right=8]",
      "elk.spacing.nodeNode": "3",
    },
    children: [
      ...graph.interfaces.filter(item => item.definitionDomainId === domain.id).map(iface => {
      const card = interfaceCardLayout(iface.title, maxCardWidth);
      const boundaryInterface = providedBoundaryById.get(iface.interfaceId);
      return {
        id: graphInterfaceNodeId(iface.interfaceId),
        width: card.width,
        height: card.height,
        superworkInterfaceId: iface.interfaceId,
        superworkTitle: iface.title,
        ...(boundaryInterface ? { superworkBoundary: true } : {}),
      } as ElkNode;
      }),
    ],
  }));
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
    const consumed = boundary.filter(item => item.direction === "CONSUMED" && item.peerNodeIds.includes(peer.id));
    const providerIds = [...new Set(consumed.map(item => item.providerDomainId))];
    const providerDomains = sortByName(providerIds.flatMap(id => {
      const domain = graph.domains.find(candidate => candidate.id === id);
      return domain ? [domain] : [];
    }));
    const providerNodes: ElkNode[] = providerDomains.map(domain => {
      const interfaces = consumed.filter(item => item.providerDomainId === domain.id);
      const interfaceNodes = interfaces.map(item => {
        const card = interfaceCardLayout(item.title, maxCardWidth);
        return {
          id: graphInterfaceNodeId(item.interfaceId),
          width: card.width,
          height: card.height,
          superworkInterfaceId: item.interfaceId,
          superworkTitle: item.title,
          superworkBoundary: true,
        } as ElkNode;
      });
      const contentHeight = interfaceNodes.reduce((total, item) => total + (item.height || 0), 0) + Math.max(0, interfaceNodes.length - 1) * 3;
      const contentWidth = Math.max(...interfaceNodes.map(item => item.width || 0), estimateLabelWidth(domain.name, 112, maxCardWidth, 12, 24));
      return {
        id: graphDomainNodeId(domain.id),
        width: contentWidth + 16,
        height: 42 + 24 + 8 + contentHeight,
        superworkTitle: domain.name,
        superworkAccent: domain.accent,
        layoutOptions: {
          "elk.algorithm": "layered",
          "elk.direction": "DOWN",
          "elk.padding": "[top=24,left=8,bottom=8,right=8]",
          "elk.spacing.nodeNode": "3",
        },
        children: interfaceNodes,
      } as GraphLayoutNode;
    });
    const peerWidth = Math.max(estimateLabelWidth(peer.name, 126, 230, 12, 24), ...providerNodes.map(node => (node.width || 0) + 28));
    const peerHeight = providerNodes.length
      ? 34 + providerNodes.reduce((total, node) => total + (node.height || 0), 0) + Math.max(0, providerNodes.length - 1) * 12 + 14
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
        "elk.spacing.nodeNode": "12",
      },
      children: providerNodes,
    } as GraphLayoutNode;
  });
  const boundaryEdges: ElkExtendedEdge[] = boundary.flatMap(item => item.direction === "PROVIDED"
    ? item.peerNodeIds.map(peerId => ({
      id: `boundary-link:${item.interfaceId}:provided:${peerId}`,
      sources: [graphInterfaceNodeId(item.interfaceId)],
      targets: [peerId],
    }))
    : item.domainIds.flatMap(domainId => {
      return item.peerNodeIds.map(peerId => ({
        id: `boundary-link:${item.interfaceId}:consumed:${domainId}:${peerId}`,
        sources: [graphInterfaceNodeId(item.interfaceId)],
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
      "elk.padding": "[top=54,left=14,bottom=14,right=14]",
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
  return {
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
}

function useElkLayout(input: ElkNode | null, graphData: ProjectGraph, environmentId?: string, availableWidth = 900) {
  const [ready, setReady] = useState<ReadyGraphLayout | null>(null);
  const readyRef = useRef<ReadyGraphLayout | null>(null);
  useEffect(() => {
    if (!input) return;
    let active = true;
    const publish = (layout: ReadyLayout) => {
      const next = { graphData, environmentId, layout };
      readyRef.current = next;
      setReady(next);
    };
    const errors: string[] = [];
    const layoutPromise = environmentId ? runOptimizedEnvironmentGraphLayout(input, errors) : runElkLayout(input);
    void layoutPromise.then(laidOutGraph => {
      if (active) publish({ graph: laidOutGraph, errors });
    }).catch(error => {
      if (!active) return;
      const errors = [`ELK 布局失败，已显示尽可能完整的降级布局：${error instanceof Error ? error.message : String(error)}`];
      const previous = readyRef.current;
      if (previous?.graphData === graphData && previous.environmentId === environmentId) {
        publish({ graph: previous.layout.graph, errors });
        return;
      }
      let graph = fallbackElkLayout(input, availableWidth);
      if (environmentId) {
        try { graph = refineEnvironmentGraphLayout(graph, errors); }
        catch (refineError) { errors.push(`避障修正失败：${refineError instanceof Error ? refineError.message : String(refineError)}`); }
      }
      publish({ graph, errors });
    });
    return () => { active = false; };
  }, [input, graphData, environmentId, availableWidth]);
  // While only the measured viewport size is changing, keep showing the last
  // completed layout for this graph. The new ELK result replaces it on settle.
  return ready?.graphData === graphData && ready.environmentId === environmentId ? ready.layout : null;
}

export { ProjectDiagram, EnvironmentDiagram } from "./ProjectGraphDiagrams";

export function ProjectGraphView({ graph, projectPurpose, environmentId, environmentIntroduction, onSelectEnvironment, onSelectDomain, onSelectInterface }: ProjectGraphViewProps) {
  const markerId = `graph-arrow-${safeGraphId(useId())}`;
  const hasProjectPurpose = !environmentId && Boolean(projectPurpose?.trim());
  const { ref, purposeCardRef, liveBounds, layoutBounds } = useContainerSize(environmentId, hasProjectPurpose);
  const boundsWidth = layoutBounds?.width ?? null;
  const boundsAspectRatio = layoutBounds?.aspectRatio ?? null;
  const input = useMemo(() => boundsWidth !== null && boundsAspectRatio !== null
    ? environmentId ? environmentLayoutInput(graph, environmentId, boundsWidth, boundsAspectRatio) : projectLayoutInput(graph, boundsWidth, boundsAspectRatio)
    : null, [graph, environmentId, boundsWidth, boundsAspectRatio]);
  const layoutState = useElkLayout(input, graph, environmentId, boundsWidth || 900);
  const layout = layoutState?.graph || null;
  const baseHeight = environmentId ? 280 : 120;
  const layoutWidth = Math.max(1, layout?.width || 1);
  const layoutHeight = Math.max(1, layout?.height || baseHeight);
  const availableWidth = liveBounds?.width || layoutWidth;
  const availableHeight = liveBounds ? liveBounds.width / liveBounds.aspectRatio : layoutHeight;
  const renderedScale = layout
    ? Math.min(1, availableWidth / layoutWidth, availableHeight / layoutHeight)
    : 1;
  const renderedWidth = layoutWidth * renderedScale;
  const renderedHeight = layoutHeight * renderedScale;
  const graphHeight = layout ? Math.max(environmentId ? 280 : 96, renderedHeight) : baseHeight;
  const diagram = useMemo(() => {
    if (!layout) return null;
    return environmentId
      ? <EnvironmentDiagram graph={graph} environmentId={environmentId} environmentIntroduction={environmentIntroduction} markerId={markerId} layout={layout} onSelectEnvironment={onSelectEnvironment} onSelectDomain={onSelectDomain} onSelectInterface={onSelectInterface}/>
      : <ProjectDiagram graph={graph} markerId={markerId} layout={layout} onSelectEnvironment={onSelectEnvironment}/>;
  }, [graph, environmentId, environmentIntroduction, layout, markerId, onSelectEnvironment, onSelectDomain, onSelectInterface]);
  return <div ref={ref} className={`project-graph__viewport${environmentId ? " project-graph__viewport--environment" : " project-graph__viewport--project"}${hasProjectPurpose ? " project-graph__viewport--with-purpose" : ""}`} style={{ width: "100%", alignSelf: "stretch", minHeight: graphHeight + (hasProjectPurpose ? 72 : 0), height: hasProjectPurpose ? "auto" : graphHeight }}>
    {hasProjectPurpose ? <section ref={purposeCardRef} className="project-graph__purpose-card" aria-label="项目定位">
      <h3>项目定位</h3>
      <MarkdownView markdown={projectPurpose!} className="project-graph__purpose-content"/>
    </section> : null}
    <div className="project-graph__canvas" style={{ height: graphHeight }}>
      {layout ? <div className="project-graph__scaled-frame" style={{ width: renderedWidth, height: renderedHeight }}>
        <div className="project-graph__scaled-content" style={{ width: layoutWidth, height: layoutHeight, transform: `scale(${renderedScale})` }}>
          {diagram}
        </div>
      </div> : null}
    </div>
    {layoutState?.errors.length ? <div className="project-graph__error" role="alert" aria-live="polite">
      <strong>布局提示</strong>
      <ul>{layoutState.errors.map((error, index) => <li key={`${index}:${error}`}>{error}</li>)}</ul>
    </div> : null}
  </div>;
}
