"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { ElkExtendedEdge, ElkNode } from "elkjs";
import type { ProjectGraph } from "@/ProjectData/localWorkspaceContract";
import { sortByName } from "@/ProjectExplorer/nameOrder";
import { edgePath, fallbackElkLayout, findLayoutEdge, findLayoutNode, labelPosition, runElkLayout } from "./elkGraphLayout";
import { refineEnvironmentGraphLayout } from "./refineEnvironmentGraphLayout";

type Point = { x: number; y: number };
type GraphBounds = { width: number; aspectRatio: number };
type ReadyLayout = { graph: ElkNode; errors: string[] };
type ReadyGraphLayout = { graphData: ProjectGraph; environmentId?: string; layout: ReadyLayout };
function safeId(id: string) { return id.replace(/[^a-zA-Z0-9_-]/g, "_"); }

function graphDomainNodeId(id: string) { return `domain:${id}`; }
function graphInterfaceNodeId(id: string) { return `interface:${id}`; }

type BoundaryInterface = {
  id: string;
  interfaceId: string;
  title: string;
  direction: "IN" | "OUT";
  domainIds: string[];
};

type ProjectGraphViewProps = {
  graph: ProjectGraph;
  environmentId?: string;
  onSelectEnvironment?: (environmentName: string) => void;
  onSelectDomain?: (domainId: string) => void;
  onSelectInterface?: (interfaceId: string) => void;
};

/** One boundary hexagon represents a real Interface, even if several callers use it. */
function environmentBoundaryInterfaces(graph: ProjectGraph, environmentId: string): BoundaryInterface[] {
  const byInterface = new Map<string, BoundaryInterface>();
  for (const call of graph.communications) {
    const definition = graph.domains.find(domain => domain.id === call.definitionDomainId);
    const caller = call.callerDomainId ? graph.domains.find(domain => domain.id === call.callerDomainId) : undefined;
    const definitionIsLocal = definition?.environmentId === environmentId;
    const callerIsLocal = caller?.environmentId === environmentId;
    const isIncoming = definitionIsLocal && (!caller || !callerIsLocal);
    const isOutgoing = callerIsLocal && !definitionIsLocal;
    if (!isIncoming && !isOutgoing) continue;
    const localDomainId = isIncoming ? definition?.id : caller?.id;
    if (!localDomainId) continue;
    const current = byInterface.get(call.interfaceId);
    if (current) {
      if (!current.domainIds.includes(localDomainId)) current.domainIds.push(localDomainId);
      continue;
    }
    byInterface.set(call.interfaceId, {
      id: `boundary-interface:${call.interfaceId}`,
      interfaceId: call.interfaceId,
      title: call.title,
      direction: isIncoming ? "IN" : "OUT",
      domainIds: [localDomainId],
    });
  }
  return [...byInterface.values()];
}

function useContainerSize(environmentId?: string) {
  const ref = useRef<HTMLDivElement>(null);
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
      const height = Math.max(1, Math.round(stableArea?.clientHeight || viewport.clientHeight));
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
    update();
    return () => {
      observer.disconnect();
      if (settleTimer) clearTimeout(settleTimer);
    };
  }, [environmentId]);
  return { ref, liveBounds, layoutBounds };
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

function interfaceTagLayout(title: string, viewportWidth: number) {
  const maxWidth = Math.max(86, Math.min(GRAPH_LABEL_MAX_WIDTH, viewportWidth * .8));
  const width = Math.min(maxWidth, Math.max(86, Math.ceil(measureTextWidth(title, GRAPH_LABEL_FONT_SIZE) + 30)));
  const lines = wrapLabel(title, width - 24);
  return { width, height: Math.max(24, lines.length * GRAPH_LABEL_LINE_HEIGHT + 10) };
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
    const sourceId = communication.callerExternalEnvironmentId
      ? (externalById.has(communication.callerExternalEnvironmentId) ? `external-environment:${communication.callerExternalEnvironmentId}` : undefined)
      : caller ? `environment:${caller.environmentId}` : undefined;
    const targetId = definition && environmentById.has(definition.environmentId) ? `environment:${definition.environmentId}` : undefined;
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

function environmentLayoutInput(graph: ProjectGraph, environmentId: string, width: number, aspectRatio: number): ElkNode {
  const environment = graph.environments.find(item => item.id === environmentId);
  const domains = sortByName(graph.domains.filter(domain => domain.environmentId === environmentId));
  if (!environment) return { id: "environment-graph", children: [] };
  const boundaryInterfaceIds = new Set(environmentBoundaryInterfaces(graph, environmentId).map(item => item.interfaceId));
  const interfacesByDomain = new Map(domains.map(domain => [domain.id,
    graph.interfaces.filter(item => item.definitionDomainId === domain.id && !boundaryInterfaceIds.has(item.interfaceId))]));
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
    children: (interfacesByDomain.get(domain.id) || []).map(iface => {
      const card = interfaceCardLayout(iface.title, maxCardWidth);
      return {
        id: graphInterfaceNodeId(iface.interfaceId),
        width: card.width,
        height: card.height,
        superworkInterfaceId: iface.interfaceId,
        superworkTitle: iface.title,
      } as ElkNode;
    }),
  }));
  const domainIds = new Set(domains.map(domain => domain.id));
  const internalEdges: ElkExtendedEdge[] = graph.communications.flatMap(call => {
    const caller = call.callerDomainId ? graph.domains.find(item => item.id === call.callerDomainId) : undefined;
    const definition = graph.domains.find(item => item.id === call.definitionDomainId);
    if (!caller || !definition || caller.id === definition.id
      || caller.environmentId !== environmentId || definition.environmentId !== environmentId
      || !domainIds.has(caller.id) || !interfacesByDomain.get(definition.id)?.some(item => item.interfaceId === call.interfaceId)) return [];
    return [{
      id: `domain-interface:${call.id}`,
      // The real Interface is the source; the Domain that uses it is the target.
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
  const boundary = environmentBoundaryInterfaces(graph, environmentId);
  const boundaryNodes: ElkNode[] = boundary.map(item => {
    const label = interfaceTagLayout(item.title, width);
    return {
      id: item.id,
      width: label.width,
      height: label.height,
      superworkInterfaceId: item.interfaceId,
      superworkTitle: item.title,
    } as ElkNode;
  });
  const boundaryEdges: ElkExtendedEdge[] = boundary.flatMap(item => item.domainIds.map(domainId => ({
    id: `boundary-link:${item.interfaceId}:${domainId}`,
    sources: item.direction === "IN" ? [item.id] : [graphDomainNodeId(domainId)],
    targets: item.direction === "IN" ? [graphDomainNodeId(domainId)] : [item.id],
  })));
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
    children: [...boundaryNodes, frame],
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
    void runElkLayout(input).then(laidOutGraph => {
      const errors: string[] = [];
      const graph = environmentId ? refineEnvironmentGraphLayout(laidOutGraph, errors) : laidOutGraph;
      if (active) publish({ graph, errors });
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

function CommunicationTag({ x, y, width, height, label }: { x: number; y: number; width: number; height: number; label: string }) {
  const cut = Math.min(12, width * .08);
  const points = `${x + cut},${y} ${x + width - cut},${y} ${x + width},${y + height / 2} ${x + width - cut},${y + height} ${x + cut},${y + height} ${x},${y + height / 2}`;
  const lines = wrapLabel(label, width - 24);
  const baseline = (index: number) => y + height / 2 + (index - (lines.length - 1) / 2) * GRAPH_LABEL_LINE_HEIGHT + 3;
  return <g className="project-graph__communication-node">
    <polygon points={points}/>
    {lines.map((line, index) => <text key={`${index}:${line}`} x={x + width / 2} y={baseline(index)} textAnchor="middle" textLength={Math.min(width - 24, measureTextWidth(line, GRAPH_LABEL_FONT_SIZE))} lengthAdjust="spacingAndGlyphs">{line}</text>)}
  </g>;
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

type GraphLayoutNode = ElkNode & { superworkTitle?: string; superworkInterfaceId?: string };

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
  return <g className="project-graph__domain-contents" onClick={onSelectDomain}>
    {children.map(raw => {
      const item = raw as GraphLayoutNode;
      const cardX = x + (item.x || 0), cardY = y + (item.y || 0);
      const cardWidth = item.width || 0, cardHeight = item.height || 0;
      const titleLines = wrapLabel(item.superworkTitle || "", cardWidth - 18, 10);
      const lineY = (index: number) => cardY + cardHeight / 2
        + (index - (titleLines.length - 1) / 2) * 12 + 4;
      return <g key={item.id} className={`project-graph__internal-interface-node${onSelectInterface ? " project-graph__selectable" : ""}`} role={onSelectInterface ? "button" : undefined} tabIndex={onSelectInterface ? 0 : undefined} aria-label={onSelectInterface ? `选择 Interface：${item.superworkTitle}` : undefined} onClick={event => { if (!onSelectInterface) return; event.stopPropagation(); onSelectInterface(item.superworkInterfaceId || ""); }} onKeyDown={event => { if (!onSelectInterface || (event.key !== "Enter" && event.key !== " ")) return; event.preventDefault(); event.stopPropagation(); onSelectInterface(item.superworkInterfaceId || ""); }}>
        <rect x={cardX} y={cardY} width={cardWidth} height={cardHeight} rx={4} style={{ stroke: accent }}/>
        {titleLines.map((line, index) => <text key={`title:${index}`} className="project-graph__interface-title" x={cardX + cardWidth / 2} y={lineY(index)} textAnchor="middle">{line}</text>)}
      </g>;
    })}
    <g className={onSelectDomain ? "project-graph__selectable" : undefined} role={onSelectDomain ? "button" : undefined} tabIndex={onSelectDomain ? 0 : undefined} aria-label={onSelectDomain ? `选择 Domain：${name}` : undefined} onClick={onSelectDomain} onKeyDown={event => { if (!onSelectDomain || (event.key !== "Enter" && event.key !== " ")) return; event.preventDefault(); event.stopPropagation(); onSelectDomain(); }}>
      <text className="project-graph__domain-title" x={x + (node.width || 0) / 2} y={y + 17} textAnchor="middle" style={{ fill: accent }}>{name}</text>
    </g>
  </g>;
}

function EnvironmentFrame({ x, y, width, height, name }: { x: number; y: number; width: number; height: number; name: string }) {
  return <g className="project-graph__environment-frame">
    <rect x={x} y={y} width={width} height={height} rx={8}/>
    <text x={x + width - 14} y={y + 22} textAnchor="end">{name}</text>
  </g>;
}

function EdgePaths({ edge, markerId, className, offset = { x: 0, y: 0 }, marker = true, bidirectional = false }: { edge?: ElkExtendedEdge; markerId: string; className: string; offset?: Point; marker?: boolean; bidirectional?: boolean }) {
  if (!edge) return null;
  const paths = edgePath(edge, offset);
  return <g className={className}>{paths.map((d, index) => <path key={`${edge.id}:${index}`} d={d} markerStart={marker && bidirectional && index === 0 ? `url(#${markerId})` : undefined} markerEnd={marker && index === paths.length - 1 ? `url(#${markerId})` : undefined}/>)}</g>;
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
    <defs><marker id={markerId} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z"/></marker></defs>
    {communications.map(communication => <EdgePaths key={`edge:${communication.id}`} edge={findLayoutEdge(layout, `communication:${communication.id}`)} markerId={markerId} className="project-graph__project-edge"/>)}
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
        <rect x={x} y={y} width={nodeWidth} height={nodeHeight} rx={7}/>
        <text x={x + nodeWidth / 2} y={y + nodeHeight / 2 + 5} textAnchor="middle">{environment.name}</text>
      </g>;
    })}
    {sortByName(graph.externalEnvironments).map(environment => {
      const node = findLayoutNode(layout, `external-environment:${environment.id}`);
      if (!node) return null;
      const x = node.x || 0, y = node.y || 0, nodeWidth = node.width || 0, nodeHeight = node.height || 0;
      return <g key={environment.id} className="project-graph__external-environment-node">
        <rect x={x} y={y} width={nodeWidth} height={nodeHeight} rx={7}/>
        <text x={x + nodeWidth / 2} y={y + nodeHeight / 2 + 5} textAnchor="middle">{environment.name}</text>
      </g>;
    })}
  </svg>;
}

function EnvironmentDiagram({ graph, environmentId, markerId, layout, onSelectDomain, onSelectInterface }: { graph: ProjectGraph; environmentId: string; markerId: string; layout: ElkNode; onSelectDomain?: (domainId: string) => void; onSelectInterface?: (interfaceId: string) => void }) {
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
  const boundaryNodes = (layout.children || []).filter(node => node.id?.startsWith("boundary-interface:"));
  const interfaces = new Map(graph.interfaces.map(item => [item.interfaceId, item]));
  const internalEdges = graph.communications.filter(call => {
    const caller = call.callerDomainId ? graph.domains.find(item => item.id === call.callerDomainId) : undefined;
    const definition = graph.domains.find(item => item.id === call.definitionDomainId);
    return Boolean(caller && definition && caller.id !== definition.id
      && caller.environmentId === environmentId && definition.environmentId === environmentId
      && interfaces.has(call.interfaceId));
  });
  const boundary = environmentBoundaryInterfaces(graph, environmentId);
  return <svg className="project-graph__svg" width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${environment.name} Environment 图`}>
    <defs><marker id={markerId} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z"/></marker></defs>
    <EnvironmentFrame x={frameX} y={frameY} width={frame.width || 0} height={frame.height || 0} name={environment.name}/>
    {layoutDomains.map(({ domain, node }) => <DomainSurface key={`surface:${node.id}`} node={node} offset={{ x: frameX, y: frameY }} accent={domain.accent} onSelect={onSelectDomain ? () => onSelectDomain(domain.id) : undefined}/>) }
    {layoutDomains.map(({ domain, node }) => <DomainContents
      key={`contents:${domain.id}`}
      node={node}
      offset={{ x: frameX, y: frameY }}
      name={domain.name}
      accent={domain.accent}
      onSelectDomain={onSelectDomain ? () => onSelectDomain(domain.id) : undefined}
      onSelectInterface={onSelectInterface}
    />)}
    {boundary.flatMap(item => item.domainIds.map(domainId => <EdgePaths
      key={`boundary-edge:${item.interfaceId}:${domainId}`}
      edge={findLayoutEdge(layout, `boundary-link:${item.interfaceId}:${domainId}`)}
      markerId={markerId}
      className="project-graph__domain-edge"
    />))}
    {internalEdges.map(call => <EdgePaths
      key={`internal-edge:${call.id}`}
      edge={findLayoutEdge(layout, `domain-interface:${call.id}`)}
      markerId={markerId}
      className="project-graph__domain-edge"
      offset={{ x: frameX, y: frameY }}
      bidirectional={call.bidirectional}
    />)}
    {(graph.callbackRelations || []).filter(relation => {
      const [firstDomainId, secondDomainId] = relation.domainIds;
      const from = graph.domains.find(domain => domain.id === firstDomainId);
      const to = graph.domains.find(domain => domain.id === secondDomainId);
      return from?.environmentId === environmentId && to?.environmentId === environmentId && from.id !== to.id;
    }).map(relation => <g key={`callback-relation:${relation.id}`}>
      <EdgePaths edge={findLayoutEdge(layout, `callback:${relation.id}`)} markerId={markerId} className="project-graph__callback-edge" offset={{ x: frameX, y: frameY }} bidirectional/>
      <CallbackRelationLabel edge={findLayoutEdge(layout, `callback:${relation.id}`)} callbacks={relation.callbacks} offset={{ x: frameX, y: frameY }}/>
    </g>)}
    {boundaryNodes.map(node => {
      const item = boundary.find(candidate => candidate.id === node.id);
      if (!item) return null;
      return <g key={item.id} className={onSelectInterface ? "project-graph__selectable" : undefined} role={onSelectInterface ? "button" : undefined} tabIndex={onSelectInterface ? 0 : undefined} aria-label={onSelectInterface ? `选择 Interface：${item.title}` : undefined} onClick={() => onSelectInterface?.(item.interfaceId)} onKeyDown={event => { if (!onSelectInterface || (event.key !== "Enter" && event.key !== " ")) return; event.preventDefault(); onSelectInterface(item.interfaceId); }}>
        <CommunicationTag x={node.x || 0} y={node.y || 0} width={node.width || 0} height={node.height || 38} label={item.title}/>
      </g>;
    })}
  </svg>;
}

export function ProjectGraphView({ graph, environmentId, onSelectEnvironment, onSelectDomain, onSelectInterface }: ProjectGraphViewProps) {
  const markerId = `graph-arrow-${safeId(useId())}`;
  const { ref, liveBounds, layoutBounds } = useContainerSize(environmentId);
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
  const renderedScale = layout && liveBounds ? liveBounds.width / layoutWidth : 1;
  const renderedWidth = layoutWidth * renderedScale;
  const renderedHeight = layoutHeight * renderedScale;
  const graphHeight = layout ? Math.max(environmentId ? 280 : 96, renderedHeight) : baseHeight;
  const diagram = useMemo(() => {
    if (!layout) return null;
    return environmentId
      ? <EnvironmentDiagram graph={graph} environmentId={environmentId} markerId={markerId} layout={layout} onSelectDomain={onSelectDomain} onSelectInterface={onSelectInterface}/>
      : <ProjectDiagram graph={graph} markerId={markerId} layout={layout} onSelectEnvironment={onSelectEnvironment}/>;
  }, [graph, environmentId, layout, markerId, onSelectEnvironment, onSelectDomain, onSelectInterface]);
  return <div ref={ref} className={`project-graph__viewport${environmentId ? " project-graph__viewport--environment" : " project-graph__viewport--project"}`} style={{ width: "100%", alignSelf: "stretch", minHeight: graphHeight, height: graphHeight }}>
    {layout ? <div className="project-graph__scaled-frame" style={{ width: renderedWidth, height: renderedHeight }}>
      <div className="project-graph__scaled-content" style={{ width: layoutWidth, height: layoutHeight, transform: `scale(${renderedScale})` }}>
        {diagram}
      </div>
    </div> : null}
    {layoutState?.errors.length ? <div className="project-graph__error" role="alert" aria-live="polite">
      <strong>布局提示</strong>
      <ul>{layoutState.errors.map((error, index) => <li key={`${index}:${error}`}>{error}</li>)}</ul>
    </div> : null}
  </div>;
}
