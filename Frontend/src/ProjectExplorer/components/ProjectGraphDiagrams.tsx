import type { ElkExtendedEdge, ElkNode } from "elkjs";
import type { ProjectGraph, SuperworkVendorModule } from "../../../../Backend/src/ProjectData/localWorkspaceContract";
import { sortByName } from "../nameOrder";
import { DISTRIBUTION_PALETTE } from "../domainColors";
import { edgePath, findLayoutEdge, findLayoutNode, labelPosition } from "./elkGraphLayout";
import {
  GRAPH_LABEL_FONT_SIZE,
  graphDomainNodeId,
  measureTextWidth,
  projectEnvironmentRelations,
  safeGraphId,
  wrapGraphLabel,
  type Point,
} from "./projectGraphUtils";

type GraphLayoutNode = ElkNode & { superworkTitle?: string; superworkSubtitle?: string; superworkInterfaceId?: string; superworkBoundary?: boolean; superworkExternal?: boolean; superworkAccent?: string; superworkDomainId?: string };
type EdgeColors = { source: string; target: string };

function DomainSurface({ node, offset, accent, onSelect }: { node: ElkNode; offset: Point; accent: string; onSelect?: () => void }) {
  const x = offset.x + (node.x || 0), y = offset.y + (node.y || 0);
  return <g className={`project-graph__domain-surface${onSelect ? " project-graph__selectable" : ""}`} onClick={onSelect}>
    <rect x={x} y={y} width={node.width || 0} height={node.height || 0} rx={7}
      style={{ fill: `${accent}20`, stroke: accent }}/>
  </g>;
}

function InterfaceContents({ nodes, offset, accent, onSelectInterface }: { nodes: ElkNode[]; offset: Point; accent: string; onSelectInterface?: (interfaceId: string) => void }) {
  return <g className="project-graph__domain-contents">
    {nodes.map(raw => {
      const item = raw as GraphLayoutNode;
      const cardX = offset.x + (item.x || 0), cardY = offset.y + (item.y || 0);
      const itemAccent = item.superworkAccent || accent;
      const cardWidth = item.width || 0, cardHeight = item.height || 0;
      const titleLines = wrapGraphLabel(item.superworkTitle || "", cardWidth - 18, 10);
      const lineY = (index: number) => cardY + cardHeight / 2
        + (index - (titleLines.length - 1) / 2) * 12 + 4;
      const cut = Math.min(8, cardHeight * .28);
      const boundaryPoints = `${cardX + cut},${cardY} ${cardX + cardWidth - cut},${cardY} ${cardX + cardWidth},${cardY + cardHeight / 2} ${cardX + cardWidth - cut},${cardY + cardHeight} ${cardX + cut},${cardY + cardHeight} ${cardX},${cardY + cardHeight / 2}`;
      return <g key={item.id} className={`project-graph__internal-interface-node${item.superworkBoundary ? " project-graph__boundary-interface-node" : ""}${onSelectInterface ? " project-graph__selectable" : ""}`} role={onSelectInterface ? "button" : undefined} tabIndex={onSelectInterface ? 0 : undefined} aria-label={onSelectInterface ? `选择 Interface：${item.superworkTitle}` : undefined} data-hover-window={item.superworkSubtitle?.trim() || undefined} onClick={event => { if (!onSelectInterface) return; event.stopPropagation(); onSelectInterface(item.superworkInterfaceId || ""); }} onKeyDown={event => { if (!onSelectInterface || (event.key !== "Enter" && event.key !== " ")) return; event.preventDefault(); event.stopPropagation(); onSelectInterface(item.superworkInterfaceId || ""); }}>
        {item.superworkBoundary
          ? <polygon className="project-graph__boundary-interface-shape" points={boundaryPoints} style={{ stroke: itemAccent }}/>
          : <rect x={cardX} y={cardY} width={cardWidth} height={cardHeight} rx={4} style={{ stroke: itemAccent }}/>}
        {titleLines.map((line, index) => <text key={`title:${index}`} className="project-graph__interface-title" x={cardX + cardWidth / 2} y={lineY(index)} textAnchor="middle">{line}</text>)}
      </g>;
    })}
  </g>;
}

function VendorModuleContents({ modules, domain, accent }: { modules: SuperworkVendorModule[]; domain: { x: number; y: number; width: number; height: number }; accent: string }) {
  return <g className="project-graph__vendor-modules">
    {modules.map((module, index) => {
      const title = module.name;
      const tagWidth = (name: string) => Math.max(56, Math.min(128, measureTextWidth(name, GRAPH_LABEL_FONT_SIZE) + 16));
      const width = tagWidth(title), height = 18;
      const x = domain.x + 8 + modules.slice(0, index).reduce((sum, item) => sum + tagWidth(item.name) + 4, 0);
      const y = domain.y - height + 4;
      const cut = Math.min(8, width * .16, height * .3);
      const points = [
        [x + cut, y], [x + width - cut, y], [x + width, y + cut], [x + width, y + height - cut],
        [x + width - cut, y + height], [x + cut, y + height], [x, y + height - cut], [x, y + cut],
      ].map(([pointX, pointY]) => `${pointX},${pointY}`).join(" ");
      const hoverWindow = `${module.descriptionMarkdown}\n\n使用方式：\n${module.usageMarkdown}`;
      return <g key={`${module.name}:${module.path}`} className="project-graph__vendor-module-node" aria-label={`外部模块：${title}`} tabIndex={0} data-hover-window={hoverWindow}>
        <polygon points={points} style={{ fill: `${accent}20`, stroke: accent, strokeWidth: 1.4 }}/>
        <text className="project-graph__interface-title" x={x + width / 2} y={y + 12} textAnchor="middle">{title}</text>
      </g>;
    })}
  </g>;
}

function DomainContents({ node, offset, name, accent, vendorModules = [], onSelectDomain, onSelectInterface }: { node: ElkNode; offset: Point; name: string; accent: string; vendorModules?: SuperworkVendorModule[]; onSelectDomain?: () => void; onSelectInterface?: (interfaceId: string) => void }) {
  const x = offset.x + (node.x || 0), y = offset.y + (node.y || 0);
  const interfaces = (node.children || []).filter(child => child.id?.startsWith("interface:"));
  const titleWidth = measureTextWidth(name, 12);
  const badgeRadius = 7;
  const badgeGap = 5;
  const titleAndBadgeWidth = titleWidth + badgeGap + badgeRadius * 2;
  const titleStartX = x + ((node.width || 0) - titleAndBadgeWidth) / 2;
  const badgeCenterX = titleStartX + titleWidth + badgeGap + badgeRadius;
  return <g className="project-graph__domain-contents" onClick={event => { if (!onSelectDomain) return; event.stopPropagation(); onSelectDomain(); }}>
    <InterfaceContents nodes={interfaces} offset={{ x, y }} accent={accent} onSelectInterface={onSelectInterface}/>
    <VendorModuleContents modules={vendorModules} domain={{ x, y, width: node.width || 0, height: node.height || 0 }} accent={accent}/>
    <g className={onSelectDomain ? "project-graph__selectable" : undefined} role={onSelectDomain ? "button" : undefined} tabIndex={onSelectDomain ? 0 : undefined} aria-label={onSelectDomain ? `选择 Domain：${name}` : undefined} onClick={onSelectDomain} onKeyDown={event => { if (!onSelectDomain || (event.key !== "Enter" && event.key !== " ")) return; event.preventDefault(); event.stopPropagation(); onSelectDomain(); }}>
      <text className="project-graph__domain-title" x={titleStartX + titleWidth / 2} y={y + 17} textAnchor="middle" style={{ fill: accent }}>{name}</text>
      <g className="project-graph__domain-interface-count" aria-label={`${interfaces.length} 个 Interface`}>
        <circle cx={badgeCenterX} cy={y + 13} r={badgeRadius} style={{ stroke: accent }}/>
        <text x={badgeCenterX} y={y + 16} textAnchor="middle">{interfaces.length}</text>
      </g>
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

function layoutEdgeRefs(root: ElkNode, origin: Point = { x: 0, y: 0 }): Array<{ edge: ElkExtendedEdge; origin: Point }> {
  const nodeOrigin = { x: origin.x + (root.x || 0), y: origin.y + (root.y || 0) };
  return [
    ...(root.edges || []).map(edge => ({ edge, origin: nodeOrigin })),
    ...(root.children || []).flatMap(child => layoutEdgeRefs(child, nodeOrigin)),
  ];
}

function edgeRouteSections(ref: { edge: ElkExtendedEdge; origin: Point }): Point[][] {
  return (ref.edge.sections || []).map(section => [section.startPoint, ...(section.bendPoints || []), section.endPoint]
    .map(point => ({ x: point.x + ref.origin.x, y: point.y + ref.origin.y })));
}

function directionAfterPoint(points: Point[], point: Point): string | undefined {
  for (let index = 1; index < points.length; index += 1) {
    const start = points[index - 1], end = points[index];
    const horizontal = Math.abs(start.y - end.y) <= 0.01;
    const vertical = Math.abs(start.x - end.x) <= 0.01;
    const contains = horizontal
      ? Math.abs(point.y - start.y) <= 0.01 && point.x >= Math.min(start.x, end.x) - 0.01 && point.x <= Math.max(start.x, end.x) + 0.01
      : vertical && Math.abs(point.x - start.x) <= 0.01 && point.y >= Math.min(start.y, end.y) - 0.01 && point.y <= Math.max(start.y, end.y) + 0.01;
    if (!contains || (Math.abs(end.x - point.x) <= 0.01 && Math.abs(end.y - point.y) <= 0.01)) continue;
    return `${Math.sign(end.x - point.x)},${Math.sign(end.y - point.y)}`;
  }
  return undefined;
}

function routeFanoutJunctions(layout: ElkNode): Array<{ id: string; sourceId: string; point: Point }> {
  const groups = new Map<string, Point[][]>();
  for (const ref of layoutEdgeRefs(layout)) {
    const sourceId = ref.edge.sources?.[0], targetId = ref.edge.targets?.[0];
    if (!sourceId?.startsWith("interface:") || !targetId || ref.edge.id?.startsWith("interface-fanout-trunk:")) continue;
    const routes = edgeRouteSections(ref);
    if (routes.length) groups.set(sourceId, [...(groups.get(sourceId) || []), ...routes]);
  }

  const junctions: Array<{ id: string; sourceId: string; point: Point }> = [];
  for (const [sourceId, routes] of groups) {
    if (routes.length < 2) continue;
    for (let firstIndex = 0; firstIndex < routes.length; firstIndex += 1) {
      for (let secondIndex = firstIndex + 1; secondIndex < routes.length; secondIndex += 1) {
        const first = routes[firstIndex], second = routes[secondIndex];
        for (let firstIndex = 1; firstIndex < first.length; firstIndex += 1) {
          const a = first[firstIndex - 1], b = first[firstIndex];
          const horizontal = Math.abs(a.y - b.y) <= 0.01, vertical = Math.abs(a.x - b.x) <= 0.01;
          if (!horizontal && !vertical) continue;
          for (let secondIndex = 1; secondIndex < second.length; secondIndex += 1) {
            const c = second[secondIndex - 1], d = second[secondIndex];
            const sameHorizontal = horizontal && Math.abs(c.y - d.y) <= 0.01 && Math.abs(a.y - c.y) <= 0.01;
            const sameVertical = vertical && Math.abs(c.x - d.x) <= 0.01 && Math.abs(a.x - c.x) <= 0.01;
            if (!sameHorizontal && !sameVertical) continue;
            const low = sameHorizontal
              ? Math.max(Math.min(a.x, b.x), Math.min(c.x, d.x))
              : Math.max(Math.min(a.y, b.y), Math.min(c.y, d.y));
            const high = sameHorizontal
              ? Math.min(Math.max(a.x, b.x), Math.max(c.x, d.x))
              : Math.min(Math.max(a.y, b.y), Math.max(c.y, d.y));
            if (high - low < 2) continue;
            for (const value of [low, high]) {
              const point = sameHorizontal ? { x: value, y: a.y } : { x: a.x, y: value };
              const firstDirection = directionAfterPoint(first, point), secondDirection = directionAfterPoint(second, point);
              if (!firstDirection || !secondDirection || firstDirection === secondDirection) continue;
              if (Math.hypot(point.x - first[0].x, point.y - first[0].y) <= 1) continue;
              junctions.push({ id: `${sourceId}:${point.x}:${point.y}`, sourceId, point });
            }
          }
        }
      }
    }
  }
  return junctions.filter((junction, index) => junctions.findIndex(other => other.sourceId === junction.sourceId
    && Math.abs(other.point.x - junction.point.x) <= 0.01 && Math.abs(other.point.y - junction.point.y) <= 0.01) === index);
}

function directionToCenter(point: Point, rect: { x: number; y: number; width: number; height: number }): Point | undefined {
  const dx = rect.x + rect.width / 2 - point.x;
  const dy = rect.y + rect.height / 2 - point.y;
  const length = Math.hypot(dx, dy);
  return length > 0.01 ? { x: dx / length, y: dy / length } : undefined;
}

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
    const edgeToken = `${markerId}-${safeGraphId(edge.id || "edge")}-${index}`;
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
  if (nodeId.startsWith("interface-junction:")) {
    const interfaceId = nodeId.slice("interface-junction:".length);
    const owner = graph.interfaces.find(item => item.interfaceId === interfaceId)?.definitionDomainId;
    return owner ? domainAccent(graph, owner) : "#a95ab8";
  }
  if (nodeId.startsWith("external-provider-interface:")) {
    const externalEnvironmentId = decodeURIComponent(nodeId.slice("external-provider-interface:".length).split(":", 1)[0]);
    return environmentAccent(graph, externalEnvironmentId, true);
  }
  if (nodeId.startsWith("domain:")) return domainAccent(graph, nodeId.slice("domain:".length));
  if (nodeId.startsWith("interface:")) {
    const interfaceId = nodeId.slice("interface:".length);
    const owner = graph.interfaces.find(item => item.interfaceId === interfaceId)?.definitionDomainId;
    return owner ? domainAccent(graph, owner) : "#8290a0";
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
  const relations = projectEnvironmentRelations(graph);
  return <svg className="project-graph__svg" width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label="项目图：Environment 及其通信关系">
    {relations.map(relation => <EdgePaths key={relation.id} edge={findLayoutEdge(layout, relation.id)} markerId={markerId} className="project-graph__project-edge"
      colors={{ source: environmentAccent(graph, relation.sourceEnvironmentId, relation.sourceExternal), target: environmentAccent(graph, relation.targetEnvironmentId, relation.targetExternal) }}/>
    )}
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
  const interfaces = new Map(graph.interfaces.map(item => [item.interfaceId, item]));
  const internalEdges = graph.communications.filter(call => {
    if (call.interfaceOwnerExternalEnvironmentId || !call.definitionDomainId) return false;
    const caller = call.callerDomainId ? graph.domains.find(item => item.id === call.callerDomainId) : undefined;
    const definition = graph.domains.find(item => item.id === call.definitionDomainId);
    return Boolean(caller && definition && caller.id !== definition.id
      && caller.environmentId === environmentId && definition.environmentId === environmentId
      && interfaces.has(call.interfaceId));
  });
  const boundaryEdges = (layout.edges || []).filter(edge => edge.id?.startsWith("boundary-link:"));
  const routeJunctions = routeFanoutJunctions(layout);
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
      vendorModules={domain.vendorModules}
      onSelectDomain={onSelectDomain ? () => onSelectDomain(domain.id) : undefined}
      onSelectInterface={onSelectInterface}
    />)}
    {peerNodes.map(peer => <InterfaceContents
      key={`peer-interfaces:${peer.id}`}
      nodes={peer.children || []}
      offset={{ x: peer.x || 0, y: peer.y || 0 }}
      accent="#8290a0"
      onSelectInterface={(peer as GraphLayoutNode).superworkExternal ? undefined : onSelectInterface}
    />)}
    {routeJunctions.map(({ id, sourceId, point }) => <circle key={`route-junction:${id}`}
      className="project-graph__fanout-junction" aria-label="一对多连线分叉点"
      cx={point.x} cy={point.y} r={4.5}
      style={{ fill: graphNodeAccent(graph, sourceId), stroke: "#f3f6fa", strokeWidth: 1.75, vectorEffect: "non-scaling-stroke" }}/>
    )}
  </svg>;
}

export { ProjectDiagram, EnvironmentDiagram };
