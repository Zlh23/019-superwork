import type { ElkExtendedEdge, ElkNode } from "elkjs";

type Point = { x: number; y: number };
type RectNode = ElkNode & { x: number; y: number; width: number; height: number };
type DomainLayoutNode = RectNode & { superworkInterfaceBoxes?: Array<{ id: string; width: number; height: number }> };
type Relation = { edge: ElkExtendedEdge; source: RectNode; target: RectNode };
type Box = { x: number; y: number; width: number; height: number };
const FRAME_PADDING = { left: 16, right: 16, top: 42, bottom: 16 };

function center(node: RectNode): Point {
  return { x: node.x + node.width / 2, y: node.y + node.height / 2 };
}

function cross(a: Point, b: Point, c: Point) {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function segmentsCross(a: Point, b: Point, c: Point, d: Point) {
  const abC = cross(a, b, c), abD = cross(a, b, d);
  const cdA = cross(c, d, a), cdB = cross(c, d, b);
  return abC * abD < -0.01 && cdA * cdB < -0.01;
}

function relationPairs(frame: ElkNode, nodes: RectNode[]): Relation[] {
  const byId = new Map(nodes.map(node => [node.id, node]));
  return (frame.edges || []).flatMap(edge => {
    const source = byId.get(edge.sources?.[0] || ""), target = byId.get(edge.targets?.[0] || "");
    return source && target && source !== target ? [{ edge, source, target }] : [];
  });
}

function relationBox(relation: Relation, relations: Relation[]) {
  const outgoing = relations.filter(item => item.source === relation.source);
  const index = outgoing.indexOf(relation);
  let y = relation.source.y + 50;
  for (let previous = 0; previous < index; previous++) y += (outgoing[previous].edge.labels?.[0]?.height || 26) + 4;
  const label = relation.edge.labels?.[0];
  const width = Math.min(relation.source.width - 16, label?.width || 96);
  const height = label?.height || 26;
  return { x: center(relation.source).x - width / 2, y, width, height };
}

function domainInterfaceBoxes(node: RectNode, relations: Relation[]): Box[] {
  const outgoing = relations.filter(item => item.source === node);
  const boxes = outgoing.map(relation => relationBox(relation, relations));
  // Domain labels are rendered inside the frame; paths must not run beneath
  // the heading while entering or leaving an Interface card.
  boxes.push({ x: node.x + 8, y: node.y + 8, width: Math.max(1, node.width - 16), height: 24 });
  const metadata = node as DomainLayoutNode;
  const layouts = metadata.superworkInterfaceBoxes || [];
  let y = node.y + 50 + outgoing.reduce((total, relation) => total + (relation.edge.labels?.[0]?.height || 26) + 4, 0);
  for (const layout of layouts) {
    const width = Math.min(node.width - 16, layout.width);
    const height = layout.height;
    boxes.push({ x: center(node).x - width / 2, y, width, height });
    y += height + 3;
  }
  return boxes;
}

function definedInterfaceBox(node: RectNode, interfaceId: string, relations: Relation[]): Box | undefined {
  const metadata = node as DomainLayoutNode;
  const layoutIndex = metadata.superworkInterfaceBoxes?.findIndex(item => item.id === interfaceId) ?? -1;
  if (layoutIndex < 0) return undefined;
  const layouts = metadata.superworkInterfaceBoxes || [];
  const outgoing = relations.filter(item => item.source === node);
  let y = node.y + 50 + outgoing.reduce((total, relation) => total + (relation.edge.labels?.[0]?.height || 26) + 4, 0);
  for (let index = 0; index < layoutIndex; index++) y += layouts[index].height + 3;
  const layout = layouts[layoutIndex];
  const width = Math.min(node.width - 16, layout.width);
  return { x: center(node).x - width / 2, y, width, height: layout.height };
}

function boxBoundary(box: Box, toward: Point): Point {
  const origin = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const dx = toward.x - origin.x, dy = toward.y - origin.y;
  const scale = 1 / Math.max(Math.abs(dx) / (box.width / 2), Math.abs(dy) / (box.height / 2), 0.0001);
  return { x: origin.x + dx * scale, y: origin.y + dy * scale };
}

function relationBoxCenter(relation: Relation, relations: Relation[]): Point {
  const box = relationBox(relation, relations);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Start on the side of the internal caption box facing the target's center. */
function relationBoxPoint(relation: Relation, relations: Relation[]): Point {
  const box = relationBox(relation, relations);
  const origin = relationBoxCenter(relation, relations);
  const toward = center(relation.target);
  const dx = toward.x - origin.x, dy = toward.y - origin.y;
  const scale = 1 / Math.max(Math.abs(dx) / (box.width / 2), Math.abs(dy) / (box.height / 2), 0.0001);
  return { x: origin.x + dx * scale, y: origin.y + dy * scale };
}

function boundaryPoint(node: RectNode, toward: Point): Point {
  const origin = center(node);
  const dx = toward.x - origin.x, dy = toward.y - origin.y;
  const scale = 1 / Math.max(Math.abs(dx) / (node.width / 2), Math.abs(dy) / (node.height / 2), 0.0001);
  return { x: origin.x + dx * scale, y: origin.y + dy * scale };
}

function sameBox(a: Box, b: Box) {
  return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
}

function segmentClear(a: Point, b: Point, boxes: Box[]) {
  return boxes.every(box => {
    if (Math.abs(a.y - b.y) < .01) {
      if (a.y <= box.y || a.y >= box.y + box.height) return true;
      return Math.max(Math.min(a.x, b.x), box.x) >= Math.min(Math.max(a.x, b.x), box.x + box.width);
    }
    if (Math.abs(a.x - b.x) < .01) {
      if (a.x <= box.x || a.x >= box.x + box.width) return true;
      return Math.max(Math.min(a.y, b.y), box.y) >= Math.min(Math.max(a.y, b.y), box.y + box.height);
    }
    return false;
  });
}

function segmentConflictCost(a: Point, b: Point, routes: Point[][]) {
  let cost = 0;
  for (const route of routes) for (let index = 1; index < route.length; index++) {
    const c = route[index - 1], d = route[index];
    if (segmentsCross(a, b, c, d)) {
      cost += 12000;
      continue;
    }
    const horizontalA = Math.abs(a.y - b.y) < .01, horizontalB = Math.abs(c.y - d.y) < .01;
    if (horizontalA && horizontalB && Math.abs(a.y - c.y) < .01) {
      const overlap = Math.min(Math.max(a.x, b.x), Math.max(c.x, d.x)) - Math.max(Math.min(a.x, b.x), Math.min(c.x, d.x));
      if (overlap > 2) cost += 2400 + overlap * 8;
    } else if (!horizontalA && !horizontalB && Math.abs(a.x - c.x) < .01) {
      const overlap = Math.min(Math.max(a.y, b.y), Math.max(c.y, d.y)) - Math.max(Math.min(a.y, b.y), Math.min(c.y, d.y));
      if (overlap > 2) cost += 2400 + overlap * 8;
    }
  }
  return cost;
}

/** Route through clear orthogonal channels around Domain nodes, interface cards and existing links. */
function orthogonalRoute(start: Point, end: Point, obstacles: Box[], bounds: Box, routedLines: Point[][] = []): Point[] {
  const clearance = 2;
  const boxes = obstacles.map(box => ({ x: box.x - clearance, y: box.y - clearance, width: box.width + clearance * 2, height: box.height + clearance * 2 }));
  const linePoints = routedLines.flat();
  const xs = [...new Set([start.x, end.x, bounds.x, bounds.x + bounds.width, ...boxes.flatMap(box => [box.x, box.x + box.width]), ...linePoints.flatMap(point => [point.x - 4, point.x + 4])])].sort((a, b) => a - b);
  const ys = [...new Set([start.y, end.y, bounds.y, bounds.y + bounds.height, ...boxes.flatMap(box => [box.y, box.y + box.height]), ...linePoints.flatMap(point => [point.y - 4, point.y + 4])])].sort((a, b) => a - b);
  type Vertex = Point & { id: string };
  const vertices: Vertex[] = [];
  for (const x of xs) for (const y of ys) {
    const point = { x, y, id: `${x},${y}` };
    if ((x === start.x && y === start.y) || (x === end.x && y === end.y)
      || !boxes.some(box => point.x > box.x && point.x < box.x + box.width && point.y > box.y && point.y < box.y + box.height)) vertices.push(point);
  }
  const startVertex = vertices.find(vertex => vertex.x === start.x && vertex.y === start.y);
  const endVertex = vertices.find(vertex => vertex.x === end.x && vertex.y === end.y);
  if (!startVertex || !endVertex) return [start, end];
  const neighbors = new Map<string, Array<{ vertex: Vertex; direction: "H" | "V"; distance: number }>>();
  const rows = new Map<number, Vertex[]>(), columns = new Map<number, Vertex[]>();
  for (const vertex of vertices) {
    rows.set(vertex.y, [...(rows.get(vertex.y) || []), vertex]);
    columns.set(vertex.x, [...(columns.get(vertex.x) || []), vertex]);
  }
  for (const [coordinate, row] of rows) {
    row.sort((a, b) => a.x - b.x);
    for (let index = 1; index < row.length; index++) {
      const a = row[index - 1], b = row[index];
      if (!segmentClear(a, b, boxes)) continue;
      const distance = b.x - a.x;
      neighbors.set(a.id, [...(neighbors.get(a.id) || []), { vertex: b, direction: "H", distance }]);
      neighbors.set(b.id, [...(neighbors.get(b.id) || []), { vertex: a, direction: "H", distance }]);
    }
    void coordinate;
  }
  for (const column of columns.values()) {
    column.sort((a, b) => a.y - b.y);
    for (let index = 1; index < column.length; index++) {
      const a = column[index - 1], b = column[index];
      if (!segmentClear(a, b, boxes)) continue;
      const distance = b.y - a.y;
      neighbors.set(a.id, [...(neighbors.get(a.id) || []), { vertex: b, direction: "V", distance }]);
      neighbors.set(b.id, [...(neighbors.get(b.id) || []), { vertex: a, direction: "V", distance }]);
    }
  }
  type Search = { vertex: Vertex; direction: "H" | "V" | ""; cost: number; previous?: string };
  const keyOf = (vertex: Vertex, direction: Search["direction"]) => `${vertex.id}|${direction}`;
  const states = new Map<string, Search>([[keyOf(startVertex, ""), { vertex: startVertex, direction: "", cost: 0 }]]);
  const visited = new Set<string>();
  let destinationKey: string | undefined;
  while (true) {
    let bestKey: string | undefined, best: Search | undefined;
    for (const [key, state] of states) if (!visited.has(key) && (!best || state.cost < best.cost)) { bestKey = key; best = state; }
    if (!best || !bestKey) break;
    visited.add(bestKey);
    if (best.vertex === endVertex) { destinationKey = bestKey; break; }
    for (const neighbor of neighbors.get(best.vertex.id) || []) {
      const key = keyOf(neighbor.vertex, neighbor.direction);
      const cost = best.cost + neighbor.distance + (best.direction && best.direction !== neighbor.direction ? 18 : 0)
        + segmentConflictCost(best.vertex, neighbor.vertex, routedLines);
      if (!states.has(key) || cost < states.get(key)!.cost) states.set(key, { vertex: neighbor.vertex, direction: neighbor.direction, cost, previous: bestKey });
    }
  }
  if (!destinationKey) return [start, end];
  const route: Point[] = [];
  let key: string | undefined = destinationKey;
  while (key) {
    const current: Search = states.get(key)!;
    route.push({ x: current.vertex.x, y: current.vertex.y });
    key = current.previous;
  }
  route.reverse();
  return route.filter((point, index) => index === 0 || index === route.length - 1
    || Math.abs((point.x - route[index - 1].x) * (route[index + 1].y - point.y) - (point.y - route[index - 1].y) * (route[index + 1].x - point.x)) > .01);
}

export function routeGraphOrthogonally(start: Point, end: Point, obstacles: Box[], bounds: Box) {
  return orthogonalRoute(start, end, obstacles, bounds);
}

/**
 * Score links from their sender interface cards to target Domain boundaries, including
 * the other interface cards rendered inside the sender as routing obstacles.
 */
function fitFrameToDomains(root: ElkNode, frame: ElkNode, nodes: RectNode[]) {
  if (!nodes.length) return;
  const { left, right, top, bottom } = FRAME_PADDING;
  const minX = Math.min(...nodes.map(node => node.x));
  const minY = Math.min(...nodes.map(node => node.y));
  const maxX = Math.max(...nodes.map(node => node.x + node.width));
  const maxY = Math.max(...nodes.map(node => node.y + node.height));
  const offsetX = left - minX, offsetY = top - minY;
  for (const node of nodes) {
    node.x += offsetX;
    node.y += offsetY;
  }
  frame.width = maxX - minX + left + right;
  frame.height = maxY - minY + top + bottom;

  // Keep boundary ports attached to the newly fitted frame instead of leaving
  // them at the coordinates ELK chose for its oversized compound node.
  const ports = frame.ports || [];
  const west = ports.filter(port => port.layoutOptions?.["elk.port.side"] === "WEST");
  const east = ports.filter(port => port.layoutOptions?.["elk.port.side"] === "EAST");
  const connectedDomainY = new Map<string, number>();
  const domainPortGroups = new Map<string, Array<{ node: RectNode; port: NonNullable<ElkNode["ports"]>[number]; side: "WEST" | "EAST"; communicationId: string }>>();
  for (const edge of frame.edges || []) {
    if (!edge.id?.startsWith("communication-domain:")) continue;
    const communicationId = edge.id.slice("communication-domain:".length);
    const incoming = edge.sources?.[0]?.startsWith("port:") || false;
    const domainPortId = (incoming ? edge.targets?.[0] : edge.sources?.[0]) || "";
    const node = nodes.find(item => item.ports?.some(port => port.id === domainPortId));
    const port = node?.ports?.find(item => item.id === domainPortId);
    if (!node || !port) continue;
    const side = incoming ? "WEST" : "EAST";
    const key = `${node.id}:${side}`;
    const group = domainPortGroups.get(key) || [];
    group.push({ node, port, side, communicationId });
    domainPortGroups.set(key, group);
  }
  for (const group of domainPortGroups.values()) group.forEach(({ node, port, side, communicationId }, index) => {
    const offset = (index - (group.length - 1) / 2) * 12;
    port.x = side === "WEST" ? 0 : Math.max(0, node.width - 1);
    port.y = Math.max(14, Math.min((node.height || 28) - 14, (node.height || 28) / 2 + offset));
    connectedDomainY.set(communicationId, node.y + port.y);
  });
  const placePorts = (items: typeof ports, side: "WEST" | "EAST") => items.forEach((port, index) => {
    port.x = side === "WEST" ? 0 : frame.width;
    const targetY = connectedDomainY.get(port.id.slice("port:".length));
    port.y = targetY ?? (top + ((frame.height || 0) - top - bottom) * (index + 1) / (items.length + 1));
  });
  placePorts(west, "WEST");
  placePorts(east, "EAST");

  // Root-level tag edges terminate at Environment ports. Move their endpoints
  // with the ports and remove stale bends from the former, much taller frame.
  for (const edge of root.edges || []) {
    if (!edge.id?.startsWith("communication-tag:")) continue;
    const communicationId = edge.id.slice("communication-tag:".length);
    const port = ports.find(item => item.id === `port:${communicationId}`);
    const section = edge.sections?.[0];
    if (!port || !section) continue;
    const point = { x: frameXOf(frame) + (port.x || 0), y: frameYOf(frame) + (port.y || 0) };
    const isIncoming = edge.targets?.[0] === port.id;
    if (isIncoming) section.endPoint = point;
    else section.startPoint = point;
    section.bendPoints = [];
  }

  const frameX = frame.x || 0, frameY = frame.y || 0;
  const otherChildren = (root.children || []).filter(child => child !== frame && child.x !== undefined && child.y !== undefined);
  const maxRight = Math.max(frameX + frame.width, ...otherChildren.map(child => (child.x || 0) + (child.width || 0)));
  const maxBottom = Math.max(frameY + frame.height, ...otherChildren.map(child => (child.y || 0) + (child.height || 0)));
  root.width = maxRight + 12;
  root.height = maxBottom + 12;
}

function rectangleBoundary(node: RectNode, toward: Point): Point {
  const origin = center(node);
  const dx = toward.x - origin.x, dy = toward.y - origin.y;
  const scale = 1 / Math.max(Math.abs(dx) / (node.width / 2), Math.abs(dy) / (node.height / 2), 0.0001);
  return { x: origin.x + dx * scale, y: origin.y + dy * scale };
}

function hexagonBoundary(node: RectNode, toward: Point): Point {
  const cut = Math.min(12, node.width * .08);
  const vertices = [
    { x: node.x + cut, y: node.y }, { x: node.x + node.width - cut, y: node.y },
    { x: node.x + node.width, y: node.y + node.height / 2 },
    { x: node.x + node.width - cut, y: node.y + node.height },
    { x: node.x + cut, y: node.y + node.height }, { x: node.x, y: node.y + node.height / 2 },
  ];
  const origin = center(node), dx = toward.x - origin.x, dy = toward.y - origin.y;
  let closest: { x: number; y: number; t: number } | undefined;
  for (let index = 0; index < vertices.length; index++) {
    const a = vertices[index], b = vertices[(index + 1) % vertices.length];
    const sx = b.x - a.x, sy = b.y - a.y, denominator = dx * sy - dy * sx;
    if (Math.abs(denominator) < .0001) continue;
    const ax = a.x - origin.x, ay = a.y - origin.y;
    const t = (ax * sy - ay * sx) / denominator;
    const u = (ax * dy - ay * dx) / denominator;
    if (t >= 0 && u >= 0 && u <= 1 && (!closest || t < closest.t)) closest = { x: origin.x + dx * t, y: origin.y + dy * t, t };
  }
  return closest ? { x: closest.x, y: closest.y } : rectangleBoundary(node, toward);
}

/**
 * Collapse mutually reachable Domains into a shared rank before placing them.
 * This keeps bidirectional pairs side-by-side as one coherent layer instead
 * of letting a force simulation scatter them and create avoidable crossings.
 */
function placeDomainsByRelations(nodes: RectNode[], relations: Relation[]) {
  if (nodes.length < 2) return;
  const reach = new Map(nodes.map(node => [node.id, new Set([node.id]) as Set<string>]));
  for (const relation of relations) reach.get(relation.source.id)?.add(relation.target.id);
  for (const pivot of nodes) for (const node of nodes) {
    if (reach.get(node.id)?.has(pivot.id)) for (const target of reach.get(pivot.id) || []) reach.get(node.id)?.add(target);
  }

  const remaining = new Set(nodes.map(node => node.id));
  const components: RectNode[][] = [];
  while (remaining.size) {
    const first = remaining.values().next().value as string;
    const members = nodes.filter(node => remaining.has(node.id)
      && reach.get(first)?.has(node.id) && reach.get(node.id)?.has(first));
    members.forEach(node => remaining.delete(node.id));
    components.push(members);
  }
  const componentOf = new Map(components.flatMap((members, index) => members.map(node => [node.id, index] as const)));
  const ranks = components.map(() => 0);
  for (let pass = 0; pass < components.length; pass++) for (const relation of relations) {
    const from = componentOf.get(relation.source.id), to = componentOf.get(relation.target.id);
    if (from !== undefined && to !== undefined && from !== to) ranks[to] = Math.max(ranks[to], ranks[from] + 1);
  }

  const levels = [...new Set(ranks)].sort((a, b) => a - b);
  let x = 0;
  const xByRank = new Map<number, number>();
  for (const rank of levels) {
    xByRank.set(rank, x);
    const levelNodes = components.flatMap((members, index) => ranks[index] === rank ? members : []);
    x += Math.max(...levelNodes.map(node => node.width)) + 56;
  }
  for (const rank of levels) {
    const members = components.flatMap((group, index) => ranks[index] === rank ? group : []);
    members.sort((a, b) => {
      const incomingA = relations.filter(relation => relation.target === a).length;
      const incomingB = relations.filter(relation => relation.target === b).length;
      return incomingB - incomingA || String(a.id).localeCompare(String(b.id));
    });
    let y = 0;
    for (const node of members) {
      node.x = xByRank.get(rank) || 0;
      node.y = y;
      y += node.height + 24;
    }
  }
}

function routeBoundaryCommunications(root: ElkNode, frame: ElkNode, nodes: RectNode[], relations: Relation[]) {
  const frameX = 12, frameY = 12;
  frame.x = frameX;
  frame.y = frameY;
  const ports = frame.ports || [];
  const tags = (root.children || []).filter(node => node.id?.startsWith("tag:") && node.x !== undefined && node.y !== undefined) as RectNode[];
  const tagById = new Map(tags.map(tag => [tag.id, tag]));
  const connections = (root.edges || []).flatMap(edge => {
    if (!edge.id?.startsWith("communication-tag:")) return [];
    const communicationId = edge.id.slice("communication-tag:".length);
    const incoming = edge.targets?.[0] === `port:${communicationId}`;
    const port = ports.find(item => item.id === `port:${communicationId}`);
    const tag = tagById.get(`tag:${communicationId}`);
    const innerEdge = (frame.edges || []).find(item => item.id === `communication-domain:${communicationId}`);
    const domainPortId = innerEdge?.sources?.find(id => id.startsWith("domain-port:")) || innerEdge?.targets?.find(id => id.startsWith("domain-port:"));
    const domain = nodes.find(node => node.ports?.some(item => item.id === domainPortId));
    return port && tag && domain ? [{ edge, communicationId, incoming, port, tag, domain, interfaceId: (tag as RectNode & { superworkInterfaceId?: string }).superworkInterfaceId }] : [];
  });

  // Boundary Interface markers are a header overlay. They no longer sit beside
  // the Environment frame or enlarge its horizontal layout footprint.
  const titleWidth = frame.labels?.[0]?.width || 64;
  const rowStartX = frameX + 12;
  const rowEndX = frameX + (frame.width || 0) - titleWidth - 28;
  let cursorX = rowStartX, cursorY = frameY + 4, rowHeight = 0;
  let overlayBottom = cursorY;
  const ordered = [...connections].sort((a, b) => (a.port.y || 0) - (b.port.y || 0));
  for (const connection of ordered) {
    if (cursorX > rowStartX && cursorX + connection.tag.width > rowEndX) {
      cursorX = rowStartX;
      cursorY += rowHeight + 6;
      rowHeight = 0;
    }
    connection.tag.x = cursorX;
    connection.tag.y = cursorY;
    cursorX += connection.tag.width + 6;
    rowHeight = Math.max(rowHeight, connection.tag.height);
    overlayBottom = Math.max(overlayBottom, cursorY + connection.tag.height);
  }
  const contentTop = Math.max(FRAME_PADDING.top, overlayBottom - frameY + 8);
  const contentShiftY = contentTop - FRAME_PADDING.top;
  if (contentShiftY > 0) {
    for (const node of nodes) {
      node.y += contentShiftY;
      for (const port of node.ports || []) port.y = (port.y || 0) + contentShiftY;
    }
    for (const port of frame.ports || []) port.y = (port.y || 0) + contentShiftY;
    frame.height = (frame.height || 0) + contentShiftY;
  }
  const finalFrameX = frameX, finalFrameY = frameY;
  const globalDomains = nodes.map(node => ({
    node,
    rect: { x: finalFrameX + node.x, y: finalFrameY + node.y, width: node.width, height: node.height },
  }));
  const finalTags = (root.children || []).filter(node => node.id?.startsWith("tag:") && node.x !== undefined && node.y !== undefined) as RectNode[];
  const minBoundX = frameX - 12;
  const minBoundY = frameY - 12;
  const maxBoundX = frameX + (frame.width || 0) + 12;
  const maxBoundY = frameY + (frame.height || 0) + 12;
  const bounds = { x: minBoundX, y: minBoundY, width: maxBoundX - minBoundX, height: maxBoundY - minBoundY };
  const titleObstacle = { x: frameX + (frame.width || 0) - titleWidth - 14, y: frameY + 10, width: titleWidth, height: 18 };

  const routedLines: Point[][] = [];
  for (const relation of relations) {
    const section = relation.edge.sections?.[0];
    if (section) routedLines.push([section.startPoint, ...(section.bendPoints || []), section.endPoint]
      .map(point => ({ x: point.x + finalFrameX, y: point.y + finalFrameY })));
  }
  const orderedConnections = [...connections].sort((a, b) => (a.port.y || 0) - (b.port.y || 0));
  for (const connection of orderedConnections) {
    const tagCenter = center(connection.tag);
    const domainRect = globalDomains.find(item => item.node === connection.domain)!.rect;
    const interfaceBox = connection.interfaceId
      ? definedInterfaceBox(connection.domain, connection.interfaceId, relations)
      : undefined;
    const endpointRect = interfaceBox ? {
      x: finalFrameX + connection.domain.x + interfaceBox.x - connection.domain.x,
      y: finalFrameY + interfaceBox.y,
      width: interfaceBox.width,
      height: interfaceBox.height,
    } : domainRect;
    const endpointCenter = { x: endpointRect.x + endpointRect.width / 2, y: endpointRect.y + endpointRect.height / 2 };
    const domainCards = nodes.flatMap(node => domainInterfaceBoxes(node, relations).map(box => ({
      x: finalFrameX + node.x + box.x - node.x,
      y: finalFrameY + box.y,
      width: box.width,
      height: box.height,
    })));
    const route = orthogonalRoute(tagCenter, endpointCenter, [
      ...globalDomains.filter(item => item.node !== connection.domain).map(item => item.rect),
      ...domainCards.filter(box => !(box.x === endpointRect.x && box.y === endpointRect.y && box.width === endpointRect.width && box.height === endpointRect.height)),
      ...finalTags.filter(tag => tag !== connection.tag).map(tag => ({ x: tag.x, y: tag.y, width: tag.width, height: tag.height })),
      titleObstacle,
    ], bounds, routedLines);
    const firstToward = route[1] || endpointCenter;
    const lastToward = route[route.length - 2] || tagCenter;
    const tagStart = hexagonBoundary(connection.tag, firstToward);
    const domainEnd = interfaceBox
      ? boxBoundary({ ...interfaceBox, x: finalFrameX + connection.domain.x + interfaceBox.x - connection.domain.x, y: finalFrameY + interfaceBox.y }, lastToward)
      : rectangleBoundary(domainRect as RectNode, lastToward);
    const points = connection.incoming
      ? [tagStart, ...route.slice(1, -1), domainEnd]
      : [domainEnd, ...route.slice(1, -1).reverse(), tagStart];
    const section = connection.edge.sections?.[0];
    if (!section) continue;
    section.startPoint = points[0];
    section.endPoint = points[points.length - 1];
    section.bendPoints = points.slice(1, -1);
    routedLines.push(points);
  }
  root.width = frameX + (frame.width || 0) + 12;
  root.height = frameY + (frame.height || 0) + 12;
}

function frameXOf(frame: ElkNode) { return frame.x || 0; }
function frameYOf(frame: ElkNode) { return frame.y || 0; }

function routeLinks(relations: Relation[], frame: ElkNode, nodes: RectNode[]) {
  const routedLines: Point[][] = [];
  const orderedRelations = [...relations].sort((a, b) => {
    const length = (relation: Relation) => Math.hypot(center(relation.target).x - center(relation.source).x, center(relation.target).y - center(relation.source).y);
    return length(b) - length(a);
  });
  for (const relation of orderedRelations) {
    const section = relation.edge.sections?.[0];
    if (!section) continue;
    const sourceBoxCenter = relationBoxCenter(relation, relations);
    const start = relationBoxPoint(relation, relations);
    const interfaceId = (relation.edge as ElkExtendedEdge & { superworkInterfaceId?: string }).superworkInterfaceId;
    const targetBox = interfaceId ? definedInterfaceBox(relation.target, interfaceId, relations) : undefined;
    const end = targetBox ? boxBoundary(targetBox, sourceBoxCenter) : boundaryPoint(relation.target, sourceBoxCenter);
    const ownBox = relationBox(relation, relations);
    // Every small card inside every Domain is a real routing obstacle. The
    // active sender card is the only exception because the path starts on its
    // edge; other sender cards and cards in the destination Domain must stay
    // clear of the visible route as well.
    const interfaceBoxes = nodes.flatMap(node => domainInterfaceBoxes(node, relations)
      .filter(box => !(node === relation.source && sameBox(box, ownBox)) && !(node === relation.target && targetBox && sameBox(box, targetBox))));
    const otherDomains = nodes.filter(node => node !== relation.source && node !== relation.target)
      .map(node => ({ x: node.x, y: node.y, width: node.width, height: node.height }));
    const bounds = { x: 0, y: 0, width: frame.width || 1, height: frame.height || 1 };
    const route = orthogonalRoute(start, end, [...interfaceBoxes, ...otherDomains], bounds, routedLines);
    section.startPoint = route[0];
    section.endPoint = route[route.length - 1];
    section.bendPoints = route.slice(1, -1);
    routedLines.push(route);
  }
}

/** Refines ELK geometry with relation-based Domain placement and obstacle-aware routing. */
export function refineEnvironmentGraphLayout(layout: ElkNode): ElkNode {
  const frame = findFrame(layout);
  if (!frame) return layout;
  const nodes = (frame.children || []).filter((node): node is RectNode => node.id?.startsWith("domain:") && node.width !== undefined && node.height !== undefined && node.x !== undefined && node.y !== undefined);
  const relations = relationPairs(frame, nodes);
  placeDomainsByRelations(nodes, relations);
  fitFrameToDomains(layout, frame, nodes);
  routeLinks(relations, frame, nodes);
  routeBoundaryCommunications(layout, frame, nodes, relations);
  return layout;
}

/** @deprecated Kept as an alias for existing layout consumers. */
export const refineCrossingAwareForceLayout = refineEnvironmentGraphLayout;

function findFrame(node: ElkNode): ElkNode | undefined {
  if (node.id === "environment-frame") return node;
  for (const child of node.children || []) {
    const match = findFrame(child);
    if (match) return match;
  }
  return undefined;
}
