import type { ElkExtendedEdge, ElkNode } from "elkjs";
import { runElkLayout } from "./elkGraphLayout";

type Point = { x: number; y: number };
type Rect = Point & { width: number; height: number };
type PositionedNode = { node: ElkNode; rect: Rect; parent?: ElkNode };
type Direction = "H" | "V" | "";
type SearchState = { node: PositionedNode; direction: Direction; cost: number; previous?: string };

const CLEARANCE = 5;
const ROUTE_MARGIN = 28;
const TURN_COST = 14;
const CROSSING_COST = 12_000;

function childrenWithin(parent: ElkNode): Map<string, PositionedNode> {
  const result = new Map<string, PositionedNode>();
  const visit = (node: ElkNode, x: number, y: number) => {
    for (const child of node.children || []) {
      const childX = x + (child.x || 0);
      const childY = y + (child.y || 0);
      if (child.id && child.width !== undefined && child.height !== undefined) {
        result.set(child.id, { node: child, rect: { x: childX, y: childY, width: child.width, height: child.height }, parent: node });
      }
      visit(child, childX, childY);
    }
  };
  visit(parent, 0, 0);
  return result;
}

function center(rect: Rect): Point {
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
}

function boundary(rect: Rect, toward: Point): Point {
  const origin = center(rect);
  const dx = toward.x - origin.x;
  const dy = toward.y - origin.y;
  const scale = 1 / Math.max(Math.abs(dx) / Math.max(rect.width / 2, 0.5), Math.abs(dy) / Math.max(rect.height / 2, 0.5), 0.0001);
  return { x: origin.x + dx * scale, y: origin.y + dy * scale };
}

function liesOnBoundary(point: Point | undefined, rect: Rect): boolean {
  if (!point) return false;
  const epsilon = 1;
  const insideX = point.x >= rect.x - epsilon && point.x <= rect.x + rect.width + epsilon;
  const insideY = point.y >= rect.y - epsilon && point.y <= rect.y + rect.height + epsilon;
  return (insideX && (Math.abs(point.y - rect.y) <= epsilon || Math.abs(point.y - rect.y - rect.height) <= epsilon))
    || (insideY && (Math.abs(point.x - rect.x) <= epsilon || Math.abs(point.x - rect.x - rect.width) <= epsilon));
}

function childToContainerRoute(child: Rect, container: Rect): Point[] {
  const childCenter = center(child), containerCenter = center(container);
  const goRight = childCenter.x >= containerCenter.x;
  const start = { x: goRight ? child.x + child.width : child.x, y: childCenter.y };
  const end = { x: goRight ? container.x + container.width : container.x, y: childCenter.y };
  return [start, end];
}

function expanded(rect: Rect): Rect {
  return { x: rect.x - CLEARANCE, y: rect.y - CLEARANCE, width: rect.width + CLEARANCE * 2, height: rect.height + CLEARANCE * 2 };
}

function pointInside(point: Point, rect: Rect): boolean {
  return point.x > rect.x && point.x < rect.x + rect.width && point.y > rect.y && point.y < rect.y + rect.height;
}

function clearSegment(start: Point, end: Point, obstacles: Rect[]): boolean {
  if (Math.abs(start.y - end.y) < 0.01) {
    return obstacles.every(rect => start.y <= rect.y || start.y >= rect.y + rect.height
      || Math.max(Math.min(start.x, end.x), rect.x) >= Math.min(Math.max(start.x, end.x), rect.x + rect.width));
  }
  if (Math.abs(start.x - end.x) < 0.01) {
    return obstacles.every(rect => start.x <= rect.x || start.x >= rect.x + rect.width
      || Math.max(Math.min(start.y, end.y), rect.y) >= Math.min(Math.max(start.y, end.y), rect.y + rect.height));
  }
  return false;
}

function cross(a: Point, b: Point, c: Point): number {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function segmentsCross(a: Point, b: Point, c: Point, d: Point): boolean {
  const epsilon = 0.01;
  const equal = (left: Point, right: Point) => Math.abs(left.x - right.x) < epsilon && Math.abs(left.y - right.y) < epsilon;
  const between = (value: number, first: number, second: number) => value >= Math.min(first, second) - epsilon && value <= Math.max(first, second) + epsilon;
  const horizontalAB = Math.abs(a.y - b.y) < epsilon;
  const verticalAB = Math.abs(a.x - b.x) < epsilon;
  const horizontalCD = Math.abs(c.y - d.y) < epsilon;
  const verticalCD = Math.abs(c.x - d.x) < epsilon;
  if (horizontalAB && verticalCD) {
    const intersection = { x: c.x, y: a.y };
    if (!between(intersection.x, a.x, b.x) || !between(intersection.y, c.y, d.y)) return false;
    return !([a, b].some(point => equal(point, intersection)) && [c, d].some(point => equal(point, intersection)));
  }
  if (verticalAB && horizontalCD) return segmentsCross(c, d, a, b);
  if ((horizontalAB && horizontalCD && Math.abs(a.y - c.y) < epsilon)
    || (verticalAB && verticalCD && Math.abs(a.x - c.x) < epsilon)) return false;
  const abC = cross(a, b, c), abD = cross(a, b, d);
  const cdA = cross(c, d, a), cdB = cross(c, d, b);
  return abC * abD < -0.01 && cdA * cdB < -0.01;
}

export function edgeCrossingCount(graph: ElkNode): number {
  const routes: Point[][] = [];
  const visit = (node: ElkNode, origin: Point) => {
    for (const edge of node.edges || []) {
      for (const section of edge.sections || []) {
        routes.push([section.startPoint, ...(section.bendPoints || []), section.endPoint]
          .map(point => ({ x: point.x + origin.x, y: point.y + origin.y })));
      }
    }
    for (const child of node.children || []) visit(child, { x: origin.x + (child.x || 0), y: origin.y + (child.y || 0) });
  };
  visit(graph, { x: 0, y: 0 });
  let crossings = 0;
  for (let first = 0; first < routes.length; first += 1) {
    for (let second = first + 1; second < routes.length; second += 1) {
      let intersects = false;
      for (let a = 1; a < routes[first].length && !intersects; a += 1) {
        for (let b = 1; b < routes[second].length; b += 1) {
          if (segmentsCross(routes[first][a - 1], routes[first][a], routes[second][b - 1], routes[second][b])) {
            intersects = true;
            break;
          }
        }
      }
      if (intersects) crossings += 1;
    }
  }
  return crossings;
}

function interfaceConnections(layout: ElkNode) {
  const frame = findNodeById(layout, "environment-frame");
  if (!frame) return undefined;
  const direction = layout.layoutOptions?.["elk.direction"];
  const crossAxis: "x" | "y" = direction === "DOWN" || direction === "UP" ? "x" : "y";
  const nodes = childrenWithin(layout);
  const scores = new Map<string, number[]>();
  const collect = (edges: ElkExtendedEdge[] | undefined) => {
    for (const edge of edges || []) {
      const sourceId = edge.sources?.[0], targetId = edge.targets?.[0];
      if (!sourceId || !targetId) continue;
      const source = nodes.get(sourceId), target = nodes.get(targetId);
      if (!source || !target) continue;
      const sourceInterface = source.node.id?.startsWith("interface:") || source.node.id?.startsWith("boundary-interface:");
      const targetInterface = target.node.id?.startsWith("interface:") || target.node.id?.startsWith("boundary-interface:");
      const add = (interfaceNode: PositionedNode, neighbor: PositionedNode) => {
        if (!interfaceNode.parent?.id?.startsWith("domain:") || neighbor.parent === interfaceNode.parent) return;
        const centerPoint = center(neighbor.rect);
        const list = scores.get(interfaceNode.node.id!) || [];
        list.push(centerPoint[crossAxis]);
        scores.set(interfaceNode.node.id!, list);
      };
      if (sourceInterface && !targetInterface) add(source, target);
      if (targetInterface && !sourceInterface) add(target, source);
    }
  };
  collect(layout.edges);
  collect(frame.edges);
  return { frame, crossAxis, nodes, scores };
}

function interfaceAlignmentCost(layout: ElkNode): number {
  const connections = interfaceConnections(layout);
  if (!connections) return 0;
  const { frame, crossAxis, nodes, scores } = connections;
  let cost = 0;
  for (const domain of frame.children || []) for (const child of domain.children || []) {
    const id = child.id || "";
    const neighborPositions = scores.get(id);
    const position = nodes.get(id);
    if (!neighborPositions?.length || !position) continue;
    const target = neighborPositions.reduce((sum, value) => sum + value, 0) / neighborPositions.length;
    cost += Math.abs(center(position.rect)[crossAxis] - target);
  }
  return cost;
}

function interfaceOrderCandidate(layout: ElkNode): boolean {
  const connections = interfaceConnections(layout);
  if (!connections) return false;
  const { frame, scores } = connections;

  let changed = false;
  for (const domain of frame.children || []) {
    if (!domain.id?.startsWith("domain:")) continue;
    const children = domain.children || [];
    const connected = children.filter(child => scores.has(child.id || ""));
    if (connected.length < 2) continue;
    const slots = [...connected].sort((a, b) => (a.y || 0) - (b.y || 0));
    const ordered = [...connected].sort((a, b) => {
      const average = (node: ElkNode) => {
        const values = scores.get(node.id || "") || [];
        return values.reduce((sum, value) => sum + value, 0) / Math.max(1, values.length);
      };
      return average(a) - average(b);
    });
    if (ordered.every((node, index) => node === slots[index])) continue;
    const row = [...children].sort((a, b) => (a.y || 0) - (b.y || 0));
    const connectedIds = new Set(connected.map(child => child.id));
    const orderedBySlot = new Map(slots.map((slot, index) => [slot.id, ordered[index]]));
    const nextChildren = row.map(child => connectedIds.has(child.id)
      ? orderedBySlot.get(child.id) || child
      : child);
    // Keep unconnected Interfaces at their relative positions and preserve the
    // original spacing while accommodating cards of different heights.
    let y = row[0]?.y || 0;
    for (const child of nextChildren) {
      child.y = y;
      y += (child.height || 0) + 3;
    }
    domain.children = nextChildren;
    changed = true;
  }
  return changed;
}

function copyInterfaceOrder(target: ElkNode, source: ElkNode): void {
  const sourceNodes = childrenWithin(source);
  const targetNodes = childrenWithin(target);
  for (const sourceNode of sourceNodes.values()) {
    const id = sourceNode.node.id;
    if (!id?.startsWith("domain:") || !(sourceNode.node.children || []).length) continue;
    const targetDomain = targetNodes.get(id)?.node;
    if (!targetDomain) continue;
    const sourceOrder = [...(sourceNode.node.children || [])].sort((a, b) => (a.y || 0) - (b.y || 0));
    const targetSlots = [...(targetDomain.children || [])].sort((a, b) => (a.y || 0) - (b.y || 0));
    const slotPositions = targetSlots.map(child => child.y);
    const targetById = new Map((targetDomain.children || []).map(child => [child.id, child]));
    if (sourceOrder.length !== targetSlots.length || sourceOrder.some(child => !targetById.has(child.id))) continue;
    targetDomain.children = sourceOrder.map((child, index) => {
      const matching = targetById.get(child.id)!;
      matching.y = slotPositions[index];
      return matching;
    });
  }
}

function crossingCost(start: Point, end: Point, routes: Point[][]): number {
  let cost = 0;
  for (const route of routes) for (let index = 1; index < route.length; index += 1) {
    if (segmentsCross(start, end, route[index - 1], route[index])) cost += CROSSING_COST;
  }
  return cost;
}

function routeCrossingCost(route: Point[], routed: Point[][]): number {
  let cost = 0;
  for (let index = 1; index < route.length; index += 1) cost += crossingCost(route[index - 1], route[index], routed);
  return cost;
}

class MinHeap {
  private values: Array<{ key: string; score: number }> = [];

  get size() { return this.values.length; }

  push(value: { key: string; score: number }) {
    this.values.push(value);
    let index = this.values.length - 1;
    while (index > 0) {
      const parent = Math.floor((index - 1) / 2);
      if (this.values[parent].score <= value.score) break;
      this.values[index] = this.values[parent];
      index = parent;
    }
    this.values[index] = value;
  }

  pop() {
    const first = this.values[0];
    const last = this.values.pop();
    if (!first || !last || this.values.length === 0) return first;
    let index = 0;
    while (true) {
      const left = index * 2 + 1, right = left + 1;
      if (left >= this.values.length) break;
      const child = right < this.values.length && this.values[right].score < this.values[left].score ? right : left;
      if (this.values[child].score >= last.score) break;
      this.values[index] = this.values[child];
      index = child;
    }
    this.values[index] = last;
    return first;
  }
}

function simplify(points: Point[]): Point[] {
  return points.filter((point, index) => index === 0 || index === points.length - 1
    || Math.abs((point.x - points[index - 1].x) * (points[index + 1].y - point.y)
      - (point.y - points[index - 1].y) * (points[index + 1].x - point.x)) > 0.01);
}

function orthogonalRoute(start: Point, end: Point, obstacles: Rect[], bounds: Rect, routed: Point[][]): Point[] {
  const blocked = obstacles.map(expanded);
  const routedPoints = routed.flat();
  const xs = [...new Set([
    start.x, end.x, bounds.x, bounds.x + bounds.width,
    ...blocked.flatMap(rect => [rect.x, rect.x + rect.width]),
    ...routedPoints.flatMap(point => [point.x - CLEARANCE, point.x + CLEARANCE]),
  ])].sort((a, b) => a - b);
  const ys = [...new Set([
    start.y, end.y, bounds.y, bounds.y + bounds.height,
    ...blocked.flatMap(rect => [rect.y, rect.y + rect.height]),
    ...routedPoints.flatMap(point => [point.y - CLEARANCE, point.y + CLEARANCE]),
  ])].sort((a, b) => a - b);

  const vertices: PositionedNode[] = [];
  const vertexByPoint = new Map<string, PositionedNode>();
  const key = (point: Point) => `${point.x},${point.y}`;
  for (const x of xs) for (const y of ys) {
    const point = { x, y };
    if ((x === start.x && y === start.y) || (x === end.x && y === end.y) || !blocked.some(rect => pointInside(point, rect))) {
      const vertex = { node: { id: key(point) }, rect: { ...point, width: 0, height: 0 } };
      vertices.push(vertex);
      vertexByPoint.set(key(point), vertex);
    }
  }
  const startVertex = vertexByPoint.get(key(start)), endVertex = vertexByPoint.get(key(end));
  if (!startVertex || !endVertex) return [];

  const neighbors = new Map<string, Array<{ vertex: PositionedNode; direction: Exclude<Direction, "">; distance: number }>>();
  const rows = new Map<number, PositionedNode[]>(), columns = new Map<number, PositionedNode[]>();
  for (const vertex of vertices) {
    const { x, y } = vertex.rect;
    rows.set(y, [...(rows.get(y) || []), vertex]);
    columns.set(x, [...(columns.get(x) || []), vertex]);
  }
  const connect = (a: PositionedNode, b: PositionedNode, direction: Exclude<Direction, "">) => {
    if (!clearSegment(a.rect, b.rect, blocked)) return;
    const distance = Math.abs(a.rect.x - b.rect.x) + Math.abs(a.rect.y - b.rect.y);
    neighbors.set(a.node.id!, [...(neighbors.get(a.node.id!) || []), { vertex: b, direction, distance }]);
    neighbors.set(b.node.id!, [...(neighbors.get(b.node.id!) || []), { vertex: a, direction, distance }]);
  };
  for (const row of rows.values()) {
    row.sort((a, b) => a.rect.x - b.rect.x);
    for (let index = 1; index < row.length; index += 1) connect(row[index - 1], row[index], "H");
  }
  for (const column of columns.values()) {
    column.sort((a, b) => a.rect.y - b.rect.y);
    for (let index = 1; index < column.length; index += 1) connect(column[index - 1], column[index], "V");
  }

  const stateKey = (vertex: PositionedNode, direction: Direction) => `${vertex.node.id}|${direction}`;
  const states = new Map<string, SearchState>();
  const startKey = stateKey(startVertex, "");
  states.set(startKey, { node: startVertex, direction: "", cost: 0 });
  const pending = new MinHeap();
  pending.push({ key: startKey, score: Math.abs(end.x - start.x) + Math.abs(end.y - start.y) });
  const visited = new Set<string>();
  let destinationKey: string | undefined;

  while (pending.size) {
    const current = pending.pop();
    if (!current || visited.has(current.key)) continue;
    visited.add(current.key);
    const state: SearchState = states.get(current.key)!;
    if (state.node === endVertex) { destinationKey = current.key; break; }
    for (const neighbor of neighbors.get(state.node.node.id!) || []) {
      const nextKey = stateKey(neighbor.vertex, neighbor.direction);
      const startPoint = state.node.rect, endPoint = neighbor.vertex.rect;
      const cost = state.cost + neighbor.distance + (state.direction && state.direction !== neighbor.direction ? TURN_COST : 0)
        + crossingCost(startPoint, endPoint, routed);
      if (states.has(nextKey) && states.get(nextKey)!.cost <= cost) continue;
      states.set(nextKey, { node: neighbor.vertex, direction: neighbor.direction, cost, previous: current.key });
      pending.push({ key: nextKey, score: cost + Math.abs(end.x - endPoint.x) + Math.abs(end.y - endPoint.y) });
    }
  }

  if (!destinationKey) return [];
  const result: Point[] = [];
  let cursor: string | undefined = destinationKey;
  while (cursor) {
    const state: SearchState = states.get(cursor)!;
    result.push({ x: state.node.rect.x, y: state.node.rect.y });
    cursor = state.previous;
  }
  return simplify(result.reverse());
}

function routingBounds(bounds: Rect, nodes: PositionedNode[]): Rect {
  const right = Math.max(bounds.x + bounds.width, ...nodes.map(node => node.rect.x + node.rect.width));
  const bottom = Math.max(bounds.y + bounds.height, ...nodes.map(node => node.rect.y + node.rect.height));
  return { ...bounds, width: right + ROUTE_MARGIN - bounds.x, height: bottom + ROUTE_MARGIN - bounds.y };
}

function routeExtents(routes: Point[][]) {
  const points = routes.flat();
  return points.length ? points.reduce((extent, point) => ({
    left: Math.min(extent.left, point.x - CLEARANCE),
    top: Math.min(extent.top, point.y - CLEARANCE),
    right: Math.max(extent.right, point.x + CLEARANCE),
    bottom: Math.max(extent.bottom, point.y + CLEARANCE),
  }), { left: Infinity, top: Infinity, right: 0, bottom: 0 }) : { left: 0, top: 0, right: 0, bottom: 0 };
}

function shiftChildren(parent: ElkNode, offset: Point) {
  for (const child of parent.children || []) {
    child.x = (child.x || 0) + offset.x;
    child.y = (child.y || 0) + offset.y;
  }
}

function shiftEdges(edges: ElkExtendedEdge[] | undefined, offset: Point) {
  for (const edge of edges || []) {
    for (const section of edge.sections || []) {
      section.startPoint.x += offset.x;
      section.startPoint.y += offset.y;
      section.endPoint.x += offset.x;
      section.endPoint.y += offset.y;
      for (const point of section.bendPoints || []) {
        point.x += offset.x;
        point.y += offset.y;
      }
    }
    for (const label of edge.labels || []) {
      if (label.x !== undefined) label.x += offset.x;
      if (label.y !== undefined) label.y += offset.y;
    }
  }
}

function sectionPoints(edge: ElkExtendedEdge): Point[][] {
  return (edge.sections || []).map(section => [section.startPoint, ...(section.bendPoints || []), section.endPoint]);
}

function applyRoute(edge: ElkExtendedEdge, points: Point[]) {
  const section = edge.sections?.[0];
  if (!section || points.length < 2) return;
  section.startPoint = points[0];
  section.endPoint = points[points.length - 1];
  section.bendPoints = points.slice(1, -1);
}

function routeEdges(edges: ElkExtendedEdge[], nodes: Map<string, PositionedNode>, allNodes: PositionedNode[], bounds: Rect, routed: Point[][], errors: string[], forceReroute = false) {
  const edgesToRoute = edges.flatMap(edge => {
    const sourceId = edge.sources?.[0], targetId = edge.targets?.[0];
    const source = sourceId ? nodes.get(sourceId) : undefined;
    const target = targetId ? nodes.get(targetId) : undefined;
    return source && target && edge.sections?.length ? [{ edge, source, target }] : [];
  }).sort((a, b) => {
    const length = (edge: typeof a) => Math.hypot(center(edge.source.rect).x - center(edge.target.rect).x, center(edge.source.rect).y - center(edge.target.rect).y);
    return length(b) - length(a);
  });

  for (const item of edgesToRoute) {
    const source = item.source.rect, target = item.target.rect;
    if (item.source.parent?.id === item.target.node.id) {
      const route = childToContainerRoute(source, target);
      applyRoute(item.edge, route);
      routed.push(route);
      continue;
    }
    const sourceCenter = center(source), targetCenter = center(target);
    const start = boundary(source, targetCenter), end = boundary(target, sourceCenter);
    const endpointContainers = new Set([item.source.parent?.id, item.target.parent?.id]);
    const containsEndpoint = (container: Rect, endpoint: Rect) => {
      const point = center(endpoint);
      return point.x >= container.x && point.x <= container.x + container.width
        && point.y >= container.y && point.y <= container.y + container.height;
    };
    const obstacles = allNodes.filter(node => node !== item.source && node !== item.target
      && (!node.node.id || !endpointContainers.has(node.node.id))
      // A nested interface's containing Domain and Environment are ancestry,
      // not obstacles: the edge must be able to leave those frames to reach
      // the caller Domain in the other Environment.
      && !containsEndpoint(node.rect, source)
      && !containsEndpoint(node.rect, target)).map(node => node.rect);
    const currentRoutes = sectionPoints(item.edge);
    const blocked = obstacles.map(expanded);
    const currentStart = currentRoutes[0]?.[0];
    const currentEnd = currentRoutes.at(-1)?.at(-1);
    const endpointMoved = !liesOnBoundary(currentStart, source) || !liesOnBoundary(currentEnd, target);
    const routeIsBlocked = currentRoutes.some(route => route.some((point, index) => index > 0 && !clearSegment(route[index - 1], point, blocked)));
    const routeCrossesAnother = currentRoutes.some(route => routeCrossingCost(route, routed) > 0);
    if (!forceReroute && !endpointMoved && !routeIsBlocked && !routeCrossesAnother) {
      routed.push(...currentRoutes);
      continue;
    }
    const route = orthogonalRoute(start, end, obstacles, routingBounds(bounds, allNodes), routed);
    if (route.length < 2) {
      errors.push(`关系「${item.edge.id || "未命名"}」无法找到完全避开节点的路线，当前显示 ELK 生成的最佳可用路线。`);
      // Preserve the completed ELK route. The caller renders it with the rest
      // of the graph and surfaces this diagnostic as an overlay.
      routed.push(...currentRoutes);
      continue;
    }
    applyRoute(item.edge, route);
    routed.push(...sectionPoints(item.edge));
  }
}

function findNodeById(graph: ElkNode, id: string): ElkNode | undefined {
  if (graph.id === id) return graph;
  for (const child of graph.children || []) {
    const found = findNodeById(child, id);
    if (found) return found;
  }
  return undefined;
}

/** Refine ELK's environment layout using the actual Domain and Interface nodes in its graph. */
function refineEnvironmentGraphLayoutInPlace(layout: ElkNode, errors: string[] = [], forceReroute = false): ElkNode {
  const frame = findNodeById(layout, "environment-frame");
  if (!frame) return layout;

  const frameNodes = childrenWithin(frame);
  const domainNodes = [...frameNodes.values()].filter(item => item.node.id?.startsWith("domain:"));
  const interfaceNodes = [...frameNodes.values()].filter(item => item.node.id?.startsWith("interface:"));
  const byId = new Map(frameNodes);
  const frameRoutes: Point[][] = [];
  for (const edge of frame.edges || []) {
    const sourceId = edge.sources?.[0] || "";
    const targetId = edge.targets?.[0] || "";
    const sourceInterface = byId.get(sourceId);
    const targetInterface = byId.get(targetId);
    const sourceDomain = sourceInterface?.parent?.id?.startsWith("domain:") ? byId.get(sourceInterface.parent.id) : byId.get(sourceId);
    const targetDomain = targetInterface?.parent?.id?.startsWith("domain:") ? byId.get(targetInterface.parent.id) : byId.get(targetId);
    if (!sourceDomain || !targetDomain) continue;
    const sourceNode = sourceInterface || sourceDomain;
    const targetNode = targetInterface || targetDomain;
    const routable = new Map([[sourceId, sourceNode], [targetId, targetNode]]);
    const obstacles = [...domainNodes, ...interfaceNodes].filter(node => node !== sourceDomain && node !== targetDomain && node !== sourceInterface && node !== targetInterface);
    routeEdges([edge], routable, obstacles, { x: 0, y: 0, width: frame.width || 1, height: frame.height || 1 }, frameRoutes, errors, forceReroute);
  }
  const frameExtents = routeExtents(frameRoutes);
  const frameOffset = { x: Math.max(0, -frameExtents.left), y: Math.max(0, -frameExtents.top) };
  if (frameOffset.x || frameOffset.y) {
    shiftChildren(frame, frameOffset);
    shiftEdges(frame.edges, frameOffset);
  }
  const shiftedFrameExtents = routeExtents(frameRoutes);
  frame.width = Math.max((frame.width || 1) + frameOffset.x, shiftedFrameExtents.right);
  frame.height = Math.max((frame.height || 1) + frameOffset.y, shiftedFrameExtents.bottom);

  const rootNodes = childrenWithin(layout);
  const boundaryEdges = (layout.edges || []).filter(edge => edge.id?.startsWith("boundary-link:"));
  const frameOrigin = { x: frame.x || 0, y: frame.y || 0 };
  // Boundary routes live in the root graph while Domain-to-Domain routes live
  // inside the Environment frame. Convert the latter to root coordinates and
  // seed the router with them so an outside connection cannot cross a line
  // that was already routed inside the frame.
  const boundaryRoutes: Point[][] = (frame.edges || []).flatMap(edge => (edge.sections || []).map(section =>
    [section.startPoint, ...(section.bendPoints || []), section.endPoint]
      .map(point => ({ x: point.x + frameOrigin.x, y: point.y + frameOrigin.y }))));
  const domainTitleObstacles: PositionedNode[] = [...rootNodes.values()]
    .filter(node => node.node.id?.startsWith("domain:"))
    .map(node => ({
      node: { id: `domain-title-obstacle:${node.node.id}`, parent: node.parent } as ElkNode,
      rect: { x: node.rect.x, y: node.rect.y, width: node.rect.width, height: Math.min(22, node.rect.height) },
      parent: node.parent,
    }));
  routeEdges(
    boundaryEdges,
    rootNodes,
    [...rootNodes.values()].filter(node => node.node.id?.startsWith("domain:")
      || node.node.id?.startsWith("interface:")
      || node.node.id?.startsWith("boundary-interface:")
      || node.node.id?.startsWith("peer-environment:")
      || node.node.id?.startsWith("peer-external-environment:")).concat(domainTitleObstacles),
    { x: 0, y: 0, width: layout.width || 1, height: layout.height || 1 },
    boundaryRoutes,
    errors,
    forceReroute,
  );
  const boundaryExtents = routeExtents(boundaryRoutes);
  const rootOffset = { x: Math.max(0, -boundaryExtents.left), y: Math.max(0, -boundaryExtents.top) };
  if (rootOffset.x || rootOffset.y) {
    shiftChildren(layout, rootOffset);
    shiftEdges(layout.edges, rootOffset);
  }
  const shiftedBoundaryExtents = routeExtents(boundaryRoutes);
  layout.width = Math.max((layout.width || 1) + rootOffset.x, shiftedBoundaryExtents.right, (frame.x || 0) + (frame.width || 0));
  layout.height = Math.max((layout.height || 1) + rootOffset.y, shiftedBoundaryExtents.bottom, (frame.y || 0) + (frame.height || 0));
  return layout;
}

/** Refine an existing ELK result, used for the compact fallback layout. */
export function refineEnvironmentGraphLayout(layout: ElkNode, errors: string[] = []): ElkNode {
  return refineEnvironmentGraphLayoutInPlace(layout, errors);
}

/** Re-run ELK with a target-based Interface order so peer Environments move with their endpoints. */
export async function runOptimizedEnvironmentGraphLayout(input: ElkNode, errors: string[] = []): Promise<ElkNode> {
  const baseline = await runElkLayout(input);
  const baselineErrors: string[] = [];
  refineEnvironmentGraphLayoutInPlace(baseline, baselineErrors);

  const preferredOrder = structuredClone(baseline);
  if (!interfaceOrderCandidate(preferredOrder)) {
    errors.push(...baselineErrors);
    return baseline;
  }
  const orderedInput = structuredClone(input);
  copyInterfaceOrder(orderedInput, preferredOrder);

  const candidate = await runElkLayout(orderedInput);
  const candidateErrors: string[] = [];
  refineEnvironmentGraphLayoutInPlace(candidate, candidateErrors);
  const candidateCrossings = edgeCrossingCount(candidate);
  const baselineCrossings = edgeCrossingCount(baseline);
  const improves = candidateCrossings < baselineCrossings
    || (candidateCrossings === baselineCrossings && interfaceAlignmentCost(candidate) + 0.5 < interfaceAlignmentCost(baseline));
  if (candidateErrors.length <= baselineErrors.length && improves) {
    errors.push(...candidateErrors);
    return candidate;
  }
  errors.push(...baselineErrors);
  return baseline;
}
