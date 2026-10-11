/** Convert a screen-space vector into SVG parent coordinates (no translation). */
export function screenDeltaToLocal(
  dx: number,
  dy: number,
  matrix: { a: number; b: number; c: number; d: number } | null,
): { dx: number; dy: number } {
  if (!matrix) return { dx, dy };
  const determinant = matrix.a * matrix.d - matrix.b * matrix.c;
  if (!Number.isFinite(determinant) || Math.abs(determinant) < 1e-12) return { dx, dy };
  return {
    dx: (matrix.d * dx - matrix.c * dy) / determinant,
    dy: (matrix.a * dy - matrix.b * dx) / determinant,
  };
}

/** Map compiled execution order onto rendered elements without reading geometry. */
export function executionRevealRanks<T extends { getAttribute(name: string): string | null }>(
  elements: Iterable<T>, tree: import("../shared/bridge/Compiler/flow/types").ExecutionTreeNode | null,
): Map<T, number> {
  const ranks = new Map<T, number>();
  const index = new Map<string, T[]>();
  for (const element of elements) {
    ranks.set(element, Infinity);
    for (const [kind, attribute] of [["element", "data-id"], ["stay", "data-stay-id"]]) {
      const id = element.getAttribute(attribute);
      if (!id) continue;
      const key = `${kind}:${id}`;
      const matches = index.get(key) || [];
      matches.push(element);
      index.set(key, matches);
    }
  }
  let rank = 0;
  const visit = (node: NonNullable<typeof tree>) => {
    if ("children" in node) { node.children.forEach(visit); return; }
    for (const element of index.get(`${node.kind === "stay" ? "stay" : "element"}:${node.id}`) || []) ranks.set(element, rank);
    rank++;
  };
  if (tree) visit(tree);
  return ranks;
}

export function groupRevealRanks<T>(ranks: ReadonlyMap<T, number>): Map<number, T[]> {
  const groups = new Map<number, T[]>();
  for (const [element, rank] of ranks) {
    const group = groups.get(rank) || [];
    group.push(element);
    groups.set(rank, group);
  }
  return groups;
}
