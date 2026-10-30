import type { ElkExtendedEdge, ElkNode } from "elkjs";
let enginePromise: Promise<import("elkjs").ELK> | undefined;

async function getEngine() {
  enginePromise ??= import("elkjs/lib/elk.bundled.js").then(({ default: ELK }) => new ELK());
  return enginePromise;
}

export async function runElkLayout(graph: ElkNode): Promise<ElkNode> {
  return (await getEngine()).layout(graph);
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
