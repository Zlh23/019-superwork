import type { ElkExtendedEdge, ElkNode } from "elkjs";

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
  const abC = cross(a, b, c), abD = cross(a, b, d);
  const cdA = cross(c, d, a), cdB = cross(c, d, b);
  return abC * abD < -0.01 && cdA * cdB < -0.01;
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

function routeEdges(edges: ElkExtendedEdge[], nodes: Map<string, PositionedNode>, allNodes: PositionedNode[], bounds: Rect, routed: Point[][], errors: string[]) {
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
    const sourceCenter = center(source), targetCenter = center(target);
    const start = boundary(source, targetCenter), end = boundary(target, sourceCenter);
    const obstacles = allNodes.filter(node => node !== item.source && node !== item.target).map(node => node.rect);
    const currentRoutes = sectionPoints(item.edge);
    const blocked = obstacles.map(expanded);
    const routeIsBlocked = currentRoutes.some(route => route.some((point, index) => index > 0 && !clearSegment(route[index - 1], point, blocked)));
    const routeCrossesAnother = currentRoutes.some(route => routeCrossingCost(route, routed) > 0);
    if (!routeIsBlocked && !routeCrossesAnother) {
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
export function refineEnvironmentGraphLayout(layout: ElkNode, errors: string[] = []): ElkNode {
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
    routeEdges([edge], routable, obstacles, { x: 0, y: 0, width: frame.width || 1, height: frame.height || 1 }, frameRoutes, errors);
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
  const boundaryRoutes: Point[][] = [];
  routeEdges(
    boundaryEdges,
    rootNodes,
    [...rootNodes.values()].filter(node => node.node.id?.startsWith("domain:") || node.node.id?.startsWith("interface:") || node.node.id?.startsWith("boundary-interface:")),
    { x: 0, y: 0, width: layout.width || 1, height: layout.height || 1 },
    boundaryRoutes,
    errors,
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
