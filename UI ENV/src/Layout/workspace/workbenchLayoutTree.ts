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
  sizes: [0.324, 0.676],
  minSizes: [220, 480],
  cascade: true,
  labels: ["Environment 与 Domain", "Aspect 选择页"],
  children: [
    {
      id: "environmentColumn",
      axis: "vertical",
      sizes: [0.14, 0.86],
      minSizes: [70, 160],
      cascade: false,
      labels: ["项目详情", "Environment 内容"],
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
    {
      id: "selectionPage",
      axis: "horizontal",
      sizes: [0.585, 0.415],
      minSizes: [260, 220],
      cascade: false,
      labels: ["Aspect 内容", "源码与警告"],
      children: [
        { region: "aspect", layout: {
            id: "aspectFeatureContent",
            axis: "vertical",
            sizes: [0.3, 0.7],
            minSizes: [72, 140],
            cascade: false,
            labels: ["State", "Feature Groups"],
            children: [{ region: "aspectState" }, { region: "featureGroups" }],
          } },
        {
          id: "readerComposition",
          axis: "vertical",
          sizes: [0.28, 0.72],
          minSizes: [100, 150],
          cascade: false,
          labels: ["Interface 与源码文件", "阅读器"],
          children: [
            {
              id: "readerTop",
              axis: "horizontal",
              sizes: [0.55, 0.45],
              minSizes: [120, 110],
              cascade: false,
              labels: ["Interface", "源码文件"],
              children: [{ region: "aspectInterfaces" }, { region: "sourceTree" }],
            },
            { region: "sourceReaderContent" },
          ],
        },
      ],
    },
  ],
};

/** Additional resizable views rendered outside the main workbench pane tree. */
export const AUXILIARY_LAYOUT_SPLITS: SplitDefinition[] = [
  {
    id: "harnessTickets",
    axis: "horizontal",
    sizes: [0.25, 0.75],
    minSizes: [160, 400],
    cascade: false,
    labels: ["工单目录", "工单详情"],
    children: [
      { region: "ticketDirectory" },
      {
        id: "harnessTicketDetails",
        axis: "horizontal",
        sizes: [0.3, 0.33, 0.37],
        minSizes: [180, 200, 240],
        cascade: false,
        labels: ["需求与验收标准", "执行计划", "工单对话"],
        children: [
          { region: "ticketRequirements" },
          { region: "ticketPlan" },
          { region: "ticketConversation" },
        ],
      },
    ],
  },
];

function findInTree(id: string, node: SplitDefinition): SplitDefinition | undefined {
  if (node.id === id) return node;
  for (const child of node.children) {
    if ("id" in child) {
      const found = findInTree(id, child);
      if (found) return found;
    } else if (child.layout) {
      const found = findInTree(id, child.layout);
      if (found) return found;
    }
  }
  return undefined;
}

export function findSplitDefinition(id: string, node: SplitDefinition = WORKBENCH_LAYOUT_TREE): SplitDefinition | undefined {
  const found = findInTree(id, node);
  if (found || node !== WORKBENCH_LAYOUT_TREE) return found;
  for (const auxiliary of AUXILIARY_LAYOUT_SPLITS) {
    const auxiliaryFound = findInTree(id, auxiliary);
    if (auxiliaryFound) return auxiliaryFound;
  }
  return undefined;
}
