import type { ExecutionTreeNode } from "../../../shared/bridge/Compiler/flow/types";

export type SceneIndex = {
  tree: ExecutionTreeNode | null;
  elements: Map<string, Element>;
  byKind: Map<string, Element[]>;
  paths: string[];
  drawings: HTMLElement[];
  executionPaths: Map<string, ExecutionTreeNode>;
};
const indexes = new WeakMap<SVGSVGElement, SceneIndex>();

/** Parse and register each committed scene once; geometry remains on its nodes. */
export function sceneIndex(svg: SVGSVGElement): SceneIndex {
  const cached = indexes.get(svg);
  if (cached) return cached;
  const raw = svg.getAttribute("data-execution-tree");
  const tree = raw ? JSON.parse(raw) as ExecutionTreeNode : null;
  const elements = new Map<string, Element>();
  const byKind = new Map<string, Element[]>();
  const drawings: HTMLElement[] = [];
  for (const node of svg.querySelectorAll('[data-kind], [data-id]')) {
    if (node.getAttribute("data-animation-role") === "morph") drawings.push(node as HTMLElement);
    const id = node.getAttribute("data-id");
    if (id && !elements.has(id)) elements.set(id, node);
    const kind = node.getAttribute("data-kind");
    if (kind) {
      const group = byKind.get(kind) || [];
      group.push(node);
      byKind.set(kind, group);
    }
  }
  const executionPaths = new Map<string, ExecutionTreeNode>();
  if (tree?.kind === "sequence") for (const child of tree.children) {
    if (child.kind === "sequence" && child.pathId) executionPaths.set(child.pathId, child);
  }
  const paths = [...executionPaths.keys()];
  const index = { tree, elements, byKind, paths, executionPaths, drawings };
  indexes.set(svg, index);
  return index;
}
