import type { ElkExtendedEdge, ElkNode } from "elkjs";
import { runElkLayout } from "./elkGraphLayout";

type Point = { x: number; y: number };
type Rect = Point & { width: number; height: number };
type PositionedNode = { node: ElkNode; rect: Rect; parent?: ElkNode };
type Direction = "H" | "V" | "";
type SearchState = { node: PositionedNode; direction: Direction; cost: number; previous?: string };

const CLEARANCE = 5;
export const ENVIRONMENT_INTERFACE_CARD_GAP = 24;
const ROUTE_CLEARANCE_TARGET = CLEARANCE + 6;
const ROUTE_MARGIN = 28;
const FANOUT_CLEARANCE = 18;
const FANOUT_MIN_ENDPOINT_GAP = 8;
const FANOUT_ANCHOR_COST = 0.05;
const FANOUT_TURN_COST = 40;
const TARGET_PORT_SPACING = 12;
const TURN_COST = 14;
const CROSSING_COST = 12_000;

export function orderEnvironmentInterfaces<T extends { interfaceId: string }>(items: T[]): T[] {
  return [...items];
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
  const ports: BoundaryPort[] = [];
  let rank = 0;
  for (const side of sides) {
    const sideLength = side === "left" || side === "right" ? rect.height : rect.width;
    const maxOffset = Math.max(0, sideLength / 2 - offset);
    const offsets = side === preferred
      ? [0, ...Array.from({ length: Math.floor(maxOffset / TARGET_PORT_SPACING) }, (_, index) => (index + 1) * TARGET_PORT_SPACING)
        .flatMap(value => [-value, value]), ...(maxOffset > 0
          && Math.min(...Array.from({ length: Math.floor(maxOffset / TARGET_PORT_SPACING) }, (_, index) => (index + 1) * TARGET_PORT_SPACING)
            .flatMap(value => [Math.abs(maxOffset - value), Math.abs(maxOffset + value)]), maxOffset) >= TARGET_PORT_SPACING / 2
          ? [-maxOffset, maxOffset] : [])]
      : [0];
    for (const laneOffset of [...new Set(offsets)]) {
      const point = side === "left" ? { x: rect.x, y: origin.y + laneOffset }
        : side === "right" ? { x: rect.x + rect.width, y: origin.y + laneOffset }
          : side === "top" ? { x: origin.x + laneOffset, y: rect.y }
            : { x: origin.x + laneOffset, y: rect.y + rect.height };
      const outside = side === "left" ? { x: point.x - offset, y: point.y }
        : side === "right" ? { x: point.x + offset, y: point.y }
          : side === "top" ? { x: point.x, y: point.y - offset }
            : { x: point.x, y: point.y + offset };
      ports.push({ point, outside, side, rank: rank++ });
    }
  }
  return ports;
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
  searchAllPorts = false,
): Point[] {
  const sourceCenter = center(source), targetCenter = center(target);
  const sourcePorts = boundaryPorts(source, targetCenter);
  const targetPorts = boundaryPorts(target, sourceCenter);
  const blockedOther = obstacles.map(expanded);
  const blocked = [...obstacles, source, target];
  const availableSourcePorts = sourcePorts.filter(port => clearSegment(port.point, port.outside, blockedOther));
  const availableTargetPorts = targetPorts.filter(port => clearSegment(port.point, port.outside, blockedOther));
  const clearSourcePorts = searchAllPorts ? availableSourcePorts : availableSourcePorts.slice(0, 2);
  const clearTargetPorts = searchAllPorts ? availableTargetPorts : availableTargetPorts.slice(0, 5);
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
        + targetPortCrowdingCost(targetPort.point, target, routed)
        + (sourcePort.rank + targetPort.rank) * 2;
      if (!best || score < best.score) best = { route, score };
      // Shared routes search every clear port pair because a locally valid
      // endpoint can force the whole tree to detour around its nearest target.
      // Do not return the first collision-free side pair. Port enumeration is
      // a preference order, not a route-quality order: the first clear route
      // can add a needless elbow even when another nearby side pair is both
      // clear and shorter. Compare every inexpensive candidate before choosing.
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

function targetPortCrowdingCost(point: Point, target: Rect, routed: Point[][]): number {
  let cost = 0;
  for (const route of routed) {
    for (const endpoint of [route[0], route.at(-1)]) {
      if (!endpoint || !liesOnBoundary(endpoint, target)) continue;
      const distance = Math.hypot(point.x - endpoint.x, point.y - endpoint.y);
      cost += Math.max(0, TARGET_PORT_SPACING - distance) ** 2 * 80;
    }
  }
  return cost;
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
  if (Math.hypot(a.x - b.x, a.y - b.y) < epsilon || Math.hypot(c.x - d.x, c.y - d.y) < epsilon) return false;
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
  if (horizontalAB && horizontalCD && Math.abs(a.y - c.y) < epsilon) {
    return Math.min(Math.max(a.x, b.x), Math.max(c.x, d.x))
      - Math.max(Math.min(a.x, b.x), Math.min(c.x, d.x)) > epsilon;
  }
  if (verticalAB && verticalCD && Math.abs(a.x - c.x) < epsilon) {
    return Math.min(Math.max(a.y, b.y), Math.max(c.y, d.y))
      - Math.max(Math.min(a.y, b.y), Math.min(c.y, d.y)) > epsilon;
  }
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

/** Count routes that pass through a node unrelated to either endpoint.
 * Container nodes that own an endpoint are allowed: interface-to-domain edges
 * necessarily leave through their owning Domain surface. Sibling cards, peer
 * Environments and other Domains remain obstacles.
 */
export function edgeNodeIntersectionCount(graph: ElkNode): number {
  const nodes = childrenWithin(graph);
  const ancestors = new Map<string, Set<string>>();
  const routes: Array<{ source?: string; target?: string; points: Point[] }> = [];
  const collect = (node: ElkNode, origin: Point, parentIds: string[]) => {
    if (node.id) ancestors.set(node.id, new Set(parentIds));
    for (const edge of node.edges || []) for (const section of edge.sections || []) {
      routes.push({
        source: edge.sources?.[0],
        target: edge.targets?.[0],
        points: [section.startPoint, ...(section.bendPoints || []), section.endPoint]
          .map(point => ({ x: point.x + origin.x, y: point.y + origin.y })),
      });
    }
    for (const child of node.children || []) collect(child,
      { x: origin.x + (child.x || 0), y: origin.y + (child.y || 0) },
      node.id ? [...parentIds, node.id] : parentIds);
  };
  collect(graph, { x: 0, y: 0 }, []);

  const intersectsInterior = (start: Point, end: Point, rect: Rect) => {
    const epsilon = 0.5;
    if (Math.abs(start.y - end.y) < epsilon) {
      return start.y > rect.y + epsilon && start.y < rect.y + rect.height - epsilon
        && Math.max(Math.min(start.x, end.x), rect.x + epsilon)
          < Math.min(Math.max(start.x, end.x), rect.x + rect.width - epsilon);
    }
    if (Math.abs(start.x - end.x) < epsilon) {
      return start.x > rect.x + epsilon && start.x < rect.x + rect.width - epsilon
        && Math.max(Math.min(start.y, end.y), rect.y + epsilon)
          < Math.min(Math.max(start.y, end.y), rect.y + rect.height - epsilon);
    }
    // ELK and the custom router promise orthogonal routes. Fail closed if that
    // contract is broken so a diagonal cannot silently pass through a card.
    return true;
  };

  let intersections = 0;
  for (const route of routes) {
    const related = new Set([
      route.source,
      route.target,
      ...(route.source ? ancestors.get(route.source) || [] : []),
      ...(route.target ? ancestors.get(route.target) || [] : []),
      "environment-frame",
    ]);
    for (const node of nodes.values()) {
      if (!node.node.id || related.has(node.node.id)) continue;
      if (route.points.slice(1).some((point, index) => intersectsInterior(route.points[index], point, node.rect))) intersections += 1;
    }
  }
  return intersections;
}

function interfaceConnections(layout: ElkNode) {
  const frame = findNodeById(layout, "environment-frame");
  if (!frame) return undefined;
  // Interface cards are always stacked vertically, regardless of the outer
  // Environment graph direction. Sort by the actual vertical route anchors.
  const crossAxis = "y" as const;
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
    const parentId = interfaceNode.parent?.id || "";
    if (!isInterfaceContainerId(parentId) || neighbor.parent === interfaceNode.parent) return;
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
  const { crossAxis, nodes, scores } = connections;
  let cost = 0;
  for (const positioned of nodes.values()) {
    const child = positioned.node;
    if (!child.id?.startsWith("interface:") && !child.id?.startsWith("boundary-interface:")) continue;
    const id = child.id;
    const neighborPositions = scores.get(id);
    if (!neighborPositions?.length) continue;
    const target = neighborPositions.reduce((sum, value) => sum + value, 0) / neighborPositions.length;
    cost += Math.abs(center(positioned.rect)[crossAxis] - target);
  }
  return cost;
}

/** Put connected Interface cards in the order of their real routed target ports. */
function applyAnchorInterfaceOrder(layout: ElkNode): boolean {
  const connections = interfaceConnections(layout);
  if (!connections) return false;
  const { nodes, scores } = connections;
  let changed = false;
  for (const { node: container } of nodes.values()) {
    if (!isInterfaceContainerId(container.id || "")) continue;
    const row = [...(container.children || [])].sort((a, b) => (a.y || 0) - (b.y || 0));
    const connected = row.filter(child => scores.has(child.id || ""));
    if (connected.length < 2) continue;
    const averageAnchor = (node: ElkNode) => {
      const anchors = scores.get(node.id || "") || [];
      return anchors.reduce((sum, value) => sum + value, 0) / Math.max(1, anchors.length);
    };
    const sorted = [...connected].sort((a, b) => averageAnchor(a) - averageAnchor(b));
    if (sorted.every((node, index) => node === connected[index])) continue;
    const connectedIds = new Set(connected.map(node => node.id));
    const orderBySlot = new Map(connected.map((slot, index) => [slot.id, sorted[index]]));
    const next = row.map(node => connectedIds.has(node.id) ? orderBySlot.get(node.id) || node : node);
    let y = row[0]?.y || 0;
    for (const child of next) {
      child.y = y;
      y += (child.height || 0) + ENVIRONMENT_INTERFACE_CARD_GAP;
    }
    container.children = next;
    container.height = Math.max(container.height || 0, y - ENVIRONMENT_INTERFACE_CARD_GAP + 8);
    changed = true;
  }
  return changed;
}

function setInterfaceCardOrder(layout: ElkNode, domainId: string, order: string[]): boolean {
  const container = findNodeById(layout, domainId);
  if (!container) return false;
  const row = [...(container.children || [])].sort((a, b) => (a.y || 0) - (b.y || 0));
  if (row.length !== order.length || new Set(order).size !== row.length) return false;
  const byId = new Map(row.map(card => [card.id || "", card]));
  const next = order.map(id => byId.get(id));
  if (next.some(card => !card)) return false;
  let y = row[0]?.y || 0;
  for (const child of next as ElkNode[]) {
    child.y = y;
    y += (child.height || 0) + ENVIRONMENT_INTERFACE_CARD_GAP;
  }
  container.children = next as ElkNode[];
  container.height = Math.max(container.height || 0, y - ENVIRONMENT_INTERFACE_CARD_GAP + 8);
  return true;
}

function interfaceSwapCandidates(layout: ElkNode): Array<{ domainId: string; firstIndex: number; secondIndex: number }> {
  const connections = interfaceConnections(layout);
  if (!connections) return [];
  const connectedIds = new Set(connections.scores.keys());
  return [...childrenWithin(layout).values()].flatMap(({ node: container }) => {
    const cards = [...(container.children || [])].sort((a, b) => (a.y || 0) - (b.y || 0));
    if (!isInterfaceContainerId(container.id || "") || cards.length < 2) return [];
    return cards.flatMap((first, firstIndex) => cards.slice(firstIndex + 1)
      .map((second, offset) => ({ first, second, firstIndex, secondIndex: firstIndex + offset + 1 }))
      .filter(pair => connectedIds.has(pair.first.id || "") && connectedIds.has(pair.second.id || ""))
      .map(({ firstIndex: candidateFirst, secondIndex }) => ({
        domainId: container.id!, firstIndex: candidateFirst, secondIndex,
      })));
  });
}

function interfaceOrderCandidates(
  layout: ElkNode,
  exhaustiveCardLimit = 4,
): Array<{ domainId: string; order: string[]; alignment: number }> {
  const connections = interfaceConnections(layout);
  if (!connections) return [];
  const connectedIds = new Set(connections.scores.keys());
  const output: Array<{ domainId: string; order: string[]; alignment: number }> = [];
  const collectPermutations = (values: string[], prefix: string[] = [], rest = values): string[][] => {
    if (!rest.length) return [prefix];
    return rest.flatMap((value, index) => collectPermutations(
      values,
      [...prefix, value],
      [...rest.slice(0, index), ...rest.slice(index + 1)],
    ));
  };
  for (const { node: container } of childrenWithin(layout).values()) {
    const cards = [...(container.children || [])].sort((a, b) => (a.y || 0) - (b.y || 0));
    if (!isInterfaceContainerId(container.id || "")) continue;
    const connectedSlots = cards.flatMap((card, index) => connectedIds.has(card.id || "") ? [index] : []);
    if (connectedSlots.length < 2) continue;
    const currentOrder = cards.map(card => card.id || "");
    const connectedOrder = connectedSlots.map(index => currentOrder[index]);
    const orders = connectedOrder.length <= exhaustiveCardLimit
      ? collectPermutations(connectedOrder)
      : interfaceSwapCandidates(layout)
        .filter(candidate => candidate.domainId === container.id)
        .map(candidate => {
          const next = [...currentOrder];
          [next[candidate.firstIndex], next[candidate.secondIndex]] = [next[candidate.secondIndex], next[candidate.firstIndex]];
          return connectedSlots.map(index => next[index]);
        });
    for (const connectedCandidate of orders) {
      if (connectedCandidate.every((id, index) => id === connectedOrder[index])) continue;
      const order = [...currentOrder];
      connectedSlots.forEach((slot, index) => { order[slot] = connectedCandidate[index]; });
      const candidate = structuredClone(layout);
      if (!setInterfaceCardOrder(candidate, container.id!, order)) continue;
      output.push({ domainId: container.id!, order, alignment: interfaceAlignmentCost(candidate) });
    }
  }
  return output;
}

function isInterfaceContainerId(id: string): boolean {
  return id.startsWith("domain:") || id.startsWith("peer-environment:")
    || id.startsWith("peer-external-environment:");
}

/** Compare card order candidates only after rebuilding the complete route set. */
function optimizeInterfaceCardOrder(
  layout: ElkNode,
  layoutErrors: string[],
  hardBaseline: { crossings: number; nodeIntersections: number; errorCount: number; fanoutBends: number; fanoutReversalDistance: number },
  fallbackLayout: ElkNode,
  fallbackErrors: string[],
): { layout: ElkNode; errors: string[]; crossings: number; nodeIntersections: number } {
  let best = fallbackLayout;
  let bestErrors = fallbackErrors;
  let bestCrossings = hardBaseline.crossings;
  let bestNodeIntersections = hardBaseline.nodeIntersections;
  // Candidate ordering is only meaningful after rebuilding the complete route
  // set. Score every order against the complete reroute of the starting order.
  let bestScore = environmentRouteScore(layout);
  // First test a candidate ordered by actual routed target anchors, then
  // compare model-order permutations against the visible starting layout.
  const anchorOrdered = structuredClone(layout);
  if (applyAnchorInterfaceOrder(anchorOrdered)) {
    const candidateErrors: string[] = [];
    refineEnvironmentGraphLayoutInPlace(anchorOrdered, candidateErrors, true);
    const crossings = edgeCrossingCount(anchorOrdered);
    const nodeIntersections = edgeNodeIntersectionCount(anchorOrdered);
    const fanoutBends = fanoutBendCount(anchorOrdered);
    const fanoutReversalDistance = fanoutRouteReversalDistance(anchorOrdered);
    if (hasCompleteEdgeRoutes(anchorOrdered) && candidateErrors.length <= hardBaseline.errorCount
      && crossings <= hardBaseline.crossings && nodeIntersections <= hardBaseline.nodeIntersections
      && fanoutBends <= hardBaseline.fanoutBends
      && fanoutReversalDistance <= hardBaseline.fanoutReversalDistance) {
      const score = environmentRouteScore(anchorOrdered);
      if (score + 0.5 < bestScore) {
        best = anchorOrdered;
        bestErrors = candidateErrors;
        bestCrossings = crossings;
        bestNodeIntersections = nodeIntersections;
        bestScore = score;
      }
    }
  }

  // Evaluate non-adjacent exchanges too. In a multi-interface Domain the
  // useful exchange can be several rows apart, so limiting search to adjacent
  // cards silently rules out valid orders. Route only the strongest bounded
  // set after cheaply ranking every connected pair by endpoint alignment.
  let improved: ReturnType<typeof optimizeInterfaceCardOrder> | undefined;
  const searchSeeds = [layout];
  if (best !== layout) searchSeeds.push(best);
  const candidates = searchSeeds.flatMap(seed => interfaceOrderCandidates(seed).map(orderCandidate => ({ ...orderCandidate, seed })))
    .sort((a, b) => a.alignment - b.alignment);
  const uniqueCandidates = candidates.filter((candidate, index) => candidates.findIndex(item => item.domainId === candidate.domainId
    && item.order.join("\u0000") === candidate.order.join("\u0000")) === index);
  // Route scoring is expensive. Keep the best anchor-ranked order from each
  // container, then fully reroute only the three strongest containers. That
  // preserves a real search across local Domains and peer Environments while
  // avoiding dozens of complete graph reroutes for a single paint.
  const candidatesByContainer = new Map<string, typeof uniqueCandidates>();
  for (const candidate of uniqueCandidates) {
    const group = candidatesByContainer.get(candidate.domainId) || [];
    group.push(candidate);
    candidatesByContainer.set(candidate.domainId, group);
  }
  const selectedCandidates = [...candidatesByContainer.values()]
    .map(group => group.sort((a, b) => a.alignment - b.alignment)[0])
    .filter((candidate): candidate is (typeof uniqueCandidates)[number] => Boolean(candidate))
    .sort((a, b) => a.alignment - b.alignment)
    .slice(0, 3);
  for (const orderCandidate of selectedCandidates) {
    const candidate = structuredClone(orderCandidate.seed);
    if (!setInterfaceCardOrder(candidate, orderCandidate.domainId, orderCandidate.order)) continue;
    const candidateErrors: string[] = [];
    refineEnvironmentGraphLayoutInPlace(candidate, candidateErrors, true);
    const crossings = edgeCrossingCount(candidate);
    const nodeIntersections = edgeNodeIntersectionCount(candidate);
    const fanoutBends = fanoutBendCount(candidate);
    const fanoutReversalDistance = fanoutRouteReversalDistance(candidate);
    if (!hasCompleteEdgeRoutes(candidate) || candidateErrors.length > hardBaseline.errorCount
      || crossings > hardBaseline.crossings || nodeIntersections > hardBaseline.nodeIntersections
      || fanoutBends > hardBaseline.fanoutBends
      || fanoutReversalDistance > hardBaseline.fanoutReversalDistance) continue;
    const score = environmentRouteScore(candidate);
    if (score + 0.5 >= bestScore) continue;
    if (!improved || score + 0.5 < environmentRouteScore(improved.layout)) {
      improved = { layout: candidate, errors: candidateErrors, crossings, nodeIntersections };
      bestScore = score;
    }
  }
  if (improved) {
    best = improved.layout;
    bestErrors = improved.errors;
    bestCrossings = improved.crossings;
    bestNodeIntersections = improved.nodeIntersections;
  }

  return { layout: best, errors: bestErrors, crossings: bestCrossings, nodeIntersections: bestNodeIntersections };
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

function orthogonalRoute(
  start: Point,
  end: Point,
  obstacles: Rect[],
  bounds: Rect,
  routed: Point[][],
  guides: Rect[] = [],
  monotonicAxis?: "x" | "y",
): Point[] {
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
      if (monotonicAxis === "x" && neighbor.direction === "H"
        && (neighbor.vertex.rect.x - state.node.rect.x) * Math.sign(end.x - start.x || 1) < -0.01) continue;
      if (monotonicAxis === "y" && neighbor.direction === "V"
        && (neighbor.vertex.rect.y - state.node.rect.y) * Math.sign(end.y - start.y || 1) < -0.01) continue;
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

function hasCompleteEdgeRoutes(layout: ElkNode): boolean {
  let complete = true;
  const visit = (node: ElkNode) => {
    for (const edge of node.edges || []) {
      if (!edge.sources?.length || !edge.targets?.length) continue;
      if (!edge.sections?.length || edge.sections.some(section => {
        const points = [section.startPoint, ...(section.bendPoints || []), section.endPoint];
        return points.length < 2 || points.some(point => !Number.isFinite(point.x) || !Number.isFinite(point.y));
      })) complete = false;
    }
    for (const child of node.children || []) visit(child);
  };
  visit(layout);
  return complete;
}

/** ELK can place compound children beyond the root dimensions; keep every node and route in the SVG viewBox. */
function includeGraphContentInBounds(layout: ElkNode): ElkNode {
  let maxRight = 0, maxBottom = 0;
  for (const item of childrenWithin(layout).values()) {
    maxRight = Math.max(maxRight, item.rect.x + item.rect.width);
    maxBottom = Math.max(maxBottom, item.rect.y + item.rect.height);
  }
  const visit = (node: ElkNode, origin: Point) => {
    for (const edge of node.edges || []) for (const section of edge.sections || []) {
      for (const point of [section.startPoint, ...(section.bendPoints || []), section.endPoint]) {
        maxRight = Math.max(maxRight, point.x + origin.x);
        maxBottom = Math.max(maxBottom, point.y + origin.y);
      }
    }
    for (const child of node.children || []) visit(child, { x: origin.x + (child.x || 0), y: origin.y + (child.y || 0) });
  };
  visit(layout, { x: 0, y: 0 });
  layout.width = Math.max(layout.width || 0, maxRight + ROUTE_MARGIN);
  layout.height = Math.max(layout.height || 0, maxBottom + ROUTE_MARGIN);
  return layout;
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

function fanoutBendCount(layout: ElkNode): number {
  let bends = 0;
  const visit = (node: ElkNode) => {
    for (const edge of node.edges || []) {
      if (!edge.id?.startsWith("interface-fanout-trunk:")
        && !edge.sources?.[0]?.startsWith("interface-junction:")
        && !edge.targets?.[0]?.startsWith("interface-junction:")) continue;
      for (const route of sectionPoints(edge)) bends += routeBendCount(route);
    }
    for (const child of node.children || []) visit(child);
  };
  visit(layout);
  return bends;
}

function fanoutRouteReversalDistance(layout: ElkNode): number {
  let distance = 0;
  for (const { edge, origin } of graphEdgeRefs(layout)) {
    if (!edge.sources?.[0]?.startsWith("interface-junction:")
      || !edge.targets?.[0]?.startsWith("domain:")) continue;
    for (const section of edge.sections || []) {
      const points = [section.startPoint, ...(section.bendPoints || []), section.endPoint];
      for (let index = 1; index < points.length; index += 1) {
        const previousX = points[index - 1].x + origin.x;
        const nextX = points[index].x + origin.x;
        distance += Math.max(0, previousX - nextX);
      }
    }
  }
  return distance;
}

function graphEdgeRefs(layout: ElkNode): Array<{ edge: ElkExtendedEdge; origin: Point }> {
  const refs: Array<{ edge: ElkExtendedEdge; origin: Point }> = [];
  const visit = (node: ElkNode, origin: Point) => {
    for (const edge of node.edges || []) refs.push({ edge, origin });
    for (const child of node.children || []) visit(child,
      { x: origin.x + (child.x || 0), y: origin.y + (child.y || 0) });
  };
  visit(layout, { x: 0, y: 0 });
  return refs;
}

/**
 * Extend an existing straight trunk toward the receiver group before trying
 * general reroutes. This keeps the branch on the already-proven clear lane,
 * shortens the receiver stubs, and avoids asking the local router to invent a
 * new route around the whole Environment graph.
 */
function improveStraightFanoutLane(layout: ElkNode): ElkNode {
  const originalCrossings = edgeCrossingCount(layout);
  const originalNodeIntersections = edgeNodeIntersectionCount(layout);
  const originalBends = fanoutBendCount(layout);
  if (originalBends === 0) return layout;
  const originalLength = (graph: ElkNode) => {
    let length = 0;
    for (const { edge } of graphEdgeRefs(graph)) {
      if (!edge.id?.startsWith("interface-fanout-trunk:")
        && !edge.sources?.[0]?.startsWith("interface-junction:")
        && !edge.targets?.[0]?.startsWith("interface-junction:")) continue;
      for (const route of sectionPoints(edge)) {
        for (let index = 1; index < route.length; index += 1) {
          length += Math.abs(route[index].x - route[index - 1].x) + Math.abs(route[index].y - route[index - 1].y);
        }
      }
    }
    return length;
  };
  const baselineLength = originalLength(layout);
  let best = layout;
  let bestScore = originalBends * 10000 + baselineLength;
  const refs = graphEdgeRefs(layout);
  const rootNodes = childrenWithin(layout);

  for (const trunkRef of refs.filter(ref => ref.edge.id?.startsWith("interface-fanout-trunk:"))) {
    if (trunkRef.origin.x !== 0 || trunkRef.origin.y !== 0) continue;
    const trunk = trunkRef.edge;
    const junctionId = trunk.targets?.[0];
    const source = trunk.sources?.[0] ? rootNodes.get(trunk.sources[0]) : undefined;
    const junction = junctionId ? rootNodes.get(junctionId) : undefined;
    const branches = refs.filter(ref => ref.edge.sources?.[0] === junctionId);
    if (!source || !junction || branches.length < 2) continue;
    const targets = branches.map(ref => ref.edge.targets?.[0] ? rootNodes.get(ref.edge.targets[0]) : undefined);
    if (targets.some(target => !target)) continue;
    const targetNodes = targets as PositionedNode[];
    const sourceCenter = center(source.rect);
    const targetCenters = targetNodes.map(target => center(target.rect));
    const targetMedian = {
      x: median(targetCenters.map(point => point.x)),
      y: median(targetCenters.map(point => point.y)),
    };
    const horizontal = Math.abs(targetMedian.x - sourceCenter.x) >= Math.abs(targetMedian.y - sourceCenter.y);
    const direction = Math.sign(horizontal ? targetMedian.x - sourceCenter.x : targetMedian.y - sourceCenter.y) || 1;
    const trunkRoute = sectionPoints(trunk)[0];
    if (!trunkRoute || trunkRoute.length < 2) continue;
    const last = trunkRoute.at(-1)!;
    const previous = trunkRoute.at(-2)!;
    if (horizontal ? Math.abs(last.y - previous.y) > 0.5 : Math.abs(last.x - previous.x) > 0.5) continue;
    const ingress = horizontal
      ? (direction > 0 ? Math.min(...targetNodes.map(target => target.rect.x))
        : Math.max(...targetNodes.map(target => target.rect.x + target.rect.width)) )
      : (direction > 0 ? Math.min(...targetNodes.map(target => target.rect.y))
        : Math.max(...targetNodes.map(target => target.rect.y + target.rect.height)) );
    const half = horizontal ? junction.rect.width / 2 : junction.rect.height / 2;
    const desiredAxis = ingress - direction * (FANOUT_MIN_ENDPOINT_GAP + half + 2);
    const currentEdge = horizontal ? last.x : last.y;
    const desiredEdge = desiredAxis - direction * half;
    if ((desiredEdge - currentEdge) * direction <= 8) continue;
    const crossAxis = horizontal ? last.y : last.x;

    const clone = structuredClone(layout);
    const cloneJunction = findNodeById(clone, junctionId!);
    if (!cloneJunction) continue;
    if (horizontal) cloneJunction.x = desiredAxis - cloneJunction.width! / 2;
    else cloneJunction.y = desiredAxis - cloneJunction.height! / 2;
    const cloneRefs = graphEdgeRefs(clone);
    const cloneTrunk = cloneRefs.find(ref => ref.edge.id === trunk.id);
    if (!cloneTrunk) continue;
    const trunkPoints = sectionPoints(cloneTrunk.edge)[0];
    const trunkEnd = horizontal
      ? { x: desiredEdge, y: crossAxis }
      : { x: crossAxis, y: desiredEdge };
    const alignedTrunk = trunkPoints.map((point, index) => {
      const nearLane = horizontal ? Math.abs(point.y - crossAxis) <= 2 : Math.abs(point.x - crossAxis) <= 2;
      return index === trunkPoints.length - 1 ? trunkEnd
        : nearLane ? (horizontal ? { x: point.x, y: crossAxis } : { x: crossAxis, y: point.y }) : point;
    });
    applyRoute(cloneTrunk.edge, simplify(alignedTrunk));

    const cloneBranches = cloneRefs.filter(ref => ref.edge.sources?.[0] === junctionId);
    const startsAt = horizontal
      ? { x: desiredAxis + direction * half, y: crossAxis }
      : { x: crossAxis, y: desiredAxis + direction * half };
    const chooseBranches = (index: number): void => {
      if (index >= cloneBranches.length) {
        const crossings = edgeCrossingCount(clone);
        const nodeIntersections = edgeNodeIntersectionCount(clone);
        const bends = fanoutBendCount(clone);
        const length = originalLength(clone);
        if (crossings <= originalCrossings && nodeIntersections <= originalNodeIntersections
          && bends * 10000 + length < bestScore) {
          best = structuredClone(clone);
          bestScore = bends * 10000 + length;
        }
        return;
      }
      const branch = cloneBranches[index];
      const route = sectionPoints(branch.edge)[0];
      if (!route) return;
      const end = route.at(-1)!;
      const branchStart = { x: startsAt.x - branch.origin.x, y: startsAt.y - branch.origin.y };
      const elbows = horizontal
        ? [
          [branchStart, { x: end.x, y: branchStart.y }, end],
          [branchStart, { x: branchStart.x, y: end.y }, end],
        ]
        : [
          [branchStart, { x: branchStart.x, y: end.y }, end],
          [branchStart, { x: end.x, y: branchStart.y }, end],
        ];
      for (const points of elbows) {
        const previousRoute = sectionPoints(branch.edge)[0];
        applyRoute(branch.edge, simplify(points));
        chooseBranches(index + 1);
        if (previousRoute) applyRoute(branch.edge, previousRoute);
      }
    };
    chooseBranches(0);
  }
  return best;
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

function routeBendCount(route: Point[]): number {
  let previousDirection: "H" | "V" | undefined;
  let bends = 0;
  for (let index = 1; index < route.length; index += 1) {
    const previous = route[index - 1];
    const point = route[index];
    const dx = point.x - previous.x;
    const dy = point.y - previous.y;
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue;
    const direction = Math.abs(dx) >= Math.abs(dy) ? "H" : "V";
    if (previousDirection && direction !== previousDirection) bends += 1;
    previousDirection = direction;
  }
  return bends;
}

export type EnvironmentRouteMetrics = {
  routeBends: number;
  totalRouteLength: number;
  minimumInterfaceGap: number;
  minimumRouteClearance: number;
  clearancePenalty: number;
};

/** Metrics used to compare complete Environment layouts and to keep the
 * ordering search honest about visible detours and cramped routes. */
export function environmentRouteMetrics(graph: ElkNode): EnvironmentRouteMetrics {
  const refs = graphEdgeRefs(graph);
  const nodes = childrenWithin(graph);
  let routeBends = 0;
  let totalRouteLength = 0;
  let minimumInterfaceGap = Infinity;
  let minimumRouteClearance = Infinity;
  let clearancePenalty = 0;

  for (const { edge, origin } of refs) {
    for (const section of edge.sections || []) {
      const route = [section.startPoint, ...(section.bendPoints || []), section.endPoint]
        .map(point => ({ x: point.x + origin.x, y: point.y + origin.y }));
      routeBends += routeBendCount(route);
      for (let index = 1; index < route.length; index += 1) {
        totalRouteLength += Math.abs(route[index].x - route[index - 1].x) + Math.abs(route[index].y - route[index - 1].y);
      }

      const source = edge.sources?.[0] ? nodes.get(edge.sources[0]) : undefined;
      const target = edge.targets?.[0] ? nodes.get(edge.targets[0]) : undefined;
      const contains = (container: Rect, endpoint: Rect) => {
        const point = center(endpoint);
        return point.x >= container.x && point.x <= container.x + container.width
          && point.y >= container.y && point.y <= container.y + container.height;
      };
      const obstacles = [...nodes.values()].filter(node => node !== source && node !== target
        && !(source && contains(node.rect, source.rect)) && !(target && contains(node.rect, target.rect)));
      for (let index = 1; index < route.length; index += 1) {
        const a = route[index - 1], b = route[index];
        for (const obstacle of obstacles) {
          const rect = obstacle.rect;
          const dx = Math.abs(a.y - b.y) < 0.5
            ? Math.max(rect.x - Math.max(a.x, b.x), 0, Math.min(a.x, b.x) - (rect.x + rect.width))
            : Math.max(rect.x - Math.min(a.x, b.x), 0, Math.max(a.x, b.x) - (rect.x + rect.width));
          const dy = Math.abs(a.x - b.x) < 0.5
            ? Math.max(rect.y - Math.max(a.y, b.y), 0, Math.min(a.y, b.y) - (rect.y + rect.height))
            : Math.max(rect.y - Math.min(a.y, b.y), 0, Math.max(a.y, b.y) - (rect.y + rect.height));
          const clearance = Math.hypot(dx, dy);
          minimumRouteClearance = Math.min(minimumRouteClearance, clearance);
          clearancePenalty += Math.max(0, ROUTE_CLEARANCE_TARGET - clearance);
        }
      }
    }
  }

  for (const { node: container } of nodes.values()) {
    if (!isInterfaceContainerId(container.id || "")) continue;
    const cards = [...(container.children || [])].sort((a, b) => (a.y || 0) - (b.y || 0));
    for (let index = 1; index < cards.length; index += 1) {
      const gap = (cards[index].y || 0) - ((cards[index - 1].y || 0) + (cards[index - 1].height || 0));
      minimumInterfaceGap = Math.min(minimumInterfaceGap, gap);
      clearancePenalty += Math.max(0, ENVIRONMENT_INTERFACE_CARD_GAP - gap) * 20;
    }
  }
  return {
    routeBends,
    totalRouteLength,
    minimumInterfaceGap: Number.isFinite(minimumInterfaceGap) ? minimumInterfaceGap : Infinity,
    minimumRouteClearance: Number.isFinite(minimumRouteClearance) ? minimumRouteClearance : Infinity,
    clearancePenalty,
  };
}

export function environmentRouteScore(layout: ElkNode): number {
  const metrics = environmentRouteMetrics(layout);
  // Keep candidate-order scoring consistent with the orthogonal router: a
  // turn has a real but bounded cost, so a shorter, clearer route can outweigh
  // one extra bend instead of being rejected by an arbitrary 1000px penalty.
  return metrics.routeBends * TURN_COST + metrics.totalRouteLength + metrics.clearancePenalty * 5
    + interfaceAlignmentCost(layout) * 0.05;
}

/**
 * Route a shared Interface as one orthogonal tree. Choosing a junction from
 * endpoint medians alone can put it behind one of its consumers; each edge
 * then routes independently and creates the visible detour the junction is
 * meant to remove. Score candidate junctions using the actual obstacle-aware
 * routes for the trunk and every branch instead.
 */
function positionInterfaceFanoutJunctions(layout: ElkNode, frame: ElkNode): Set<ElkExtendedEdge> {
  const rootNodes = childrenWithin(layout);
  const frameOrigin = { x: frame.x || 0, y: frame.y || 0 };
  const frameEdges = frame.edges || [];
  const rootEdges = layout.edges || [];
  const allEdges = [...frameEdges, ...rootEdges];
  const routedFanoutEdges = new Set<ElkExtendedEdge>();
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
    const targetCenters = targetNodes.map(node => center(node.rect));
    const sourceCenter = center(source.rect);
    const targetMedian = {
      x: median(targetCenters.map(point => point.x)),
      y: median(targetCenters.map(point => point.y)),
    };
    // Place the split relative to the whole receiver cluster. Anchoring it to
    // the nearest receiver makes the trunk chase one card and leaves the other
    // branch to take a needless detour. For the common left-to-right flow,
    // split just before the cluster's shared ingress and at its median height.
    const flowX = targetMedian.x - sourceCenter.x;
    const flowY = targetMedian.y - sourceCenter.y;
    const horizontalFlow = Math.abs(flowX) >= Math.abs(flowY);
    const clusterIngress = horizontalFlow
      ? (flowX >= 0
        ? Math.min(...targetNodes.map(node => node.rect.x))
        : Math.max(...targetNodes.map(node => node.rect.x + node.rect.width)))
      : (flowY >= 0
        ? Math.min(...targetNodes.map(node => node.rect.y))
        : Math.max(...targetNodes.map(node => node.rect.y + node.rect.height)));
    const branchAnchor = horizontalFlow
      ? { x: clusterIngress - Math.sign(flowX || 1) * (FANOUT_MIN_ENDPOINT_GAP + junctionHalfWidth + 2), y: targetMedian.y }
      : { x: targetMedian.x, y: clusterIngress - Math.sign(flowY || 1) * (FANOUT_MIN_ENDPOINT_GAP + junctionHalfHeight + 2) };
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
    addCandidate(branchAnchor.x, branchAnchor.y);
    // Keep a left-to-right split on the provider's exit lane when that lane
    // reaches the receiver cluster safely. This turns the shared trunk into a
    // straight run and lets each receiver peel off with one elbow.
    if (horizontalFlow) addCandidate(branchAnchor.x, sourceCenter.y);
    else addCandidate(sourceCenter.x, branchAnchor.y);
    addCandidate(midpointX, targetMedian.y);
    addCandidate(midpointX, sourceCenter.y);
    addCandidate(targetMedian.x, midpointY);
    addCandidate(targetMedian.x, sourceCenter.y);
    addCandidate(midpointX, midpointY);
    addCandidate(targetMedian.x, targetMedian.y);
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
      const containsEndpoint = (container: Rect, endpoint: Rect) => {
        const point = center(endpoint);
        return point.x >= container.x && point.x <= container.x + container.width
          && point.y >= container.y && point.y <= container.y + container.height;
      };
      const obstacles = obstacleNodes.filter(node => node.rect !== from.rect && node.rect !== to.rect
        && !containsEndpoint(node.rect, from.rect) && !containsEndpoint(node.rect, to.rect)).map(node => node.rect);
      const fromCenter = center(from.rect), toCenter = center(to.rect);
      const startsAtJunction = from.node.id?.startsWith("interface-junction:");
      const endsAtJunction = to.node.id?.startsWith("interface-junction:");
      const start = startsAtJunction ? fromCenter : boundary(from.rect, toCenter);
      const targetPorts = endsAtJunction
        ? [{ point: toCenter, outside: toCenter, side: "left" as const, rank: 0 }]
        : boundaryPorts(to.rect, fromCenter).slice(0, 5);
      const guides = routeContainerGuides(rootNodes, from, to);
      let bestPath: Point[] = [];
      let bestScore = Number.POSITIVE_INFINITY;
      for (const targetPort of targetPorts) {
        if (!clearSegment(targetPort.point, targetPort.outside, obstacles.map(expanded))) continue;
        const end = targetPort.outside;
        const primaryAxis = layout.layoutOptions?.["elk.direction"] === "RIGHT" || layout.layoutOptions?.["elk.direction"] === "LEFT"
          ? "x"
          : layout.layoutOptions?.["elk.direction"] === "UP" || layout.layoutOptions?.["elk.direction"] === "DOWN"
            ? "y"
            : Math.abs(end.x - start.x) >= Math.abs(end.y - start.y) ? "x" : "y";
        const monotonic = orthogonalRoute(start, end, obstacles, bounds, routed, guides, primaryAxis);
        const interior = monotonic.length >= 2 ? monotonic : orthogonalRoute(start, end, obstacles, bounds, routed, guides);
        if (interior.length < 2) continue;
        const route = endsAtJunction ? interior : simplify([...interior, targetPort.point]);
        const score = route.slice(1).reduce((sum, point, index) =>
          sum + Math.abs(point.x - route[index].x) + Math.abs(point.y - route[index].y), 0)
          + routeBendCount(route) * FANOUT_TURN_COST
          + routeCrossingCost(route, routed)
          + (endsAtJunction ? 0 : targetPortCrowdingCost(targetPort.point, to.rect, routed))
          + targetPort.rank * 2;
        if (score < bestScore) { bestPath = route; bestScore = score; }
      }
      return bestPath;
    };
    const routeCost = (route: Point[]) => route.slice(1).reduce((sum, point, index) =>
      sum + Math.abs(point.x - route[index].x) + Math.abs(point.y - route[index].y), 0)
      + routeBendCount(route) * FANOUT_TURN_COST;
    let best: { point: Point; routes: Map<ElkExtendedEdge, Point[]>; score: number } | undefined;
    const preferredAnchor = `${targetMedian.x},${sourceCenter.y}`;
    const rankedCandidatePoints = [...candidatePoints.values()]
      .sort((left, right) => {
        if (`${left.x},${left.y}` === preferredAnchor) return -1;
        if (`${right.x},${right.y}` === preferredAnchor) return 1;
        const anchorDistance = (point: Point) => Math.hypot(point.x - branchAnchor.x, point.y - branchAnchor.y);
        return anchorDistance(left) - anchorDistance(right)
          || Math.hypot(left.x - current.x, left.y - current.y) - Math.hypot(right.x - current.x, right.y - current.y);
      })
      .slice(0, 12);
    for (const point of rankedCandidatePoints) {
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
      // Prefer a split beside the nearest consumer's ingress corner. The
      // complete routed tree can still choose another point when that corner
      // would add an obstacle detour or cross an existing relation.
      score += Math.hypot(point.x - branchAnchor.x, point.y - branchAnchor.y) * FANOUT_ANCHOR_COST;
      if (!best || score < best.score) best = { point, routes: candidateRoutes, score };
    }
    if (!best) continue;
    const junctionOffset = frame.children?.includes(junction.node) ? frameOrigin : { x: 0, y: 0 };
    junction.node.x = best.point.x - junctionOffset.x - junctionHalfWidth;
    junction.node.y = best.point.y - junctionOffset.y - junctionHalfHeight;
    const treeEdges = [trunk, ...branches];
    treeEdges.forEach(edge => routedFanoutEdges.add(edge));
    treeEdges.forEach(edge => {
      const route = best!.routes.get(edge);
      if (route) applyRoute(edge, frameEdges.includes(edge)
        ? route.map(point => ({ x: point.x - frameOrigin.x, y: point.y - frameOrigin.y }))
        : route);
    });
    existingRoutes.push(...best.routes.values());
  }
  return routedFanoutEdges;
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
  const boundaryEdges = (layout.edges || []).filter(edge => edge.id?.startsWith("boundary-link:")
    || edge.id?.startsWith("interface-fanout-trunk:")
    || edge.sources?.[0]?.startsWith("interface-junction:")
    || edge.targets?.[0]?.startsWith("interface-junction:"));
  const isFanoutEdge = (edge: ElkExtendedEdge) => edge.id?.startsWith("interface-fanout-trunk:")
    || edge.sources?.[0]?.startsWith("interface-junction:")
    || edge.targets?.[0]?.startsWith("interface-junction:");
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
    boundaryEdges.filter(edge => !isFanoutEdge(edge)),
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
  const routedFanoutEdges = positionInterfaceFanoutJunctions(layout, frame);
  boundaryRoutes.push(...[...routedFanoutEdges].flatMap(edge => sectionPoints(edge)));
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
export function refineEnvironmentGraphLayout(layout: ElkNode, errors: string[] = [], forceReroute = false): ElkNode {
  return refineEnvironmentGraphLayoutInPlace(layout, errors, forceReroute);
}

/** Search interface order from an existing ELK arrangement. This allows tests
 * to feed in a known counterexample instead of relying on ELK to reproduce
 * the same initial order on every version. */
export function optimizeEnvironmentGraphLayout(layout: ElkNode, errors: string[] = []): ElkNode {
  const raw = improveStraightFanoutLane(structuredClone(layout));
  const comparableBaseline = structuredClone(raw);
  const baselineErrors: string[] = [];
  // Match the normal refinement pass used by the graph before enabling order
  // search. Both candidate scoring and hard limits use what will actually be
  // drawn, including only routes affected by the changed Interface anchors.
  refineEnvironmentGraphLayoutInPlace(comparableBaseline, baselineErrors);
  const rawHardBaseline = {
    crossings: edgeCrossingCount(raw),
    nodeIntersections: edgeNodeIntersectionCount(raw),
    errorCount: baselineErrors.length,
    fanoutBends: fanoutBendCount(raw),
    fanoutReversalDistance: fanoutRouteReversalDistance(raw),
  };
  const completeRouteBaseline = structuredClone(raw);
  const completeRouteErrors: string[] = [];
  refineEnvironmentGraphLayoutInPlace(completeRouteBaseline, completeRouteErrors, true);
  const completeRouteIsSafe = hasCompleteEdgeRoutes(completeRouteBaseline)
    && completeRouteErrors.length <= rawHardBaseline.errorCount
    && edgeCrossingCount(completeRouteBaseline) <= rawHardBaseline.crossings
    && edgeNodeIntersectionCount(completeRouteBaseline) <= rawHardBaseline.nodeIntersections;
  const fallbackLayout = completeRouteIsSafe ? completeRouteBaseline : raw;
  const fallbackErrors = completeRouteIsSafe ? completeRouteErrors : baselineErrors;
  // Candidate orders are compared to the geometry users will actually see.
  // Raw ELK routes can have zero counted fanout reversals simply because they
  // have not yet been rebuilt; using those as hard limits rejects any useful
  // reroute, including a shorter order with fewer bends and no crossings.
  const candidateBaseline = fallbackLayout;
  const hardBaseline = {
    crossings: edgeCrossingCount(candidateBaseline),
    nodeIntersections: edgeNodeIntersectionCount(candidateBaseline),
    errorCount: fallbackErrors.length,
    fanoutBends: fanoutBendCount(candidateBaseline),
    fanoutReversalDistance: fanoutRouteReversalDistance(candidateBaseline),
  };
  const optimizedInterfaces = optimizeInterfaceCardOrder(
    completeRouteBaseline,
    completeRouteErrors,
    hardBaseline,
    fallbackLayout,
    fallbackErrors,
  );
  const bestErrors = optimizedInterfaces.errors;
  const best = optimizedInterfaces.layout;
  errors.push(...bestErrors);
  return includeGraphContentInBounds(best);
}

/** Search model orders, then refine the best real layout and its shared routes. */
export async function runOptimizedEnvironmentGraphLayout(input: ElkNode, errors: string[] = []): Promise<ElkNode> {
  return optimizeEnvironmentGraphLayout(await runElkLayout(input), errors);
}
