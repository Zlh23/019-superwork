/** Backend ordered execution tree. Coordinates never determine child order. */
export type ExecutionTreeNode =
  | { kind: "sequence"; id: string; pathId?: string; children: ExecutionTreeNode[] }
  | { kind: "choice" | "parallel"; id: string; selectedChildId?: string; children: ExecutionTreeNode[] }
  | { kind: "stay" | "message" | "element" | "step"; id: string; text?: string };

export type SequenceMessageRole = "annotate" | "request" | "sub" | "return" | "payload" | "call";

export type SequenceInterfaceTarget = {envName: string; domain: string; interface: string};
