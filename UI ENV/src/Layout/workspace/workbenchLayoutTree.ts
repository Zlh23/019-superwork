export const DIVIDER_SIZE_PX = 8;

export type LayoutLeaf = { region: string };
export type SplitDefinition = {
  id: string;
  axis: "horizontal" | "vertical";
  sizes: number[];
  minSizes: number[];
  cascade: boolean;
  labels: string[];
  children: Array<LayoutLeaf | SplitDefinition>;
};

/** One declarative map of the workspace regions. Leaf regions own their content. */
export const WORKBENCH_LAYOUT_TREE: SplitDefinition = {
  id: "workspace",
  axis: "horizontal",
  sizes: [0.324, 0.396, 0.28],
  minSizes: [220, 260, 220],
  cascade: true,
  labels: ["Environment 与 Domain", "Aspect", "接口"],
  children: [
    {
      id: "environmentColumn",
      axis: "vertical",
      sizes: [0.14, 0.86],
      minSizes: [70, 160],
      cascade: false,
      labels: ["项目 / Demo 详情", "Environment 内容"],
      children: [
        { region: "projectSummary" },
        {
          id: "environmentContent",
          axis: "vertical",
          sizes: [0.3, 0.7],
          minSizes: [96, 140],
          cascade: false,
          labels: ["Environment 概览", "Domain 内容"],
          children: [{ region: "environmentOverview" }, { region: "domains" }],
        },
      ],
    },
    { region: "aspect" },
    {
      id: "interfacePanel",
      axis: "vertical",
      sizes: [0.22, 0.78],
      minSizes: [96, 120],
      cascade: false,
      labels: ["接口与源码", "接口内容"],
      children: [
        {
          id: "interfaceSource",
          axis: "horizontal",
          sizes: [0.42, 0.58],
          minSizes: [140, 160],
          cascade: false,
          labels: ["接口列表", "源码"],
          children: [{ region: "interfaceList" }, { region: "source" }],
        },
        { region: "interfaceReading" },
      ],
    },
  ],
};

export function findSplitDefinition(id: string, node: SplitDefinition = WORKBENCH_LAYOUT_TREE): SplitDefinition | undefined {
  if (node.id === id) return node;
  for (const child of node.children) {
    if ("id" in child) {
      const found = findSplitDefinition(id, child);
      if (found) return found;
    }
  }
  return undefined;
}
