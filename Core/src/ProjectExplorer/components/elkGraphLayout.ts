import type { ElkExtendedEdge, ElkNode } from "elkjs";
let enginePromise: Promise<import("elkjs").ELK> | undefined;

async function getEngine() {
  enginePromise ??= import("elkjs/lib/elk.bundled.js").then(({ default: ELK }) => new ELK());
  return enginePromise;
}

export async function runElkLayout(graph: ElkNode): Promise<ElkNode> {
  return (await getEngine()).layout(graph);
}

/** Keep graph nodes visible in a compact fallback layout if ELK fails. */
export function fallbackElkLayout(input: ElkNode, availableWidth = 900): ElkNode {
  const graph = structuredClone(input);
  const gaps = (node: ElkNode) => Number(node.layoutOptions?.["elk.spacing.nodeNode"] || 24);
  const maxWidth = Math.max(360, availableWidth - 56);
  const layout = (node: ElkNode): void => {
    const children = node.children || [];
    children.forEach(layout);
    const gap = gaps(node);
    if (node.id?.startsWith("domain:")) {
      let y = 26;
      let width = node.width || 112;
      for (const child of children) {
        child.x = 8;
        child.y = y;
        width = Math.max(width, (child.width || 0) + 16);
        y += (child.height || 0) + 5;
      }
      node.width = width;
      node.height = Math.max(node.height || 0, y + 4);
      return;
    }
    if (node.id === "environment-frame") {
      let x = 16, y = 42, rowHeight = 0, usedWidth = 0;
      const rowLimit = Math.max(320, Math.min(760, maxWidth - 100));
      for (const child of children) {
        const width = child.width || 140, height = child.height || 60;
        if (usedWidth && usedWidth + gap + width > rowLimit) {
          x = 16; y += rowHeight + gap; rowHeight = 0; usedWidth = 0;
        }
        child.x = x; child.y = y;
        x += width + gap;
        usedWidth += (usedWidth ? gap : 0) + width;
        rowHeight = Math.max(rowHeight, height);
      }
      node.width = Math.max(320, Math.min(rowLimit, usedWidth + 32));
      node.height = Math.max(96, y + rowHeight + 18);
      return;
    }
    if (node.id === "environment-graph") {
      const peers = children.filter(child => child.id?.startsWith("peer-environment:") || child.id?.startsWith("peer-external-environment:"));
      const frame = children.find(child => child.id === "environment-frame");
      let y = 12;
      for (const child of peers) { child.x = 12; child.y = y; y += (child.height || 52) + gap; }
      const peersWidth = peers.length ? Math.max(...peers.map(child => child.width || 0)) : 0;
      if (frame) { frame.x = peers.length ? peersWidth + 36 : 12; frame.y = 12; }
      const frameHeight = frame ? (frame.y || 0) + (frame.height || 0) : 0;
      node.width = Math.max(1, (frame?.x || 0) + (frame?.width || 0) + 12);
      node.height = Math.max(frameHeight, peers.length ? y + 4 : 1) + 12;
      return;
    }
    let x = 12, y = 12, rowHeight = 0, rowWidth = 0, bottom = 0;
    for (const child of children) {
      const width = child.width || 126, height = child.height || 62;
      if (rowWidth && rowWidth + gap + width > maxWidth) { x = 12; y += rowHeight + gap; rowWidth = 0; rowHeight = 0; }
      child.x = x; child.y = y;
      x += width + gap;
      rowWidth += (rowWidth ? gap : 0) + width;
      rowHeight = Math.max(rowHeight, height);
      bottom = Math.max(bottom, y + height);
    }
    node.width = Math.max(node.width || 0, Math.min(maxWidth, rowWidth + 24));
    node.height = Math.max(node.height || 0, bottom + 12);
  };
  layout(graph);

  const positions = new Map<string, { x: number; y: number; width: number; height: number }>();
  const origins = new Map<ElkNode, { x: number; y: number }>();
  const index = (node: ElkNode, x = 0, y = 0) => {
    origins.set(node, { x, y });
    if (node.id && node.width !== undefined && node.height !== undefined) positions.set(node.id, { x, y, width: node.width, height: node.height });
    for (const child of node.children || []) index(child, x + (child.x || 0), y + (child.y || 0));
  };
  index(graph);
  const routeEdges = (node: ElkNode) => {
    const origin = origins.get(node) || { x: 0, y: 0 };
    for (const edge of node.edges || []) {
      const source = positions.get(edge.sources?.[0] || ""), target = positions.get(edge.targets?.[0] || "");
      if (!source || !target) continue;
      const sx = source.x + source.width / 2, sy = source.y + source.height / 2;
      const tx = target.x + target.width / 2, ty = target.y + target.height / 2;
      const horizontal = Math.abs(tx - sx) >= Math.abs(ty - sy);
      const signX = Math.sign(tx - sx || 1), signY = Math.sign(ty - sy || 1);
      const start = horizontal ? { x: sx + signX * source.width / 2, y: sy } : { x: sx, y: sy + signY * source.height / 2 };
      const end = horizontal ? { x: tx - signX * target.width / 2, y: ty } : { x: tx, y: ty - signY * target.height / 2 };
      const bends = horizontal ? [{ x: (start.x + end.x) / 2, y: start.y }, { x: (start.x + end.x) / 2, y: end.y }]
        : [{ x: start.x, y: (start.y + end.y) / 2 }, { x: end.x, y: (start.y + end.y) / 2 }];
      edge.sections = [{ id: (edge.id || "edge") + ":fallback", startPoint: { x: start.x - origin.x, y: start.y - origin.y }, bendPoints: bends.map(point => ({ x: point.x - origin.x, y: point.y - origin.y })), endPoint: { x: end.x - origin.x, y: end.y - origin.y } }];
      for (const label of edge.labels || []) {
        label.x = (start.x + end.x) / 2 - origin.x - (label.width || 0) / 2;
        label.y = (start.y + end.y) / 2 - origin.y - (label.height || 0) / 2;
      }
    }
    for (const child of node.children || []) routeEdges(child);
  };
  routeEdges(graph);
  return graph;
}

export function findLayoutNode(graph: ElkNode, id: string): ElkNode | undefined {
  if (graph.id === id) return graph;
  for (const child of graph.children || []) {
    const match = findLayoutNode(child, id);
    if (match) return match;
  }
  return undefined;
}

export function findLayoutEdge(graph: ElkNode, id: string): ElkExtendedEdge | undefined {
  const edge = graph.edges?.find(item => item.id === id);
  if (edge) return edge;
  for (const child of graph.children || []) {
    const match = findLayoutEdge(child, id);
    if (match) return match;
  }
  return undefined;
}

export function edgePath(edge: ElkExtendedEdge, offset = { x: 0, y: 0 }): string[] {
  return (edge.sections || []).map(section => {
    const raw = [section.startPoint, ...(section.bendPoints || []), section.endPoint];
    const points = raw.reduce<{ x: number; y: number }[]>((result, point) => {
      const next = { x: point.x + offset.x, y: point.y + offset.y };
      const previous = result[result.length - 1];
      if (!previous || Math.hypot(previous.x - next.x, previous.y - next.y) > 0.5) result.push(next);
      return result;
    }, []);
    if (points.length < 2) return "";
    return points.map((point, index) => `${index === 0 ? "M" : "L"} ${point.x} ${point.y}`).join(" ");
  }).filter(Boolean);
}

export function labelPosition(edge: ElkExtendedEdge, offset = { x: 0, y: 0 }) {
  const label = edge.labels?.[0];
  if (!label || label.x === undefined || label.y === undefined) return null;
  return {
    x: label.x + offset.x + (label.width || 0) / 2,
    y: label.y + offset.y + (label.height || 0) / 2,
    width: label.width || 0,
    height: label.height || 0,
  };
}
