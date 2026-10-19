export const DIVIDER_SIZE_PX = 8;

export type LayoutLeaf = { region: string; layout?: SplitDefinition };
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
  labels: ["Environment 与 Domain", "Aspect", "源码与警告"],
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
    { region: "aspect", layout: {
        id: "aspectFeatureContent",
        axis: "vertical",
        sizes: [0.62, 0.38],
        minSizes: [120, 140],
        cascade: false,
        labels: ["Feature Groups", "Interface"],
        children: [{ region: "featureGroups" }, { region: "aspectInterfaces" }],
      } },
    {
      id: "readerComposition",
      axis: "vertical",
      sizes: [0.28, 0.72],
      minSizes: [100, 150],
      cascade: false,
      labels: ["源码文件与错误警告", "阅读器"],
      children: [
        {
          id: "readerTop",
          axis: "horizontal",
          sizes: [0.55, 0.45],
          minSizes: [120, 110],
          cascade: false,
          labels: ["源码文件", "错误与警告"],
          children: [{ region: "sourceTree" }, { region: "interfaceDiagnostics" }],
        },
        { region: "sourceReaderContent" },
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
    } else if(child.layout) {
      const found = findSplitDefinition(id, child.layout);
      if(found)return found;
    }
  }
  return undefined;
}
