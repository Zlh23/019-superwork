import type { ElkExtendedEdge, ElkNode } from "elkjs";
import { runElkLayout } from "./elkGraphLayout";

type Point = { x: number; y: number };
type Rect = Point & { width: number; height: number };
type PositionedNode = { node: ElkNode; rect: Rect; parent?: ElkNode };
type Direction = "H" | "V" | "";
type SearchState = { node: PositionedNode; direction: Direction; cost: number; previous?: string };

const CLEARANCE = 5;
const ROUTE_MARGIN = 28;
const FANOUT_CLEARANCE = 18;
const FANOUT_MIN_ENDPOINT_GAP = 28;
const FANOUT_ANCHOR_COST = 8;
const TURN_COST = 14;
const CROSSING_COST = 12_000;
const preferredEnvironmentInterfaceOrder = ["project-agent-conversation", "superwork-mcp-api"];

export function orderEnvironmentInterfaces<T extends { interfaceId: string }>(items: T[]): T[] {
  const priority = new Map(preferredEnvironmentInterfaceOrder.map((id, index) => [id, index]));
  return items.map((item, index) => ({ item, index }))
    .sort((left, right) => (priority.get(left.item.interfaceId) ?? Number.MAX_SAFE_INTEGER)
      - (priority.get(right.item.interfaceId) ?? Number.MAX_SAFE_INTEGER) || left.index - right.index)
    .map(({ item }) => item);
}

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

function orderPeerEnvironmentInterfaces(layout: ElkNode): boolean {
  let changed = false;
  for (const peer of childrenWithin(layout).values()) {
    if (!peer.node.id?.startsWith("peer-environment:") && !peer.node.id?.startsWith("peer-external-environment:")) continue;
    const children = peer.node.children || [];
    const preferred = preferredEnvironmentInterfaceOrder
      .map(id => children.find(child => child.id === `interface:${id}`))
      .filter((child): child is ElkNode => Boolean(child));
    if (preferred.length !== preferredEnvironmentInterfaceOrder.length) continue;

    const current = [...children].sort((a, b) => (a.y || 0) - (b.y || 0));
    const next = [...preferred, ...current.filter(child => !preferred.includes(child))];
    if (next.every((child, index) => child === current[index])) continue;

    const slots = current.map(child => child.y || 0);
    next.forEach((child, index) => { child.y = slots[index]; });
    peer.node.children = next;
    changed = true;
  }
  return changed;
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

type BoundaryPort = { point: Point; outside: Point; side: "left" | "right" | "top" | "bottom"; rank: number };

function boundaryPorts(rect: Rect, toward: Point): BoundaryPort[] {
  const origin = center(rect);
  const dx = toward.x - origin.x, dy = toward.y - origin.y;
  const preferred = Math.abs(dx) >= Math.abs(dy)
    ? (dx >= 0 ? "right" : "left")
    : (dy >= 0 ? "bottom" : "top");
  const sides: BoundaryPort["side"][] = [preferred,
    ...(["left", "right", "top", "bottom"] as const).filter(side => side !== preferred)];
  const offset = CLEARANCE + 1;
  const port = (side: BoundaryPort["side"], rank: number): BoundaryPort => {
    const point = side === "left" ? { x: rect.x, y: origin.y }
      : side === "right" ? { x: rect.x + rect.width, y: origin.y }
        : side === "top" ? { x: origin.x, y: rect.y }
          : { x: origin.x, y: rect.y + rect.height };
    const outside = side === "left" ? { x: point.x - offset, y: point.y }
      : side === "right" ? { x: point.x + offset, y: point.y }
        : side === "top" ? { x: point.x, y: point.y - offset }
          : { x: point.x, y: point.y + offset };
    return { point, outside, side, rank };
  };
  return sides.map(port);
}

function routeLength(route: Point[]): number {
  return route.slice(1).reduce((sum, point, index) =>
    sum + Math.abs(point.x - route[index].x) + Math.abs(point.y - route[index].y), 0);
}

/** Choose clear ports on both shapes before routing the connecting path. */
function orthogonalRouteBetweenNodes(
  source: Rect,
  target: Rect,
  obstacles: Rect[],
  bounds: Rect,
  routed: Point[][],
  guides: Rect[],
): Point[] {
  const sourceCenter = center(source), targetCenter = center(target);
  const sourcePorts = boundaryPorts(source, targetCenter);
  const targetPorts = boundaryPorts(target, sourceCenter);
  const blockedOther = obstacles.map(expanded);
  const blocked = [...obstacles, source, target];
  const clearSourcePorts = sourcePorts.filter(port => clearSegment(port.point, port.outside, blockedOther)).slice(0, 2);
  const clearTargetPorts = targetPorts.filter(port => clearSegment(port.point, port.outside, blockedOther)).slice(0, 2);
  let best: { route: Point[]; score: number } | undefined;
  for (const sourcePort of clearSourcePorts) {
    for (const targetPort of clearTargetPorts) {
      const interior = orthogonalRoute(sourcePort.outside, targetPort.outside, blocked, bounds, routed, guides);
      if (interior.length < 2) continue;
      const route = simplify([sourcePort.point, ...interior, targetPort.point]);
      const crossings = routeCrossingCost(route, routed);
      const score = routeLength(route)
        + Math.max(0, route.length - 2) * TURN_COST
        + crossings
        + (sourcePort.rank + targetPort.rank) * 2;
      if (!best || score < best.score) best = { route, score };
      // Port preference is deterministic, while avoiding a crossing is a hard
      // priority. Once the preferred available pair gives a clear route, do
      // not spend more work searching cosmetically shorter alternatives.
      if (crossings === 0) return route;
    }
  }
  return best?.route || [];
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
  const graphEdges = [...(layout.edges || []), ...(frame.edges || [])];
  const edgeAnchors = new Map<string, { start: Point; end: Point }>();
  const collectAnchors = (node: ElkNode, origin: Point) => {
    for (const edge of node.edges || []) {
      const section = edge.sections?.[0];
      if (!edge.id || !section) continue;
      edgeAnchors.set(edge.id, {
        start: { x: section.startPoint.x + origin.x, y: section.startPoint.y + origin.y },
        end: { x: section.endPoint.x + origin.x, y: section.endPoint.y + origin.y },
      });
    }
    for (const child of node.children || []) {
      collectAnchors(child, { x: origin.x + (child.x || 0), y: origin.y + (child.y || 0) });
    }
  };
  collectAnchors(layout, { x: 0, y: 0 });
  const fanoutTargets = new Map<string, string[]>();
  for (const edge of graphEdges) {
    const junctionId = edge.sources?.[0];
    const targetId = edge.targets?.[0];
    if (!junctionId?.startsWith("interface-junction:") || !targetId) continue;
    fanoutTargets.set(junctionId, [...(fanoutTargets.get(junctionId) || []), targetId]);
  }
  const scores = new Map<string, number[]>();
  const collect = (edges: ElkExtendedEdge[] | undefined) => {
    for (const edge of edges || []) {
      const sourceId = edge.sources?.[0], targetId = edge.targets?.[0];
      if (!sourceId || !targetId) continue;
      const source = nodes.get(sourceId), target = nodes.get(targetId);
      if (!source || !target) continue;
      if (edge.id?.startsWith("interface-fanout-trunk:") && targetId.startsWith("interface-junction:")) {
        for (const branchTargetId of fanoutTargets.get(targetId) || []) {
          const branchTarget = nodes.get(branchTargetId);
          const branchEdge = graphEdges.find(candidate => candidate.sources?.[0] === targetId && candidate.targets?.[0] === branchTargetId);
          const anchor = branchEdge?.id ? edgeAnchors.get(branchEdge.id)?.end : undefined;
          if (branchTarget) addConnectionScore(source, branchTarget, anchor?.[crossAxis]);
        }
        continue;
      }
      const sourceInterface = source.node.id?.startsWith("interface:") || source.node.id?.startsWith("boundary-interface:");
      const targetInterface = target.node.id?.startsWith("interface:") || target.node.id?.startsWith("boundary-interface:");
      const anchor = edge.id ? edgeAnchors.get(edge.id) : undefined;
      if (sourceInterface && !targetInterface) addConnectionScore(source, target, anchor?.end[crossAxis]);
      if (targetInterface && !sourceInterface) addConnectionScore(target, source, anchor?.start[crossAxis]);
    }
  };
  const addConnectionScore = (interfaceNode: PositionedNode, neighbor: PositionedNode, anchorPosition?: number) => {
    if (!interfaceNode.parent?.id?.startsWith("domain:") || neighbor.parent === interfaceNode.parent) return;
    const list = scores.get(interfaceNode.node.id!) || [];
    // The center of a shared target Domain gives every edge the same score.
    // Use the actual routed attachment point so multiple Interfaces targeting
    // one Domain can be ordered by the ports ELK assigned to those edges.
    list.push(anchorPosition ?? center(neighbor.rect)[crossAxis]);
    scores.set(interfaceNode.node.id!, list);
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
    const average = (node: ElkNode) => {
      const values = scores.get(node.id || "") || [];
      return values.reduce((sum, value) => sum + value, 0) / Math.max(1, values.length);
    };
    const ordered = [...connected].sort((a, b) => average(a) - average(b));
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
    const targetById = new Map((targetDomain.children || []).map(child => [child.id, child]));
    if (sourceOrder.length !== targetSlots.length || sourceOrder.some(child => !targetById.has(child.id))) continue;
    // ELK's layered crossing-minimizer is allowed to discard model order.
    // Apply the order to the completed layout instead of asking ELK to honor
    // an advisory order, then re-route every edge from its new real endpoint.
    // Reflow by actual card heights so wrapped labels never overlap.
    let y = targetSlots[0]?.y || 0;
    targetDomain.children = sourceOrder.map(child => {
      const matching = targetById.get(child.id)!;
      matching.y = y;
      y += (matching.height || 0) + 3;
      return matching;
    });
  }
}

function swapAdjacentInterfaceCards(layout: ElkNode, domainId: string, index: number): boolean {
  const domain = findNodeById(layout, domainId);
  if (!domain) return false;
  const row = [...(domain.children || [])].sort((a, b) => (a.y || 0) - (b.y || 0));
  if (index < 0 || index + 1 >= row.length) return false;
  [row[index], row[index + 1]] = [row[index + 1], row[index]];
  let y = row[0]?.y || 0;
  for (const child of row) {
    child.y = y;
    y += (child.height || 0) + 3;
  }
  domain.children = row;
  return true;
}

function interfaceSwapCandidates(layout: ElkNode): Array<{ domainId: string; index: number }> {
  const frame = findNodeById(layout, "environment-frame");
  if (!frame) return [];
  return (frame.children || []).flatMap(domain => {
    const cards = [...(domain.children || [])].sort((a, b) => (a.y || 0) - (b.y || 0));
    if (!domain.id?.startsWith("domain:") || cards.length < 2) return [];
    // Include unconnected cards too: they are routing obstacles and may need
    // to move out of the corridor used by connected Interfaces.
    return cards.slice(0, -1).map((_, index) => ({ domainId: domain.id!, index }));
  });
}

function betterLayout(
  crossings: number,
  errors: string[],
  alignment: number,
  bestCrossings: number,
  bestErrors: string[],
  bestAlignment: number,
): boolean {
  return errors.length <= bestErrors.length && (crossings < bestCrossings
    || (crossings === bestCrossings && alignment + 0.5 < bestAlignment));
}

/**
 * Interface order is a free layout variable. Start from the opposite-end port
 * order, then test adjacent card swaps against the crossing count of the
 * complete rerouted graph. A barycenter-only sort cannot resolve ties or
 * account for shared branches and unrelated routes that occupy the same lane.
 */
function optimizeInterfaceCardOrder(
  layout: ElkNode,
  layoutErrors: string[],
  initialCrossings: number,
  initialAlignment: number,
): { layout: ElkNode; errors: string[]; crossings: number; alignment: number } {
  let best = layout;
  let bestErrors = layoutErrors;
  let bestCrossings = initialCrossings;
  let bestAlignment = initialAlignment;

  const anchoredOrder = structuredClone(best);
  if (interfaceOrderCandidate(anchoredOrder)) {
    const candidate = structuredClone(best);
    copyInterfaceOrder(candidate, anchoredOrder);
    const candidateErrors: string[] = [];
    refineEnvironmentGraphLayoutInPlace(candidate, candidateErrors);
    const crossings = edgeCrossingCount(candidate);
    const alignment = interfaceAlignmentCost(candidate);
    if (betterLayout(crossings, candidateErrors, alignment, bestCrossings, bestErrors, bestAlignment)) {
      best = candidate;
      bestErrors = candidateErrors;
      bestCrossings = crossings;
      bestAlignment = alignment;
    }
  }

  const maxAcceptedSwaps = Math.min(2, interfaceSwapCandidates(best).length);
  for (let accepted = 0; accepted < maxAcceptedSwaps && bestCrossings > 0; accepted += 1) {
    let improved: ReturnType<typeof optimizeInterfaceCardOrder> | undefined;
    const swaps = interfaceSwapCandidates(best);
    // Repeatedly routing every possible swap is too expensive for a live
    // diagram. The anchor-order candidate already performs the global sort;
    // this bounded local pass checks a deterministic spread of neighboring
    // exchanges to resolve residual ties and lane conflicts.
    const step = Math.max(1, Math.ceil(swaps.length / 2));
    for (const swap of swaps.filter((_, index) => index % step === 0).slice(0, 2)) {
      const candidate = structuredClone(best);
      if (!swapAdjacentInterfaceCards(candidate, swap.domainId, swap.index)) continue;
      const candidateErrors: string[] = [];
      refineEnvironmentGraphLayoutInPlace(candidate, candidateErrors);
      const crossings = edgeCrossingCount(candidate);
      const alignment = interfaceAlignmentCost(candidate);
      if (!betterLayout(crossings, candidateErrors, alignment, bestCrossings, bestErrors, bestAlignment)) continue;
      if (!improved || betterLayout(crossings, candidateErrors, alignment,
        improved.crossings, improved.errors, improved.alignment)) {
        improved = { layout: candidate, errors: candidateErrors, crossings, alignment };
      }
    }
    if (!improved) break;
    best = improved.layout;
    bestErrors = improved.errors;
    bestCrossings = improved.crossings;
    bestAlignment = improved.alignment;
  }

  return { layout: best, errors: bestErrors, crossings: bestCrossings, alignment: bestAlignment };
}

function permutations<T>(items: T[]): T[][] {
  if (items.length < 2) return [items];
  return items.flatMap((item, index) => permutations([...items.slice(0, index), ...items.slice(index + 1)])
    .map(rest => [item, ...rest]));
}

/**
 * ELK's layer sweep does not necessarily find the best arrangement from one
 * input order. Domain model order is therefore a layout candidate, not a
 * semantic ordering. Search all orders for small environment graphs and a
 * bounded set of deterministic swaps for larger graphs.
 */
function environmentDomainOrders(frame: ElkNode): string[][] {
  const domains = (frame.children || []).filter(node => node.id?.startsWith("domain:"));
  const ids = domains.map(node => node.id!);
  if (ids.length <= 5) return permutations(ids);

  const candidates = new Map<string, string[]>();
  const add = (order: string[]) => candidates.set(order.join("\u0000"), order);
  add(ids);
  add([...ids].reverse());
  add([...ids].sort());
  for (let index = 0; index < ids.length - 1; index += 1) {
    const swapped = [...ids];
    [swapped[index], swapped[index + 1]] = [swapped[index + 1], swapped[index]];
    add(swapped);
  }
  return [...candidates.values()];
}

function withEnvironmentDomainOrder(input: ElkNode, order: string[]): ElkNode {
  const copy = structuredClone(input);
  const frame = findNodeById(copy, "environment-frame");
  if (!frame) return copy;
  const children = frame.children || [];
  const byId = new Map(children.flatMap(child => child.id ? [[child.id, child] as const] : []));
  frame.children = [
    ...order.map(id => byId.get(id)).filter((node): node is ElkNode => Boolean(node)),
    ...children.filter(child => !child.id?.startsWith("domain:")),
  ];
  return copy;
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

function routeContainerGuides(nodes: Map<string, PositionedNode>, ...endpoints: PositionedNode[]): Rect[] {
  const guides = new Map<string, Rect>();
  for (const endpoint of endpoints) {
    let parent = endpoint.parent;
    while (parent?.id) {
      const positioned = nodes.get(parent.id);
      if (positioned) guides.set(parent.id, positioned.rect);
      parent = positioned?.parent;
    }
  }
  return [...guides.values()];
}

function orthogonalRoute(start: Point, end: Point, obstacles: Rect[], bounds: Rect, routed: Point[][], guides: Rect[] = []): Point[] {
  const blocked = obstacles.map(expanded);
  const routedPoints = routed.flat();
  const xs = [...new Set([
    start.x, end.x, bounds.x, bounds.x + bounds.width,
    ...blocked.flatMap(rect => [rect.x, rect.x + rect.width]),
    // Containers are not obstacles, but their outside edges are useful lanes
    // when a route must leave the source Domain or Environment.
    ...guides.flatMap(rect => [rect.x - CLEARANCE, rect.x + rect.width + CLEARANCE]),
    ...routedPoints.flatMap(point => [point.x - CLEARANCE, point.x + CLEARANCE]),
  ])].sort((a, b) => a - b);
  const ys = [...new Set([
    start.y, end.y, bounds.y, bounds.y + bounds.height,
    ...blocked.flatMap(rect => [rect.y, rect.y + rect.height]),
    ...guides.flatMap(rect => [rect.y - CLEARANCE, rect.y + rect.height + CLEARANCE]),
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
  const guideNodes = new Map(allNodes.flatMap(node => node.node.id ? [[node.node.id, node] as const] : []));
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
    const containsEndpoint = (container: Rect, endpoint: Rect) => {
      const point = center(endpoint);
      return point.x >= container.x && point.x <= container.x + container.width
        && point.y >= container.y && point.y <= container.y + container.height;
    };
    const obstacles = allNodes.filter(node => node !== item.source && node !== item.target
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
    const route = orthogonalRouteBetweenNodes(source, target, obstacles, routingBounds(bounds, allNodes), routed,
      routeContainerGuides(guideNodes, item.source, item.target));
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

function median(values: number[]): number {
  const ordered = [...values].sort((left, right) => left - right);
  const middle = Math.floor(ordered.length / 2);
  return ordered.length % 2 ? ordered[middle] : (ordered[middle - 1] + ordered[middle]) / 2;
}

/**
 * Route a shared Interface as one orthogonal tree. Choosing a junction from
 * endpoint medians alone can put it behind one of its consumers; each edge
 * then routes independently and creates the visible detour the junction is
 * meant to remove. Score candidate junctions using the actual obstacle-aware
 * routes for the trunk and every branch instead.
 */
function positionInterfaceFanoutJunctions(layout: ElkNode, frame: ElkNode): void {
  const frameOrigin = { x: frame.x || 0, y: frame.y || 0 };
  const rootNodes = childrenWithin(layout);
  const frameEdges = frame.edges || [];
  const rootEdges = layout.edges || [];
  const allEdges = [...frameEdges, ...rootEdges];
  const existingRoutes: Point[][] = [
    ...rootEdges.filter(edge => !edge.id?.startsWith("interface-fanout-trunk:")
      && !edge.sources?.[0]?.startsWith("interface-junction:")
      && !edge.targets?.[0]?.startsWith("interface-junction:")).flatMap(sectionPoints),
    ...frameEdges.filter(edge => !edge.id?.startsWith("interface-fanout-trunk:")
      && !edge.sources?.[0]?.startsWith("interface-junction:")
      && !edge.targets?.[0]?.startsWith("interface-junction:")).flatMap(sectionPoints)
      .map(route => route.map(point => ({ x: point.x + frameOrigin.x, y: point.y + frameOrigin.y }))),
  ];
  const bounds = routingBounds({ x: 0, y: 0, width: layout.width || 1, height: layout.height || 1 }, [...rootNodes.values()]);

  for (const trunk of allEdges.filter(edge => edge.id?.startsWith("interface-fanout-trunk:"))) {
    const interfaceId = trunk.sources?.[0];
    const junctionId = trunk.targets?.[0];
    const junction = junctionId ? rootNodes.get(junctionId) : undefined;
    const source = interfaceId ? rootNodes.get(interfaceId) : undefined;
    if (!junction || !source || !junctionId) continue;
    const branches = allEdges.filter(edge => edge.sources?.[0] === junctionId);
    const endpoints = [source, ...branches.map(edge => edge.targets?.[0] ? rootNodes.get(edge.targets[0]) : undefined)]
      .filter((node): node is PositionedNode => Boolean(node));
    if (endpoints.length < 3) continue;
    const junctionHalfWidth = (junction.rect.width || 0) / 2;
    const junctionHalfHeight = (junction.rect.height || 0) / 2;
    const targetNodes = branches.map(edge => edge.targets?.[0] ? rootNodes.get(edge.targets[0]) : undefined)
      .filter((node): node is PositionedNode => Boolean(node));
    if (targetNodes.length !== branches.length) continue;
    const endpointCenters = endpoints.map(node => center(node.rect));
    const targetCenters = targetNodes.map(node => center(node.rect));
    const sourceCenter = center(source.rect);
    const targetMedian = {
      x: median(targetCenters.map(point => point.x)),
      y: median(targetCenters.map(point => point.y)),
    };
    const targetGap = (node: PositionedNode) => Math.hypot(
      Math.max(node.rect.x - source.rect.x - source.rect.width, source.rect.x - node.rect.x - node.rect.width, 0),
      Math.max(node.rect.y - source.rect.y - source.rect.height, source.rect.y - node.rect.y - node.rect.height, 0),
    );
    const nearestTargets = [...targetNodes].sort((left, right) => {
      return targetGap(left) - targetGap(right);
    });
    const nearestTarget = nearestTargets[0];
    const anchorPreference = nearestTargets.length > 1
      && targetGap(nearestTargets[1]) - targetGap(nearestTarget) > FANOUT_MIN_ENDPOINT_GAP * 2
      ? FANOUT_ANCHOR_COST : 0;
    const nearestCenter = center(nearestTarget.rect);
    const nearestDx = sourceCenter.x - nearestCenter.x, nearestDy = sourceCenter.y - nearestCenter.y;
    const branchAnchor = Math.abs(nearestDx) >= Math.abs(nearestDy)
      ? { x: nearestCenter.x + Math.sign(nearestDx || -1) * (nearestTarget.rect.width / 2 + FANOUT_MIN_ENDPOINT_GAP + junctionHalfWidth + 2), y: nearestCenter.y }
      : { x: nearestCenter.x, y: nearestCenter.y + Math.sign(nearestDy || -1) * (nearestTarget.rect.height / 2 + FANOUT_MIN_ENDPOINT_GAP + junctionHalfHeight + 2) };
    const current = center(junction.rect);

    // Candidate points follow the likely split corridor and nearby obstacle
    // corners. Keep the search compact; every candidate is evaluated by the
    // same router that will draw it.
    const obstacleNodes = [...rootNodes.values()].filter(node => node.node.id !== junctionId && node.node.id !== frame.id);
    const clamp = (value: number, axis: "x" | "y") => Math.max(
      axis === "x" ? junctionHalfWidth + CLEARANCE : junctionHalfHeight + CLEARANCE,
      Math.min((axis === "x" ? layout.width : layout.height) || Number.MAX_SAFE_INTEGER, value),
    );
    const candidatePoints = new Map<string, Point>();
    const addCandidate = (x: number, y: number) => {
      const point = { x: clamp(x, "x"), y: clamp(y, "y") };
      candidatePoints.set(`${point.x},${point.y}`, point);
    };
    const midpointX = (sourceCenter.x + targetMedian.x) / 2;
    const midpointY = (sourceCenter.y + targetMedian.y) / 2;
    addCandidate(midpointX, targetMedian.y);
    addCandidate(midpointX, sourceCenter.y);
    addCandidate(targetMedian.x, midpointY);
    addCandidate(targetMedian.x, sourceCenter.y);
    addCandidate(midpointX, midpointY);
    addCandidate(targetMedian.x, targetMedian.y);
    addCandidate(median(endpointCenters.map(point => point.x)), median(endpointCenters.map(point => point.y)));
    // The most legible split is commonly just before the first consumer's
    // nearest side, where the trunk can continue naturally and another branch
    // can peel away at the corner. Include those practical points explicitly.
    for (const target of targetNodes) {
      const targetCenter = center(target.rect);
      const dx = sourceCenter.x - targetCenter.x, dy = sourceCenter.y - targetCenter.y;
      if (Math.abs(dx) >= Math.abs(dy)) {
        const x = targetCenter.x + Math.sign(dx || -1) * (target.rect.width / 2 + FANOUT_MIN_ENDPOINT_GAP + junctionHalfWidth + 2);
        addCandidate(x, targetCenter.y);
        addCandidate(x, targetCenter.y + Math.sign(dy || 1) * Math.min(target.rect.height / 2, 24));
        addCandidate(x, sourceCenter.y);
      } else {
        const y = targetCenter.y + Math.sign(dy || -1) * (target.rect.height / 2 + FANOUT_MIN_ENDPOINT_GAP + junctionHalfHeight + 2);
        addCandidate(targetCenter.x, y);
        addCandidate(targetCenter.x + Math.sign(dx || 1) * Math.min(target.rect.width / 2, 32), y);
      }
    }
    // If a card blocks the direct split corridor, test the nearby outer corner
    // instead of sending the whole shared trunk around the card.
    for (const { rect: obstacle } of obstacleNodes) {
      const centerX = (obstacle.x + obstacle.width / 2), centerY = obstacle.y + obstacle.height / 2;
      if (centerX >= Math.min(sourceCenter.x, targetMedian.x) && centerX <= Math.max(sourceCenter.x, targetMedian.x)
        && centerY >= Math.min(sourceCenter.y, targetMedian.y) && centerY <= Math.max(sourceCenter.y, targetMedian.y)) {
        addCandidate(obstacle.x - FANOUT_CLEARANCE, Math.min(Math.max(targetMedian.y, obstacle.y - FANOUT_CLEARANCE), obstacle.y + obstacle.height + FANOUT_CLEARANCE));
        addCandidate(obstacle.x + obstacle.width + FANOUT_CLEARANCE, Math.min(Math.max(targetMedian.y, obstacle.y - FANOUT_CLEARANCE), obstacle.y + obstacle.height + FANOUT_CLEARANCE));
        addCandidate(branchAnchor.x, obstacle.y - FANOUT_CLEARANCE - junctionHalfHeight - 2);
        addCandidate(branchAnchor.x, obstacle.y + obstacle.height + FANOUT_CLEARANCE + junctionHalfHeight + 2);
        addCandidate(obstacle.x - FANOUT_CLEARANCE - junctionHalfWidth - 2, branchAnchor.y);
        addCandidate(obstacle.x + obstacle.width + FANOUT_CLEARANCE + junctionHalfWidth + 2, branchAnchor.y);
      }
    }

    const pathFor = (from: PositionedNode, to: PositionedNode, routed: Point[][]): Point[] => {
      const fromCenter = center(from.rect), toCenter = center(to.rect);
      const containsEndpoint = (container: Rect, endpoint: Rect) => {
        const point = center(endpoint);
        return point.x >= container.x && point.x <= container.x + container.width
          && point.y >= container.y && point.y <= container.y + container.height;
      };
      const obstacles = obstacleNodes.filter(node => node.rect !== from.rect && node.rect !== to.rect
        && !containsEndpoint(node.rect, from.rect) && !containsEndpoint(node.rect, to.rect)).map(node => node.rect);
      return orthogonalRoute(boundary(from.rect, toCenter), boundary(to.rect, fromCenter),
        obstacles, bounds, routed, routeContainerGuides(rootNodes, from, to));
    };
    const routeCost = (route: Point[]) => route.slice(1).reduce((sum, point, index) =>
      sum + Math.abs(point.x - route[index].x) + Math.abs(point.y - route[index].y), 0)
      + Math.max(0, route.length - 2) * TURN_COST;
    let best: { point: Point; routes: Map<ElkExtendedEdge, Point[]>; score: number } | undefined;
    for (const point of candidatePoints.values()) {
      const junctionRect = {
        x: point.x - junctionHalfWidth,
        y: point.y - junctionHalfHeight,
        width: junction.rect.width || 0,
        height: junction.rect.height || 0,
      };
      const overlapsNode = endpoints.some(endpoint => {
        const rect = endpoint.rect;
        return junctionRect.x < rect.x + rect.width + FANOUT_MIN_ENDPOINT_GAP
          && junctionRect.x + junctionRect.width > rect.x - FANOUT_MIN_ENDPOINT_GAP
          && junctionRect.y < rect.y + rect.height + FANOUT_MIN_ENDPOINT_GAP
          && junctionRect.y + junctionRect.height > rect.y - FANOUT_MIN_ENDPOINT_GAP;
      });
      const blockingNodes = obstacleNodes.filter(node => {
        const obstacle = node.rect;
        const safe = { x: obstacle.x - FANOUT_CLEARANCE, y: obstacle.y - FANOUT_CLEARANCE,
          width: obstacle.width + FANOUT_CLEARANCE * 2, height: obstacle.height + FANOUT_CLEARANCE * 2 };
        return junctionRect.x < safe.x + safe.width && junctionRect.x + junctionRect.width > safe.x
          && junctionRect.y < safe.y + safe.height && junctionRect.y + junctionRect.height > safe.y;
      });
      if (overlapsNode || blockingNodes.length) continue;

      const junctionNode: PositionedNode = { node: junction.node, rect: junctionRect };
      const routed = [...existingRoutes];
      const candidateRoutes = new Map<ElkExtendedEdge, Point[]>();
      const trunkRoute = pathFor(source, junctionNode, routed);
      if (trunkRoute.length < 2) continue;
      candidateRoutes.set(trunk, trunkRoute);
      routed.push(trunkRoute);
      let score = routeCost(trunkRoute);
      const orderedTargets = [...targetNodes].sort((a, b) =>
        Math.hypot(center(a.rect).x - point.x, center(a.rect).y - point.y)
        - Math.hypot(center(b.rect).x - point.x, center(b.rect).y - point.y));
      let valid = true;
      for (const target of orderedTargets) {
        const branch = branches.find(edge => edge.targets?.[0] === target.node.id);
        if (!branch) { valid = false; break; }
        const branchRoute = pathFor(junctionNode, target, routed);
        if (branchRoute.length < 2) { valid = false; break; }
        candidateRoutes.set(branch, branchRoute);
        score += routeCost(branchRoute);
        routed.push(branchRoute);
      }
      if (!valid) continue;
      // Route selection is greedy, but junction selection must compare the
      // complete candidate tree. A short tree that crosses an existing route
      // must lose to a slightly longer crossing-free tree.
      for (const route of candidateRoutes.values()) {
        score += routeCrossingCost(route, existingRoutes) * 2;
      }
      const candidateRouteList = [...candidateRoutes.values()];
      for (let first = 0; first < candidateRouteList.length; first += 1) {
        score += routeCrossingCost(candidateRouteList[first], candidateRouteList.slice(0, first)) * 2;
      }
      // A tiny tie-breaker keeps otherwise identical solutions stable.
      score += Math.hypot(point.x - current.x, point.y - current.y) * 0.001;
      // Favor splitting just before the nearest consumer. The trunk then has
      // an obvious continuation and the other consumers peel off there,
      // instead of letting a median place the junction in an unrelated gap.
      score += Math.hypot(point.x - branchAnchor.x, point.y - branchAnchor.y) * anchorPreference;
      if (!best || score < best.score) best = { point, routes: candidateRoutes, score };
    }
    if (!best) continue;
    junction.node.x = best.point.x - frameOrigin.x - junctionHalfWidth;
    junction.node.y = best.point.y - frameOrigin.y - junctionHalfHeight;
    const frameEdgesForTree = [trunk, ...branches].filter(edge => frameEdges.includes(edge));
    const rootEdgesForTree = [trunk, ...branches].filter(edge => rootEdges.includes(edge));
    frameEdgesForTree.forEach(edge => {
      const route = best!.routes.get(edge);
      if (route) applyRoute(edge, route.map(point => ({ x: point.x - frameOrigin.x, y: point.y - frameOrigin.y })));
    });
    rootEdgesForTree.forEach(edge => {
      const route = best!.routes.get(edge);
      if (route) applyRoute(edge, route);
    });
    existingRoutes.push(...best.routes.values());
    frame.width = Math.max(frame.width || 1, best.point.x - frameOrigin.x + junctionHalfWidth + FANOUT_CLEARANCE);
    frame.height = Math.max(frame.height || 1, best.point.y - frameOrigin.y + junctionHalfHeight + FANOUT_CLEARANCE);
  }
}

/** Refine ELK's environment layout using the actual Domain and Interface nodes in its graph. */
function refineEnvironmentGraphLayoutInPlace(layout: ElkNode, errors: string[] = [], forceReroute = false): ElkNode {
  const frame = findNodeById(layout, "environment-frame");
  if (!frame) return layout;

  positionInterfaceFanoutJunctions(layout, frame);

  const frameNodes = childrenWithin(frame);
  const domainNodes = [...frameNodes.values()].filter(item => item.node.id?.startsWith("domain:"));
  const interfaceNodes = [...frameNodes.values()].filter(item => item.node.id?.startsWith("interface:"));
  const byId = new Map(frameNodes);
  const frameRoutes: Point[][] = [];
  for (const edge of frame.edges || []) {
    const sourceId = edge.sources?.[0] || "";
    const targetId = edge.targets?.[0] || "";
    const routeSource = byId.get(sourceId), routeTarget = byId.get(targetId);
    if ((sourceId.startsWith("interface-junction:") || targetId.startsWith("interface-junction:")) && routeSource && routeTarget) {
      routeEdges([edge], byId, [...byId.values()], { x: 0, y: 0, width: frame.width || 1, height: frame.height || 1 }, frameRoutes, errors, forceReroute);
      continue;
    }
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
  const boundaryEdges = (layout.edges || []).filter(edge => edge.id?.startsWith("boundary-link:")
    || edge.id?.startsWith("interface-fanout-trunk:")
    || edge.sources?.[0]?.startsWith("interface-junction:")
    || edge.targets?.[0]?.startsWith("interface-junction:"));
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
  const allEdgeRoutes = [
    ...(layout.edges || []).flatMap(edge => sectionPoints(edge)),
    ...(frame.edges || []).flatMap(edge => sectionPoints(edge).map(route => route.map(point => ({ x: point.x + (frame.x || 0), y: point.y + (frame.y || 0) })))),
  ];
  const allEdgeExtents = routeExtents(allEdgeRoutes);
  layout.width = Math.max((layout.width || 1) + rootOffset.x, shiftedBoundaryExtents.right, (frame.x || 0) + (frame.width || 0));
  layout.height = Math.max((layout.height || 1) + rootOffset.y, shiftedBoundaryExtents.bottom, (frame.y || 0) + (frame.height || 0));
  layout.width = Math.max(layout.width, allEdgeExtents.right);
  layout.height = Math.max(layout.height, allEdgeExtents.bottom);
  return layout;
}

/** Refine an existing ELK result, used for the compact fallback layout. */
export function refineEnvironmentGraphLayout(layout: ElkNode, errors: string[] = []): ElkNode {
  return refineEnvironmentGraphLayoutInPlace(layout, errors);
}

/** Search model orders, then refine the best real layout and its shared routes. */
export async function runOptimizedEnvironmentGraphLayout(input: ElkNode, errors: string[] = []): Promise<ElkNode> {
  const first = await runElkLayout(input);
  orderPeerEnvironmentInterfaces(first);
  const firstErrors: string[] = [];
  refineEnvironmentGraphLayoutInPlace(first, firstErrors);
  let best = first;
  let bestErrors = firstErrors;
  let bestCrossings = edgeCrossingCount(first);
  let bestAlignment = interfaceAlignmentCost(first);
  if (bestCrossings === 0 && bestErrors.length === 0) return best;

  const frame = findNodeById(input, "environment-frame");
  if (!frame) {
    errors.push(...bestErrors);
    return best;
  }

  const rawCandidates: Array<{ layout: ElkNode; crossings: number; orderIndex: number }> = [];
  const orders = environmentDomainOrders(frame);
  for (let orderIndex = 0; orderIndex < orders.length; orderIndex += 1) {
    const order = orders[orderIndex];
    if (order.every((id, index) => id === (frame.children || []).filter(node => node.id?.startsWith("domain:"))[index]?.id)) continue;
    const candidate = await runElkLayout(withEnvironmentDomainOrder(input, order));
    orderPeerEnvironmentInterfaces(candidate);
    rawCandidates.push({ layout: candidate, crossings: edgeCrossingCount(candidate), orderIndex });
  }
  rawCandidates.sort((left, right) => left.crossings - right.crossings || left.orderIndex - right.orderIndex);

  // ELK's orthogonal route is the starting point for every candidate. Only
  // refine the few best model orders: the custom pass is more expensive and
  // can change route crossings, so the raw crossing count is a search filter,
  // not the final acceptance measure.
  const candidateLimit = Math.min(2, rawCandidates.length);
  for (const { layout: candidate, crossings: rawCrossings } of rawCandidates.slice(0, candidateLimit)) {
    if (rawCrossings > bestCrossings) continue;
    const candidateErrors: string[] = [];
    refineEnvironmentGraphLayoutInPlace(candidate, candidateErrors);
    const crossings = edgeCrossingCount(candidate);
    const alignment = interfaceAlignmentCost(candidate);
    const improves = candidateErrors.length <= bestErrors.length && (crossings < bestCrossings
      || (crossings === bestCrossings && alignment + 0.5 < bestAlignment));
    if (improves) {
      best = candidate;
      bestErrors = candidateErrors;
      bestCrossings = crossings;
      bestAlignment = alignment;
    }
    if (bestCrossings === 0 && bestErrors.length === 0) break;
  }

  if (bestCrossings > 0 || bestErrors.length > 0) {
    const optimizedInterfaces = optimizeInterfaceCardOrder(best, bestErrors, bestCrossings, bestAlignment);
    best = optimizedInterfaces.layout;
    bestErrors = optimizedInterfaces.errors;
    bestCrossings = optimizedInterfaces.crossings;
    bestAlignment = optimizedInterfaces.alignment;
  }

  // Interface order is independently optimized from actual edge attachment
  // positions (not just the destination Domain center). Try this only after
  // node-order search, and keep it only when a complete reroute improves the
  // same final-layout score without adding diagnostics.
  errors.push(...bestErrors);
  return best;
}
