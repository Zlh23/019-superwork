"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { ElkExtendedEdge, ElkNode } from "elkjs";
import type { ProjectGraph } from "../../../../Backend/src/ProjectData/localWorkspaceContract";
import { sortByName } from "../nameOrder";
import { MarkdownView } from "./MarkdownView";
import { DocumentChangeMarker } from "./DesignDescription";
import { compareEntity, documentValueChanged } from "../documentComparison";
import { fallbackElkLayout, runElkLayout } from "./elkGraphLayout";
import { ENVIRONMENT_INTERFACE_CARD_GAP, orderEnvironmentInterfaces, refineEnvironmentGraphLayout, runOptimizedEnvironmentGraphLayout } from "./refineEnvironmentGraphLayout";
import { EnvironmentDiagram, ProjectDiagram } from "./ProjectGraphDiagrams";
import { GRAPH_LABEL_FONT_SIZE, graphDomainNodeId, graphExternalProviderInterfaceNodeId, graphInterfaceNodeId, measureTextWidth, projectEnvironmentRelations, safeGraphId, wrapGraphLabel } from "./projectGraphUtils";

type GraphBounds = { width: number; height: number; aspectRatio: number };
type ReadyLayout = { graph: ElkNode; errors: string[] };
type ReadyGraphLayout = { graphData: ProjectGraph; environmentId?: string; layout: ReadyLayout };
type LayoutCacheEntry = { layout: ReadyLayout; bytes: number };
type GraphLayoutNode = ElkNode & { superworkTitle?: string; superworkSubtitle?: string; superworkInterfaceId?: string; superworkBoundary?: boolean; superworkExternal?: boolean; superworkAccent?: string; superworkDomainId?: string };
type GraphViewTransform = { zoom: number; panX: number; panY: number };
type GraphPointerDrag = { pointerId: number; startX: number; startY: number; panX: number; panY: number; moved: boolean; minPanX: number; maxPanX: number; minPanY: number; maxPanY: number };
const MIN_GRAPH_ZOOM = 0.35;
const MAX_GRAPH_ZOOM = 4;
const GRAPH_EDGE_VISIBILITY = 48;
// Invalidate layouts produced by previous routing logic. Layout keys include
// the version because geometry can change even when graph data and viewport do not.
const GRAPH_LAYOUT_CACHE_VERSION = "graph-layout-v6";
const GRAPH_LAYOUT_CACHE_MAX_ENTRIES = 8;
const GRAPH_LAYOUT_CACHE_MAX_BYTES = 5 * 1024 * 1024;
const graphLayoutCache = new Map<string, LayoutCacheEntry>();
const pendingGraphLayouts = new Map<string, Promise<ReadyLayout>>();

function graphLayoutCacheKey(input: ElkNode, availableWidth: number): string {
  return `${GRAPH_LAYOUT_CACHE_VERSION}:${JSON.stringify({ availableWidth, input })}`;
}

function getCachedGraphLayout(key: string): ReadyLayout | undefined {
  const entry = graphLayoutCache.get(key);
  if (!entry) return undefined;
  graphLayoutCache.delete(key);
  graphLayoutCache.set(key, entry);
  return entry.layout;
}

function cacheGraphLayout(key: string, layout: ReadyLayout): void {
  const layoutSize = JSON.stringify(layout).length * 2;
  const bytes = key.length * 2 + layoutSize;
  if (bytes > GRAPH_LAYOUT_CACHE_MAX_BYTES) return;
  graphLayoutCache.delete(key);
  graphLayoutCache.set(key, { layout, bytes });
  let totalBytes = [...graphLayoutCache.values()].reduce((total, entry) => total + entry.bytes, 0);
  while (graphLayoutCache.size > GRAPH_LAYOUT_CACHE_MAX_ENTRIES || totalBytes > GRAPH_LAYOUT_CACHE_MAX_BYTES) {
    const oldestKey = graphLayoutCache.keys().next().value;
    if (oldestKey === undefined) break;
    const oldest = graphLayoutCache.get(oldestKey);
    graphLayoutCache.delete(oldestKey);
    totalBytes -= oldest?.bytes || 0;
  }
}

function clampPan(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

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

function useContainerSize(environmentId?: string) {
  const ref = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const [liveBounds, setLiveBounds] = useState<GraphBounds | null>(null);
  const [layoutBounds, setLayoutBounds] = useState<GraphBounds | null>(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let settleTimer: ReturnType<typeof setTimeout> | undefined;
    const update = () => {
      const width = Math.max(1, Math.round(canvas.clientWidth));
      const height = Math.max(1, Math.round(canvas.clientHeight));
      const aspectRatio = Number((width / height).toFixed(3));
      const next = { width, height, aspectRatio };
      setLiveBounds(current => current?.width === width && current.height === height ? current : next);
      if (settleTimer) clearTimeout(settleTimer);
      settleTimer = setTimeout(() => {
        setLayoutBounds(current => current?.width === width && current.height === height ? current : next);
      }, 220);
    };
    const observer = new ResizeObserver(update);
    observer.observe(canvas);
    update();
    return () => {
      observer.disconnect();
      if (settleTimer) clearTimeout(settleTimer);
    };
  }, [environmentId]);
  return { ref, canvasRef, liveBounds, layoutBounds };
}

function estimateLabelWidth(text: string, minimum: number, maximum: number, fontSize = GRAPH_LABEL_FONT_SIZE, padding = 18) {
  return Math.min(maximum, Math.max(minimum, Math.ceil(measureTextWidth(text, fontSize) + padding)));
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
  const edges: ElkExtendedEdge[] = projectEnvironmentRelations(graph).map(relation => ({
    id: relation.id,
    sources: [relation.sourceNodeId],
    targets: [relation.targetNodeId],
  }));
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
      "elk.layered.crossingMinimization.strategy": "LAYER_SWEEP",
      "elk.layered.thoroughness": "8",
      "elk.layered.nodePlacement.strategy": "BRANDES_KOEPF",
      // The project graph is a compact overview, so balance the four BK
      // alignments instead of choosing the one with the smallest height.
      // This keeps fan-in/fan-out layers visually centered across graph shapes.
      "elk.layered.nodePlacement.bk.fixedAlignment": "BALANCED",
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

function addInterfaceFanoutJunctions(layout: ElkNode, frame: ElkNode, rootEdges: ElkExtendedEdge[]) {
  const frameEdges = [...(frame.edges || [])];
  const originalRootEdges = [...rootEdges];
  const groups = new Map<string, ElkExtendedEdge[]>();
  for (const edge of [...frameEdges, ...originalRootEdges]) {
    const sourceId = edge.sources?.[0];
    if (!sourceId?.startsWith("interface:")) continue;
    const group = groups.get(sourceId) || [];
    group.push(edge);
    groups.set(sourceId, group);
  }

  const groupedEdges = new Set<ElkExtendedEdge>();
  const generatedEdges: ElkExtendedEdge[] = [];
  for (const [sourceId, group] of groups) {
    if (group.length < 2) continue;
    group.forEach(edge => groupedEdges.add(edge));
    const junctionId = `interface-junction:${sourceId.slice("interface:".length)}`;
    layout.children = [...(layout.children || []), {
      id: junctionId,
      width: 6,
      height: 6,
      layoutOptions: { "elk.layered.layering.layerConstraint": "INTERMEDIATE" },
    }];

    generatedEdges.push({
      id: `interface-fanout-trunk:${sourceId.slice("interface:".length)}`,
      sources: [sourceId],
      targets: [junctionId],
    });

    for (const edge of group) {
      edge.sources = [junctionId];
      generatedEdges.push(edge);
    }
  }

  frame.edges = frameEdges.filter(edge => !groupedEdges.has(edge));
  rootEdges.splice(0, rootEdges.length,
    ...originalRootEdges.filter(edge => !groupedEdges.has(edge)),
    ...generatedEdges,
  );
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
    const consumed = orderEnvironmentInterfaces(boundary.filter(item => item.direction === "CONSUMED" && item.peerNodeIds.includes(peer.id)));
    const interfaceNodes: ElkNode[] = consumed.map(item => {
      const card = interfaceCardLayout(item.title, maxCardWidth);
      const externalProviderId = peer.external ? item.peerNodeIds.find(id => id === peer.id)?.slice("peer-external-environment:".length) : undefined;
      return {
        // The external provider's plugin is a separate graph node from the
        // local Domain Interface that describes the integration contract.
        id: externalProviderId
          ? graphExternalProviderInterfaceNodeId(externalProviderId, item.interfaceId)
          : graphInterfaceNodeId(item.interfaceId),
        width: card.width,
        height: card.height,
        superworkInterfaceId: item.interfaceId,
        superworkTitle: item.title,
        superworkSubtitle: item.subtitle,
        superworkBoundary: true,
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
      targets: [peerId],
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
  addInterfaceFanoutJunctions(layout, frame, boundaryEdges);
  return layout;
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
    const key = graphLayoutCacheKey(input, availableWidth);
    const cached = getCachedGraphLayout(key);
    if (cached) {
      publish(cached);
      return () => { active = false; };
    }

    let layoutPromise = pendingGraphLayouts.get(key);
    if (!layoutPromise) {
      const errors: string[] = [];
      layoutPromise = environmentId ? runOptimizedEnvironmentGraphLayout(structuredClone(input), errors)
        .then(graph => ({ graph, errors }))
        : runElkLayout(structuredClone(input)).then(graph => ({ graph, errors }));
      pendingGraphLayouts.set(key, layoutPromise);
      const startedPromise = layoutPromise;
      void startedPromise.then(
        () => { if (pendingGraphLayouts.get(key) === startedPromise) pendingGraphLayouts.delete(key); },
        () => { if (pendingGraphLayouts.get(key) === startedPromise) pendingGraphLayouts.delete(key); },
      );
    }

    void layoutPromise.then(laidOutGraph => {
      cacheGraphLayout(key, laidOutGraph);
      if (active) publish(laidOutGraph);
    }).catch(error => {
      if (!active) return;
      const layoutErrors = [`ELK 布局失败，已显示尽可能完整的降级布局：${error instanceof Error ? error.message : String(error)}`];
      const previous = readyRef.current;
      if (previous?.graphData === graphData && previous.environmentId === environmentId) {
        publish({ graph: previous.layout.graph, errors: layoutErrors });
        return;
      }
      let graph = fallbackElkLayout(input, availableWidth);
      if (environmentId) {
        try { graph = refineEnvironmentGraphLayout(graph, layoutErrors); }
        catch (refineError) { layoutErrors.push(`避障修正失败：${refineError instanceof Error ? refineError.message : String(refineError)}`); }
      }
      const fallbackLayout = { graph, errors: layoutErrors };
      cacheGraphLayout(key, fallbackLayout);
      publish(fallbackLayout);
    });
    return () => { active = false; };
  }, [input, graphData, environmentId, availableWidth]);
  // While only the measured viewport size is changing, keep showing the last
  // completed layout for this graph. The new ELK result replaces it on settle.
  return ready?.graphData === graphData && ready.environmentId === environmentId ? ready.layout : null;
}

export { ProjectDiagram, EnvironmentDiagram } from "./ProjectGraphDiagrams";

export function ProjectGraphView({ graph, projectPurpose, previousProjectPurpose, comparisonActive = false, environmentId, environmentIntroduction, environmentDependencies = [], previousEnvironmentIntroduction, onSelectEnvironment, onSelectDomain, onSelectInterface }: ProjectGraphViewProps) {
  const markerId = `graph-arrow-${safeGraphId(useId())}`;
  const dragRef = useRef<GraphPointerDrag | null>(null);
  const suppressClickRef = useRef(false);
  const previousFitScaleRef = useRef<number | null>(null);
  const controlsRef = useRef<HTMLDivElement>(null);
  const [viewTransform, setViewTransform] = useState<GraphViewTransform>({ zoom: 1, panX: 0, panY: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const [openLayoutHint, setOpenLayoutHint] = useState<ReadyLayout | null>(null);
  const hasProjectPurpose = !environmentId && Boolean(projectPurpose?.trim() || (comparisonActive && previousProjectPurpose?.trim()));
  const purposeChange = comparisonActive ? (projectPurpose !== previousProjectPurpose ? compareEntity(projectPurpose?.trim() ? { id: "purpose", value: projectPurpose } : undefined, previousProjectPurpose?.trim() ? { id: "purpose", value: previousProjectPurpose } : undefined) : undefined) : undefined;
  const environmentIntroductionChange = comparisonActive && documentValueChanged(environmentIntroduction ?? "", previousEnvironmentIntroduction ?? "")
    ? compareEntity(environmentIntroduction?.trim() ? { id: "introduction", value: environmentIntroduction } : undefined, previousEnvironmentIntroduction?.trim() ? { id: "introduction", value: previousEnvironmentIntroduction } : undefined)
    : undefined;
  const { ref, canvasRef, liveBounds, layoutBounds } = useContainerSize(environmentId);
  const boundsWidth = layoutBounds?.width ?? null;
  const boundsAspectRatio = layoutBounds?.aspectRatio ?? null;
  const input = useMemo(() => boundsWidth !== null && boundsAspectRatio !== null
    ? environmentId ? environmentLayoutInput(graph, environmentId, boundsWidth, boundsAspectRatio) : projectLayoutInput(graph, boundsWidth, boundsAspectRatio)
    : null, [graph, environmentId, boundsWidth, boundsAspectRatio]);
  const layoutState = useElkLayout(input, graph, environmentId, boundsWidth || 900);
  const layout = layoutState?.graph || null;
  const layoutErrors = layoutState?.errors ?? [];
  const layoutHintOpen = Boolean(layoutState && openLayoutHint === layoutState);
  useEffect(() => {
    if (!layoutHintOpen) return;
    const closeOnOutsidePointer = (event: PointerEvent) => {
      if (!controlsRef.current?.contains(event.target as Node)) setOpenLayoutHint(null);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpenLayoutHint(null);
    };
    document.addEventListener("pointerdown", closeOnOutsidePointer);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsidePointer);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [layoutHintOpen]);
  const baseHeight = environmentId ? 280 : 120;
  const layoutWidth = Math.max(1, layout?.width || 1);
  const layoutHeight = Math.max(1, layout?.height || baseHeight);
  const availableWidth = liveBounds?.width || layoutWidth;
  const availableHeight = liveBounds?.height || layoutHeight;
  // Keep one absolute zoom value for auto-fit and user zoom. Auto-fit provides
  // the current baseline; when either the viewport or ELK layout changes, move
  // the absolute zoom by the same ratio so the user's relative magnification
  // remains stable.
  const fitScale = layout
    ? Math.min(1, availableWidth / layoutWidth, availableHeight / layoutHeight)
    : null;
  // This ref tracks completion of the first measured fit; the effect below owns its updates.
  // eslint-disable-next-line react-hooks/refs
  const zoom = fitScale !== null && previousFitScaleRef.current === null ? fitScale : viewTransform.zoom;
  const renderedWidth = layoutWidth * zoom;
  const renderedHeight = layoutHeight * zoom;
  const minimumZoom = (fitScale ?? 1) * MIN_GRAPH_ZOOM;
  const maximumZoom = (fitScale ?? 1) * MAX_GRAPH_ZOOM;
  useEffect(() => {
    previousFitScaleRef.current = null;
    // Reset the interactive transform when the selected graph changes.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setViewTransform({ zoom: 1, panX: 0, panY: 0 });
    setIsPanning(false);
    dragRef.current = null;
  }, [graph, environmentId]);
  useEffect(() => {
    if (fitScale === null) return;
    const previousFitScale = previousFitScaleRef.current;
    previousFitScaleRef.current = fitScale;
    if (previousFitScale === null) {
      // Apply the initial fit after ResizeObserver has supplied real canvas bounds.
      setViewTransform({ zoom: fitScale, panX: 0, panY: 0 });
      return;
    }
    const ratio = fitScale / previousFitScale;
    if (Math.abs(ratio - 1) < 0.001) return;
    const canvas = canvasRef.current;
    setViewTransform(current => {
      const nextZoom = clampPan(current.zoom * ratio, fitScale * MIN_GRAPH_ZOOM, fitScale * MAX_GRAPH_ZOOM);
      if (!canvas) return { ...current, zoom: nextZoom, panX: current.panX * ratio, panY: current.panY * ratio };
      const width = layoutWidth * nextZoom, height = layoutHeight * nextZoom;
      const frameX = (canvas.clientWidth - width) / 2, frameY = (canvas.clientHeight - height) / 2;
      return {
        zoom: nextZoom,
        panX: clampPan(current.panX * ratio, GRAPH_EDGE_VISIBILITY - frameX - width, canvas.clientWidth - GRAPH_EDGE_VISIBILITY - frameX),
        panY: clampPan(current.panY * ratio, GRAPH_EDGE_VISIBILITY - frameY - height, canvas.clientHeight - GRAPH_EDGE_VISIBILITY - frameY),
      };
    });
  }, [fitScale, canvasRef, layoutWidth, layoutHeight, minimumZoom, maximumZoom]);
  useEffect(() => {
    const onPointerMove = (event: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag || event.pointerId !== drag.pointerId) return;
      const deltaX = event.clientX - drag.startX;
      const deltaY = event.clientY - drag.startY;
      if (!drag.moved && Math.hypot(deltaX, deltaY) < 4) return;
      drag.moved = true;
      setIsPanning(true);
      setViewTransform(current => ({
        ...current,
        panX: clampPan(drag.panX + deltaX, drag.minPanX, drag.maxPanX),
        panY: clampPan(drag.panY + deltaY, drag.minPanY, drag.maxPanY),
      }));
    };
    const onPointerEnd = (event: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag || event.pointerId !== drag.pointerId) return;
      if (drag.moved) suppressClickRef.current = true;
      dragRef.current = null;
      setIsPanning(false);
    };
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerEnd);
    window.addEventListener("pointercancel", onPointerEnd);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerEnd);
      window.removeEventListener("pointercancel", onPointerEnd);
    };
  }, []);
  const onCanvasPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || !layout) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    suppressClickRef.current = false;
    const frameX = (canvas.clientWidth - renderedWidth) / 2;
    const frameY = (canvas.clientHeight - renderedHeight) / 2;
    const contentWidth = renderedWidth;
    const contentHeight = renderedHeight;
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      panX: viewTransform.panX,
      panY: viewTransform.panY,
      moved: false,
      minPanX: GRAPH_EDGE_VISIBILITY - frameX - contentWidth,
      maxPanX: canvas.clientWidth - GRAPH_EDGE_VISIBILITY - frameX,
      minPanY: GRAPH_EDGE_VISIBILITY - frameY - contentHeight,
      maxPanY: canvas.clientHeight - GRAPH_EDGE_VISIBILITY - frameY,
    };
  };
  const changeZoomAt = (nextZoom: number, pointerX: number, pointerY: number) => {
    const canvas = canvasRef.current;
    if (!canvas || nextZoom === zoom) return;
    const frameX = (canvas.clientWidth - renderedWidth) / 2;
    const frameY = (canvas.clientHeight - renderedHeight) / 2;
    const ratio = nextZoom / zoom;
    const contentWidth = layoutWidth * nextZoom;
    const contentHeight = layoutHeight * nextZoom;
    setViewTransform(current => ({
      zoom: nextZoom,
      panX: clampPan(
        (pointerX - frameX) - (pointerX - frameX - current.panX) * ratio,
        GRAPH_EDGE_VISIBILITY - frameX - contentWidth,
        canvas.clientWidth - GRAPH_EDGE_VISIBILITY - frameX,
      ),
      panY: clampPan(
        (pointerY - frameY) - (pointerY - frameY - current.panY) * ratio,
        GRAPH_EDGE_VISIBILITY - frameY - contentHeight,
        canvas.clientHeight - GRAPH_EDGE_VISIBILITY - frameY,
      ),
    }));
  };
  const setZoomFromControl = (nextZoom: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    changeZoomAt(Math.max(minimumZoom, Math.min(maximumZoom, nextZoom)), canvas.clientWidth / 2, canvas.clientHeight / 2);
  };
  const onCanvasWheel = (event: React.WheelEvent<HTMLDivElement>) => {
    if (!layout) return;
    event.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const pointerX = event.clientX - rect.left;
    const pointerY = event.clientY - rect.top;
    const nextZoom = Math.max(minimumZoom, Math.min(maximumZoom, zoom * Math.exp(-event.deltaY * 0.001)));
    changeZoomAt(nextZoom, pointerX, pointerY);
  };
  const diagram = useMemo(() => {
    if (!layout) return null;
    return environmentId
      ? <EnvironmentDiagram graph={graph} environmentId={environmentId} markerId={markerId} layout={layout} onSelectEnvironment={onSelectEnvironment} onSelectDomain={onSelectDomain} onSelectInterface={onSelectInterface}/>
      : <ProjectDiagram graph={graph} markerId={markerId} layout={layout} onSelectEnvironment={onSelectEnvironment}/>;
  }, [graph, environmentId, layout, markerId, onSelectEnvironment, onSelectDomain, onSelectInterface]);
  return <div ref={ref} className={`project-graph__viewport${environmentId ? " project-graph__viewport--environment" : " project-graph__viewport--project"}`}>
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
    <div
      ref={canvasRef}
      className={`project-graph__canvas${isPanning ? " is-panning" : ""}`}
      aria-label="关系图画布；滚轮缩放，按住鼠标拖动平移"
      onPointerDown={onCanvasPointerDown}
      onWheel={onCanvasWheel}
      onClickCapture={event => {
        if (!suppressClickRef.current) return;
        event.preventDefault();
        event.stopPropagation();
        suppressClickRef.current = false;
      }}
    >
      {layout ? <div className="project-graph__scaled-frame" style={{ width: renderedWidth, height: renderedHeight }}>
        <div className="project-graph__scaled-content" style={{ width: layoutWidth, height: layoutHeight, transform: `translate3d(${viewTransform.panX}px, ${viewTransform.panY}px, 0) scale(${zoom})` }}>
          {diagram}
        </div>
      </div> : null}
    </div>
    <div ref={controlsRef} className="project-graph__controls" role="group" aria-label="图表控制">
      <button type="button" aria-label="回到中心" title="回到中心" onClick={() => setViewTransform({ zoom: fitScale ?? 1, panX: 0, panY: 0 })}>
        <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
          <path d="M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4" />
        </svg>
      </button>
      <button type="button" aria-label="缩小图表" title="缩小" disabled={!layout || zoom <= minimumZoom} onClick={() => setZoomFromControl(zoom / 1.2)}>−</button>
      <output aria-label="缩放百分比">{Math.round(zoom * 100)}%</output>
      <button type="button" aria-label="放大图表" title="放大" disabled={!layout || zoom >= maximumZoom} onClick={() => setZoomFromControl(zoom * 1.2)}>+</button>
      {layoutErrors.length ? <>
        <button
          type="button"
          className="project-graph__hint-toggle"
          aria-label="布局提示"
          aria-expanded={layoutHintOpen}
          aria-controls={`graph-layout-hint-${markerId}`}
          onClick={() => setOpenLayoutHint(current => current === layoutState ? null : layoutState)}
        >
          <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
            <path className="project-graph__hint-diamond" d="M8 1.5 14.5 8 8 14.5 1.5 8 8 1.5Z" />
            <path className="project-graph__hint-mark" d="M8 4.5v4.1M8 11.35v.15" />
          </svg>
        </button>
        <section id={`graph-layout-hint-${markerId}`} className="project-graph__error" role="note" aria-label="布局提示" hidden={!layoutHintOpen}>
          <strong>布局提示</strong>
          <ul>{layoutErrors.map((error, index) => <li key={`${index}:${error}`}>{error}</li>)}</ul>
        </section>
      </> : null}
    </div>
  </div>;
}
