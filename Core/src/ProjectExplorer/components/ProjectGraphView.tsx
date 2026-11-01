"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { ElkExtendedEdge, ElkNode } from "elkjs";
import type { ProjectGraph } from "@/ProjectData/localWorkspaceContract";
import { sortByName } from "@/ProjectExplorer/nameOrder";
import { DISTRIBUTION_PALETTE } from "@/ProjectExplorer/domainColors";
import { MarkdownView } from "@/ProjectExplorer/components/MarkdownView";
import { edgePath, fallbackElkLayout, findLayoutEdge, findLayoutNode, labelPosition, runElkLayout } from "./elkGraphLayout";
import { refineEnvironmentGraphLayout, runOptimizedEnvironmentGraphLayout } from "./refineEnvironmentGraphLayout";

type Point = { x: number; y: number };
type GraphBounds = { width: number; aspectRatio: number };
type ReadyLayout = { graph: ElkNode; errors: string[] };
type ReadyGraphLayout = { graphData: ProjectGraph; environmentId?: string; layout: ReadyLayout };
function safeId(id: string) { return id.replace(/[^a-zA-Z0-9_-]/g, "_"); }

function graphDomainNodeId(id: string) { return `domain:${id}`; }
function graphInterfaceNodeId(id: string) { return `interface:${id}`; }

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

function measureTextWidth(text: string, fontSize: number) {
  return [...text].reduce((width, character) => {
    if (/\s/.test(character)) return width + fontSize * .34;
    if (character.charCodeAt(0) > 255) return width + fontSize;
    if (/[ilI.,'`:;|!]/.test(character)) return width + fontSize * .34;
    if (/[MW@#%&]/.test(character)) return width + fontSize * .82;
    return width + fontSize * .57;
  }, 0);
}

function estimateLabelWidth(text: string, minimum: number, maximum: number, fontSize = 10, padding = 18) {
  return Math.min(maximum, Math.max(minimum, Math.ceil(measureTextWidth(text, fontSize) + padding)));
}

const GRAPH_LABEL_MAX_WIDTH = 96;
const GRAPH_LABEL_FONT_SIZE = 10;
const GRAPH_LABEL_LINE_HEIGHT = 13;

function wrapLabel(text: string, maxWidth: number, fontSize = GRAPH_LABEL_FONT_SIZE) {
  const lines: string[] = [];
  let line = "";
  for (const character of [...text.trim()]) {
    if (line && measureTextWidth(line + character, fontSize) > maxWidth) {
      lines.push(line.trimEnd());
      line = character.trimStart();
    } else if (!line && /\s/.test(character)) {
      continue;
    } else {
      line += character;
    }
  }
  if (line || !lines.length) lines.push(line.trimEnd());
  return lines;
}

function communicationLabelLayout(label: string, viewportWidth: number) {
  const [protocol, detail] = label.split(/\s*:\s*/, 2);
  const maxWidth = Math.max(86, Math.min(GRAPH_LABEL_MAX_WIDTH, viewportWidth * .8));
  const width = Math.min(maxWidth, Math.max(86, Math.ceil(Math.max(measureTextWidth(protocol, GRAPH_LABEL_FONT_SIZE), detail ? measureTextWidth(detail, GRAPH_LABEL_FONT_SIZE) : 0) + 30)));
  const lineWidth = width - 24;
  const protocolLines = wrapLabel(protocol, lineWidth);
  const detailLines = detail ? wrapLabel(detail, lineWidth) : [];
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
  const titleLines = wrapLabel(title, width - 20, 10);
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
      "elk.padding": "[top=34,left=14,bottom=14,right=14]",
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

function ProjectCommunicationLabel({ x, y, width, label }: { x: number; y: number; width: number; label: string }) {
  const [protocol, detail] = label.split(/\s*:\s*/, 2);
  const protocolLines = wrapLabel(protocol, width - 24);
  const detailLines = detail ? wrapLabel(detail, width - 24) : [];
  const lines = [...protocolLines, ...detailLines];
  const baseline = (index: number) => y + (index - (lines.length - 1) / 2) * GRAPH_LABEL_LINE_HEIGHT + 3;
  const renderLines = (items: string[], start: number, className?: string) => items.map((line, index) => <text key={`${start + index}:${line}`} className={className} x={x} y={baseline(start + index)} textAnchor="middle" textLength={Math.min(width, measureTextWidth(line, GRAPH_LABEL_FONT_SIZE))} lengthAdjust="spacingAndGlyphs">{line}</text>);
  return <g className="project-graph__project-label">
    {renderLines(protocolLines, 0)}
    {renderLines(detailLines, protocolLines.length, "project-graph__project-label-detail")}
  </g>;
}

type GraphLayoutNode = ElkNode & { superworkTitle?: string; superworkInterfaceId?: string; superworkBoundary?: boolean; superworkExternal?: boolean; superworkAccent?: string };

function DomainSurface({ node, offset, accent, onSelect }: { node: ElkNode; offset: Point; accent: string; onSelect?: () => void }) {
  const x = offset.x + (node.x || 0), y = offset.y + (node.y || 0);
  return <g className={`project-graph__domain-surface${onSelect ? " project-graph__selectable" : ""}`} onClick={onSelect}>
    <rect x={x} y={y} width={node.width || 0} height={node.height || 0} rx={7}
      style={{ fill: `${accent}20`, stroke: accent }}/>
  </g>;
}

function DomainContents({ node, offset, name, accent, onSelectDomain, onSelectInterface }: { node: ElkNode; offset: Point; name: string; accent: string; onSelectDomain?: () => void; onSelectInterface?: (interfaceId: string) => void }) {
  const x = offset.x + (node.x || 0), y = offset.y + (node.y || 0);
  const children = node.children || [];
  return <g className="project-graph__domain-contents" onClick={event => { if (!onSelectDomain) return; event.stopPropagation(); onSelectDomain(); }}>
    {children.map(raw => {
      const item = raw as GraphLayoutNode;
      const cardX = x + (item.x || 0), cardY = y + (item.y || 0);
      const cardWidth = item.width || 0, cardHeight = item.height || 0;
      const titleLines = wrapLabel(item.superworkTitle || "", cardWidth - 18, 10);
      const lineY = (index: number) => cardY + cardHeight / 2
        + (index - (titleLines.length - 1) / 2) * 12 + 4;
      const cut = Math.min(8, cardHeight * .28);
      const boundaryPoints = `${cardX + cut},${cardY} ${cardX + cardWidth - cut},${cardY} ${cardX + cardWidth},${cardY + cardHeight / 2} ${cardX + cardWidth - cut},${cardY + cardHeight} ${cardX + cut},${cardY + cardHeight} ${cardX},${cardY + cardHeight / 2}`;
      return <g key={item.id} className={`project-graph__internal-interface-node${item.superworkBoundary ? " project-graph__boundary-interface-node" : ""}${onSelectInterface ? " project-graph__selectable" : ""}`} role={onSelectInterface ? "button" : undefined} tabIndex={onSelectInterface ? 0 : undefined} aria-label={onSelectInterface ? `选择 Interface：${item.superworkTitle}` : undefined} onClick={event => { if (!onSelectInterface) return; event.stopPropagation(); onSelectInterface(item.superworkInterfaceId || ""); }} onKeyDown={event => { if (!onSelectInterface || (event.key !== "Enter" && event.key !== " ")) return; event.preventDefault(); event.stopPropagation(); onSelectInterface(item.superworkInterfaceId || ""); }}>
        {item.superworkBoundary
          ? <polygon className="project-graph__boundary-interface-shape" points={boundaryPoints} style={{ stroke: accent }}/>
          : <rect x={cardX} y={cardY} width={cardWidth} height={cardHeight} rx={4} style={{ stroke: accent }}/>}
        {titleLines.map((line, index) => <text key={`title:${index}`} className="project-graph__interface-title" x={cardX + cardWidth / 2} y={lineY(index)} textAnchor="middle">{line}</text>)}
      </g>;
    })}
    <g className={onSelectDomain ? "project-graph__selectable" : undefined} role={onSelectDomain ? "button" : undefined} tabIndex={onSelectDomain ? 0 : undefined} aria-label={onSelectDomain ? `选择 Domain：${name}` : undefined} onClick={onSelectDomain} onKeyDown={event => { if (!onSelectDomain || (event.key !== "Enter" && event.key !== " ")) return; event.preventDefault(); event.stopPropagation(); onSelectDomain(); }}>
      <text className="project-graph__domain-title" x={x + (node.width || 0) / 2} y={y + 17} textAnchor="middle" style={{ fill: accent }}>{name}</text>
    </g>
  </g>;
}

function EnvironmentFrame({ x, y, width, height, name, accent }: { x: number; y: number; width: number; height: number; name: string; accent: string }) {
  return <g className="project-graph__environment-frame">
    <rect x={x} y={y} width={width} height={height} rx={8} style={{ stroke: accent }}/>
    <text x={x + width - 14} y={y + 22} textAnchor="end" style={{ fill: accent }}>{name}</text>
  </g>;
}

function absoluteNodeRect(root: ElkNode, id: string, origin: Point = { x: 0, y: 0 }): { x: number; y: number; width: number; height: number } | undefined {
  const x = origin.x + (root.x || 0), y = origin.y + (root.y || 0);
  if (root.id === id && root.width !== undefined && root.height !== undefined) return { x, y, width: root.width, height: root.height };
  for (const child of root.children || []) {
    const found = absoluteNodeRect(child, id, { x, y });
    if (found) return found;
  }
  return undefined;
}

function directionToCenter(point: Point, rect: { x: number; y: number; width: number; height: number }): Point | undefined {
  const dx = rect.x + rect.width / 2 - point.x;
  const dy = rect.y + rect.height / 2 - point.y;
  const length = Math.hypot(dx, dy);
  return length > 0.01 ? { x: dx / length, y: dy / length } : undefined;
}

type EdgeColors = { source: string; target: string };

function EdgePaths({ edge, markerId, className, offset = { x: 0, y: 0 }, marker = true, bidirectional = false, targetBounds, colors }: { edge?: ElkExtendedEdge; markerId: string; className: string; offset?: Point; marker?: boolean; bidirectional?: boolean; targetBounds?: { x: number; y: number; width: number; height: number }; colors?: EdgeColors }) {
  if (!edge) return null;
  const paths = edgePath(edge, offset);
  return <g className={className}>{paths.map((d, index) => {
    const section = edge.sections?.[index];
    const points = section ? [section.startPoint, ...(section.bendPoints || []), section.endPoint] : [];
    const start = points[0] ? { x: points[0].x + offset.x, y: points[0].y + offset.y } : undefined;
    const endpoint = points.at(-1);
    const absoluteEndpoint = endpoint ? { x: endpoint.x + offset.x, y: endpoint.y + offset.y } : undefined;
    const direction = endpoint && targetBounds ? directionToCenter(endpoint, targetBounds) : undefined;
    const edgeToken = `${markerId}-${safeId(edge.id || "edge")}-${index}`;
    const gradientId = `${edgeToken}-gradient`;
    const targetMarkerId = `${edgeToken}-target`;
    const sourceMarkerId = `${edgeToken}-source`;
    const orientation = direction ? Math.atan2(direction.y, direction.x) * 180 / Math.PI : undefined;
    return <g key={`${edge.id}:${index}`}>
      <defs>
        {colors && start && absoluteEndpoint && <linearGradient id={gradientId} gradientUnits="userSpaceOnUse" x1={start.x} y1={start.y} x2={absoluteEndpoint.x} y2={absoluteEndpoint.y}>
          <stop offset="0%" stopColor={colors.source}/><stop offset="100%" stopColor={colors.target}/>
        </linearGradient>}
        {marker && index === paths.length - 1 && <marker id={targetMarkerId} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient={orientation ?? "auto"}>
          <path d="M 1 1 L 9 5 L 1 9 Z" style={{ fill: "#14181e", stroke: colors?.target || "#8290a0", strokeWidth: 1.5, strokeLinejoin: "round", strokeDasharray: "none" }}/>
        </marker>}
        {marker && bidirectional && index === 0 && <marker id={sourceMarkerId} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M 1 1 L 9 5 L 1 9 Z" style={{ fill: "#14181e", stroke: colors?.source || "#8290a0", strokeWidth: 1.5, strokeLinejoin: "round", strokeDasharray: "none" }}/>
        </marker>}
      </defs>
      <path d={d} style={colors ? { stroke: `url(#${gradientId})` } : undefined} markerStart={marker && bidirectional && index === 0 ? `url(#${sourceMarkerId})` : undefined} markerEnd={marker && index === paths.length - 1 ? `url(#${targetMarkerId})` : undefined}/>
    </g>;
  })}</g>;
}

function domainAccent(graph: ProjectGraph, domainId?: string) {
  return graph.domains.find(domain => domain.id === domainId)?.accent || "#8290a0";
}

function environmentAccent(graph: ProjectGraph, environmentId?: string, external = false) {
  if (external) return "#a95ab8";
  const index = sortByName(graph.environments).findIndex(item => item.id === environmentId);
  return index >= 0 ? DISTRIBUTION_PALETTE[index % DISTRIBUTION_PALETTE.length] : "#8290a0";
}

function graphNodeAccent(graph: ProjectGraph, nodeId?: string) {
  if (!nodeId) return "#8290a0";
  if (nodeId.startsWith("domain:")) return domainAccent(graph, nodeId.slice("domain:".length));
  if (nodeId.startsWith("interface:")) {
    const interfaceId = nodeId.slice("interface:".length);
    return domainAccent(graph, graph.interfaces.find(item => item.interfaceId === interfaceId)?.definitionDomainId);
  }
  if (nodeId.startsWith("boundary-interface:")) {
    const value = nodeId.slice("boundary-interface:".length);
    return domainAccent(graph, value.slice(value.lastIndexOf(":") + 1));
  }
  if (nodeId.startsWith("peer-environment:")) return environmentAccent(graph, nodeId.slice("peer-environment:".length));
  if (nodeId.startsWith("peer-external-environment:")) return environmentAccent(graph, nodeId.slice("peer-external-environment:".length), true);
  if (nodeId.startsWith("environment:")) return environmentAccent(graph, nodeId.slice("environment:".length));
  if (nodeId.startsWith("external-environment:")) return environmentAccent(graph, nodeId.slice("external-environment:".length), true);
  return "#8290a0";
}

function CallbackRelationLabel({ edge, callbacks, offset = { x: 0, y: 0 } }: { edge?: ElkExtendedEdge; callbacks: string[]; offset?: Point }) {
  if (!edge) return null;
  const label = labelPosition(edge, offset);
  if (!label) return null;
  return <g className="project-graph__callback-label" aria-label={`回调协作：${callbacks.join("、")}`}>
    <title>{`回调协作：${callbacks.join("、")}`}</title>
    <text x={label.x} y={label.y + 3} textAnchor="middle">回调</text>
  </g>;
}

function ProjectDiagram({ graph, markerId, layout, onSelectEnvironment }: { graph: ProjectGraph; markerId: string; layout: ElkNode; onSelectEnvironment?: (environmentName: string) => void }) {
  const width = Math.max(1, layout.width || 1), height = Math.max(1, layout.height || 1);
  const communications = graph.communications.filter(communication => {
    const definition = graph.domains.find(domain => domain.id === communication.definitionDomainId);
    const caller = communication.callerDomainId ? graph.domains.find(domain => domain.id === communication.callerDomainId) : undefined;
    return Boolean(definition && ((caller && caller.environmentId !== definition.environmentId) || communication.callerExternalEnvironmentId));
  });
  return <svg className="project-graph__svg" width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label="项目图：Environment 及其通信关系">
    {communications.map(communication => {
      const definition = graph.domains.find(domain => domain.id === communication.definitionDomainId);
      const caller = communication.callerDomainId ? graph.domains.find(domain => domain.id === communication.callerDomainId) : undefined;
      const targetColor = caller
        ? environmentAccent(graph, caller.environmentId)
        : environmentAccent(graph, communication.callerExternalEnvironmentId, true);
      return <EdgePaths key={`edge:${communication.id}`} edge={findLayoutEdge(layout, `communication:${communication.id}`)} markerId={markerId} className="project-graph__project-edge"
        colors={{ source: environmentAccent(graph, definition?.environmentId), target: targetColor }}/>
    })}
    {communications.map(communication => {
      const edge = findLayoutEdge(layout, `communication:${communication.id}`);
      const label = edge && labelPosition(edge);
      return label ? <ProjectCommunicationLabel key={`label:${communication.id}`} x={label.x} y={label.y} width={label.width} label={communication.title}/> : null;
    })}
    {sortByName(graph.environments).map(environment => {
      const node = findLayoutNode(layout, `environment:${environment.id}`);
      if (!node) return null;
      const x = node.x || 0, y = node.y || 0, nodeWidth = node.width || 0, nodeHeight = node.height || 0;
      return <g key={environment.id} className={`project-graph__environment-node${onSelectEnvironment ? " project-graph__selectable" : ""}`} role={onSelectEnvironment ? "button" : undefined} tabIndex={onSelectEnvironment ? 0 : undefined} aria-label={onSelectEnvironment ? `切换到 ${environment.name} 环境` : undefined} onClick={() => onSelectEnvironment?.(environment.name)} onKeyDown={event => { if (!onSelectEnvironment || (event.key !== "Enter" && event.key !== " ")) return; event.preventDefault(); onSelectEnvironment(environment.name); }}>
        <rect x={x} y={y} width={nodeWidth} height={nodeHeight} rx={7} style={{ stroke: environmentAccent(graph, environment.id) }}/>
        <text x={x + nodeWidth / 2} y={y + nodeHeight / 2 + 5} textAnchor="middle">{environment.name}</text>
      </g>;
    })}
    {sortByName(graph.externalEnvironments).map(environment => {
      const node = findLayoutNode(layout, `external-environment:${environment.id}`);
      if (!node) return null;
      const x = node.x || 0, y = node.y || 0, nodeWidth = node.width || 0, nodeHeight = node.height || 0;
      return <g key={environment.id} className="project-graph__external-environment-node">
        <rect x={x} y={y} width={nodeWidth} height={nodeHeight} rx={7} style={{ stroke: environmentAccent(graph, environment.id, true) }}/>
        <text x={x + nodeWidth / 2} y={y + nodeHeight / 2 + 5} textAnchor="middle">{environment.name}</text>
      </g>;
    })}
  </svg>;
}

function EnvironmentDiagram({ graph, environmentId, markerId, layout, onSelectEnvironment, onSelectDomain, onSelectInterface }: { graph: ProjectGraph; environmentId: string; markerId: string; layout: ElkNode; onSelectEnvironment?: (environmentName: string) => void; onSelectDomain?: (domainId: string) => void; onSelectInterface?: (interfaceId: string) => void }) {
  const environment = graph.environments.find(item => item.id === environmentId);
  const frame = findLayoutNode(layout, "environment-frame");
  if (!environment || !frame) return null;
  const width = Math.max(1, layout.width || 1), height = Math.max(1, layout.height || 1);
  const frameX = frame.x || 0, frameY = frame.y || 0;
  const domains = sortByName(graph.domains.filter(domain => domain.environmentId === environmentId));
  const layoutDomains = domains.flatMap(domain => {
    const node = findLayoutNode(frame, graphDomainNodeId(domain.id));
    return node ? [{ domain, node }] : [];
  });
  const peerNodes = (layout.children || []).filter(node => node.id?.startsWith("peer-environment:") || node.id?.startsWith("peer-external-environment:"));
  const peerDomains = peerNodes.flatMap(peer => (peer.children || []).flatMap(raw => {
    const domain = graph.domains.find(item => graphDomainNodeId(item.id) === raw.id);
    return domain ? [{ peer, domain, node: raw }] : [];
  }));
  const interfaces = new Map(graph.interfaces.map(item => [item.interfaceId, item]));
  const internalEdges = graph.communications.filter(call => {
    const caller = call.callerDomainId ? graph.domains.find(item => item.id === call.callerDomainId) : undefined;
    const definition = graph.domains.find(item => item.id === call.definitionDomainId);
    return Boolean(caller && definition && caller.id !== definition.id
      && caller.environmentId === environmentId && definition.environmentId === environmentId
      && interfaces.has(call.interfaceId));
  });
  const boundaryEdges = (layout.edges || []).filter(edge => edge.id?.startsWith("boundary-link:"));
  return <svg className="project-graph__svg" width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${environment.name} Environment 图`}>
    <EnvironmentFrame x={frameX} y={frameY} width={frame.width || 0} height={frame.height || 0} name={environment.name} accent={environmentAccent(graph, environmentId)}/>
    {peerNodes.map(node => {
      const item = node as GraphLayoutNode;
      const nodeX = node.x || 0, nodeY = node.y || 0, nodeWidth = node.width || 0, nodeHeight = node.height || 0;
      const peerEnvironmentId = item.superworkExternal
        ? node.id?.slice("peer-external-environment:".length)
        : node.id?.slice("peer-environment:".length);
      const canSelect = !item.superworkExternal && Boolean(onSelectEnvironment);
      return <g key={`peer-frame:${node.id}`} className={`project-graph__environment-node project-graph__peer-environment-node${item.superworkExternal ? " project-graph__external-environment-node" : ""}${canSelect ? " project-graph__selectable" : ""}`} role={canSelect ? "button" : undefined} tabIndex={canSelect ? 0 : undefined} aria-label={canSelect ? `切换到 ${item.superworkTitle} 环境` : undefined} onClick={() => { if (canSelect) onSelectEnvironment?.(item.superworkTitle || ""); }} onKeyDown={event => { if (!canSelect || (event.key !== "Enter" && event.key !== " ")) return; event.preventDefault(); onSelectEnvironment?.(item.superworkTitle || ""); }}>
        <rect x={nodeX} y={nodeY} width={nodeWidth} height={nodeHeight} rx={7} style={{ stroke: environmentAccent(graph, peerEnvironmentId, item.superworkExternal) }}/>
        <text x={nodeX + nodeWidth - 12} y={nodeY + 22} textAnchor="end">{item.superworkTitle}</text>
      </g>;
    })}
    {layoutDomains.map(({ domain, node }) => <DomainSurface key={`surface:${node.id}`} node={node} offset={{ x: frameX, y: frameY }} accent={domain.accent} onSelect={onSelectDomain ? () => onSelectDomain(domain.id) : undefined}/>) }
    {peerDomains.map(({ peer, domain, node }) => <DomainSurface key={`peer-surface:${node.id}`} node={node} offset={{ x: peer.x || 0, y: peer.y || 0 }} accent={domain.accent} onSelect={onSelectDomain ? () => onSelectDomain(domain.id) : undefined}/>) }
    {boundaryEdges.map(edge => {
      const targetId = edge.targets?.[0];
      return <EdgePaths key={`boundary-edge:${edge.id}`} edge={edge} markerId={markerId} className="project-graph__domain-edge"
        targetBounds={targetId ? absoluteNodeRect(layout, targetId) : undefined}
        colors={{ source: graphNodeAccent(graph, edge.sources?.[0]), target: graphNodeAccent(graph, targetId) }}/>;
    })}
    {internalEdges.map(call => {
      const edge = findLayoutEdge(layout, `domain-interface:${call.id}`);
      const targetId = edge?.targets?.[0];
      return <EdgePaths key={`internal-edge:${call.id}`} edge={edge} markerId={markerId} className="project-graph__domain-edge"
        offset={{ x: frameX, y: frameY }} bidirectional={call.bidirectional}
        targetBounds={targetId ? absoluteNodeRect(frame, targetId, { x: -frameX, y: -frameY }) : undefined}
        colors={{ source: domainAccent(graph, call.definitionDomainId), target: domainAccent(graph, call.callerDomainId) }}/>;
    })}
    {(graph.callbackRelations || []).filter(relation => {
      const [firstDomainId, secondDomainId] = relation.domainIds;
      const from = graph.domains.find(domain => domain.id === firstDomainId);
      const to = graph.domains.find(domain => domain.id === secondDomainId);
      return from?.environmentId === environmentId && to?.environmentId === environmentId && from.id !== to.id;
    }).map(relation => {
      const edge = findLayoutEdge(layout, `callback:${relation.id}`);
      const targetId = edge?.targets?.[0];
      const [sourceDomainId, targetDomainId] = relation.domainIds;
      return <g key={`callback-relation:${relation.id}`}>
      <EdgePaths edge={edge} markerId={markerId} className="project-graph__callback-edge" offset={{ x: frameX, y: frameY }} bidirectional
        targetBounds={targetId ? absoluteNodeRect(frame, targetId, { x: -frameX, y: -frameY }) : undefined}
        colors={{ source: domainAccent(graph, sourceDomainId), target: domainAccent(graph, targetDomainId) }}/>
      <CallbackRelationLabel edge={findLayoutEdge(layout, `callback:${relation.id}`)} callbacks={relation.callbacks} offset={{ x: frameX, y: frameY }}/>
    </g>;
    })}
    {layoutDomains.map(({ domain, node }) => <DomainContents
      key={`contents:${domain.id}`}
      node={node}
      offset={{ x: frameX, y: frameY }}
      name={domain.name}
      accent={domain.accent}
      onSelectDomain={onSelectDomain ? () => onSelectDomain(domain.id) : undefined}
      onSelectInterface={onSelectInterface}
    />)}
    {peerDomains.map(({ peer, domain, node }) => <DomainContents
      key={`peer-contents:${domain.id}`}
      node={node}
      offset={{ x: peer.x || 0, y: peer.y || 0 }}
      name={domain.name}
      accent={domain.accent}
      onSelectDomain={onSelectDomain ? () => onSelectDomain(domain.id) : undefined}
      onSelectInterface={onSelectInterface}
    />)}
  </svg>;
}

export function ProjectGraphView({ graph, projectPurpose, environmentId, onSelectEnvironment, onSelectDomain, onSelectInterface }: ProjectGraphViewProps) {
  const markerId = `graph-arrow-${safeId(useId())}`;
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
      ? <EnvironmentDiagram graph={graph} environmentId={environmentId} markerId={markerId} layout={layout} onSelectEnvironment={onSelectEnvironment} onSelectDomain={onSelectDomain} onSelectInterface={onSelectInterface}/>
      : <ProjectDiagram graph={graph} markerId={markerId} layout={layout} onSelectEnvironment={onSelectEnvironment}/>;
  }, [graph, environmentId, layout, markerId, onSelectEnvironment, onSelectDomain, onSelectInterface]);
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
