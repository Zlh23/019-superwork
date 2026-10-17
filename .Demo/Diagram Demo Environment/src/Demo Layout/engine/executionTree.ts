import type { FlowScene } from "./geometry/types";
import type { ExecutionTreeNode } from "./geometry/flowTypes";

/**
 * Build an execution tree from a FlowScene, interleaving stay nodes with
 * message nodes by their y position along the timeline.
 *
 * This enables the hover tour animation to traverse timeline-lit activation
 * segments (stay nodes) in addition to message arrows.
 */
export function buildExecutionTree(scene: FlowScene): ExecutionTreeNode {
  const pathId = scene.messages[0]?.pathId || "main";

  // Collect messages for this path
  const msgs = scene.messages
    .filter((m: FlowScene["messages"][number]) => m.pathId === pathId)
    .map((m: FlowScene["messages"][number]) => ({ y: m.y, node: { kind: "message", id: m.id } as ExecutionTreeNode }));

  // Collect lit activations with stayId for this path
  const litStays = scene.activations
    .filter((a: FlowScene["activations"][number]) => a.kind === "lit" && a.pathId === pathId && a.stayId)
    .map((a: FlowScene["activations"][number]) => ({ y: a.box.y, node: { kind: "stay", id: a.stayId! } as ExecutionTreeNode }));

  // Sort all items by y position to interleave stays and messages
  const allItems = [...msgs, ...litStays].sort((a, b) => a.y - b.y);

  return {
    kind: "sequence",
    id: "root",
    pathId: undefined,
    children: [{
      kind: "sequence",
      id: "path-" + pathId,
      pathId,
      children: allItems.map(item => item.node),
    }],
  };
}