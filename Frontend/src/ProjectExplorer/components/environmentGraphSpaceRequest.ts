import type { GraphInputNode, GraphLayoutRequest } from "@021/frontend-engine-ui";
import type { ElkExtendedEdge, ElkNode } from "elkjs";

type EdgeOwner = GraphInputNode & { edges?: ElkExtendedEdge[] };
type GraphNode = GraphInputNode & {
  superworkJunctionSource?: string;
  superworkBoundary?: boolean;
  superworkBoundaryDirection?: "PROVIDED" | "CONSUMED";
};

const INTERFACE_GAP = 8;

/** Translate 019's stacked Interface cards into 021's fixed, reorderable Port slots. */
function defineInterfaceSlots(owner: GraphNode, side: "left" | "right", inset: number, topInset: number, bottomInset: number) {
  const interfaces = (owner.children || []).filter((child): child is GraphNode =>
    child.id?.startsWith("interface:") || child.id?.startsWith("external-provider-interface:") || child.id?.startsWith("peer-interface:"));
  if (!interfaces.length) return;
  const width = Math.max(owner.width || 0, ...interfaces.map(node => (node.width || 0) + inset * 2));
  owner.width = width;
  let y = topInset;
  const slots = interfaces.map((node, index) => {
    const height = node.height || 0;
    node.x = side === "left" ? inset : Math.max(inset, width - inset - (node.width || 0));
    node.y = y;
    node.graphPortConstraint = { side, slotId: `${owner.id}:${index}`, reorderGroup: "interfaces" };
    if (node.superworkBoundary) node.graphBoundary = true;
    const slot = { id: `${owner.id}:${index}`, x: node.x, y: node.y, side } as const;
    y += height + INTERFACE_GAP;
    return slot;
  });
  owner.graphPortSlots = slots;
  owner.height = Math.max(owner.height || 0, y - INTERFACE_GAP + bottomInset);
}

function peerAncestorId(nodeId: string | undefined, nodes: Map<string, { node: GraphNode; parent?: GraphNode }>) {
  let current = nodeId ? nodes.get(nodeId) : undefined;
  while (current) {
    if (current.node.id?.startsWith("peer-environment:") || current.node.id?.startsWith("peer-external-environment:")) return current.node.id;
    current = current.parent?.id ? nodes.get(current.parent.id) : undefined;
  }
  return undefined;
}

function indexGraph(root: GraphInputNode) {
  const nodes = new Map<string, { node: GraphNode; parent?: GraphNode }>();
  const edgeOwners: EdgeOwner[] = [];
  const visit = (node: GraphNode, parent?: GraphNode) => {
    if (node.id) nodes.set(node.id, { node, parent });
    edgeOwners.push(node);
    for (const child of (node.children || []) as GraphNode[]) visit(child, node);
  };
  visit(root);
  return { nodes, edgeOwners };
}

function insideEnvironmentFrame(nodeId: string, nodes: Map<string, { node: GraphNode; parent?: GraphNode }>) {
  let current = nodes.get(nodeId);
  while (current) {
    if (current.node.id === "environment-frame") return true;
    current = current.parent?.id ? nodes.get(current.parent.id) : undefined;
  }
  return false;
}

/**
 * Builds 021's worker request from 019's existing Environment graph contract.
 * A shared Interface stays one visible source and is represented internally as
 * a trunk plus branches, the fan-out topology understood by 021's solver.
 */
export function environmentGraphSpaceRequest(
  input: ElkNode,
  viewport: { width: number; height: number },
): GraphLayoutRequest {
  const candidate = structuredClone(input) as GraphInputNode;
  const frame = candidate.children?.find(node => node.id === "environment-frame") as GraphNode | undefined;
  if (frame) {
    // 021 treats the Environment boundary as fixed-size input. Match its actual
    // measured drawing viewport so the solver can place inside it without
    // resizing the frame as an implicit fallback.
    frame.width = viewport.width;
    frame.height = viewport.height;
  }
  const { nodes, edgeOwners } = indexGraph(candidate);
  const peerSides = new Map<string, "left" | "right">();
  for (const owner of edgeOwners) for (const edge of owner.edges || []) {
    const sourcePeer = peerAncestorId(edge.sources?.[0], nodes);
    const targetPeer = peerAncestorId(edge.targets?.[0], nodes);
    const peerId = sourcePeer || targetPeer;
    if (peerId && !peerSides.has(peerId)) peerSides.set(peerId, sourcePeer ? "left" : "right");
  }
  // 021's Environment solver keeps every Interface as a fixed-size Port and
  // only reorders the legal slots on its owning Domain or peer Environment.
  for (const { node } of nodes.values()) {
    if (node.id?.startsWith("domain:")) defineInterfaceSlots(node, "right", 8, 24, 8);
    else if (node.id?.startsWith("peer-environment:") || node.id?.startsWith("peer-external-environment:")) {
      // The solver places a peer according to its first boundary relationship.
      // All of its Ports face the local frame, independent of edge direction.
      const peerSide = peerSides.get(node.id) || "right";
      defineInterfaceSlots(node, peerSide === "left" ? "right" : "left", 14, 34, 14);
    }
  }
  const ownerByEdge = new Map<ElkExtendedEdge, EdgeOwner>();
  for (const owner of edgeOwners) for (const edge of owner.edges || []) ownerByEdge.set(edge, owner);
  const bySource = new Map<string, ElkExtendedEdge[]>();
  for (const owner of edgeOwners) for (const edge of owner.edges || []) {
    const sourceId = edge.sources?.[0];
    if (!sourceId?.startsWith("interface:") && !sourceId?.startsWith("external-provider-interface:")) continue;
    bySource.set(sourceId, [...(bySource.get(sourceId) || []), edge]);
  }

  for (const [sourceId, branches] of bySource) {
    if (branches.length < 2) continue;
    const source = nodes.get(sourceId)?.node;
    if (!source) continue;
    const inFrame = insideEnvironmentFrame(sourceId, nodes);
    // 021 models the shared junction as an in-frame node even when its source
    // Port belongs to a peer Environment. Its trunk then crosses the frame
    // once, and each branch stays inside the Environment.
    const junctionOwner = nodes.get("environment-frame")?.node;
    if (!junctionOwner) continue;
    const junctionId = `interface-junction:${encodeURIComponent(sourceId)}`;
    const trunkId = `interface-fanout-trunk:${encodeURIComponent(sourceId)}`;
    const junction: GraphNode = {
      id: junctionId,
      width: 2,
      height: 2,
      children: [],
      superworkJunctionSource: sourceId,
      ...(source.graphBoundary || source.superworkBoundary ? { graphBoundary: true } : {}),
    };
    junctionOwner.children = [...(junctionOwner.children || []), junction];

    for (const edge of branches) {
      const edgeOwner = ownerByEdge.get(edge);
      if (!edgeOwner) continue;
      edgeOwner.edges = (edgeOwner.edges || []).filter(item => item !== edge);
      edgeOwner.edges.push({ ...edge, sources: [junctionId] });
    }
    const trunk: ElkExtendedEdge = { id: trunkId, sources: [sourceId], targets: [junctionId] };
    const trunkOwner = inFrame ? nodes.get("environment-frame")?.node : candidate;
    if (trunkOwner) trunkOwner.edges = [...(trunkOwner.edges || []), trunk];
    nodes.set(junctionId, { node: junction, parent: junctionOwner });
  }

  return {
    mode: "environment",
    viewport,
    options: {
      strategy: "environment-obstacle-routing",
      environmentStateBudget: 48,
      environmentRouteSearchBudget: 2_000_000,
    },
    candidates: [candidate],
  };
}
