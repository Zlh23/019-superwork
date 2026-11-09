import type { SplitDefinition } from "../../shared/workspaceSplit";
export const DIVIDER_SIZE_PX = 8;

export type LayoutLeaf = { region: string; layout?: SplitDefinition };

/** One declarative map of the workspace regions. Leaf regions own their content. */
export const WORKBENCH_LAYOUT_TREE: SplitDefinition = {
  id: "workspaceShell",
  axis: "horizontal",
  sizes: [0.22, 0.78],
  minSizes: [250, 720],
  cascade: true,
  labels: ["项目里程与当前 Plan", "Environment 与工作台"],
  children: [
    {
      id: "roadmapPlanSections",
      axis: "vertical",
      sizes: [0.5, 0.5],
      minSizes: [180, 180],
      cascade: false,
      labels: ["项目里程", "当前 Plan"],
      children: [
        { region: "roadmap" },
        { region: "launchPlan" },
      ],
    },
    {
      id: "mainWorkbench",
      axis: "horizontal",
      sizes: [0.324, 0.676],
      minSizes: [220, 480],
      cascade: true,
      labels: ["Environment", "Domain 与阅读器"],
      children: [
        {
          id: "environmentColumn",
          axis: "vertical",
          sizes: [0.42, 0.58],
          minSizes: [220, 220],
          cascade: false,
          labels: ["项目详情", "Environment"],
          children: [
            { region: "projectSummary" },
            { region: "environment" },
          ],
        },
        {
          id: "selectionPage",
          axis: "horizontal",
          sizes: [0.585, 0.415],
          minSizes: [260, 220],
          cascade: false,
          labels: ["Domain 内容", "源码与警告"],
          children: [
            { region: "domain", layout: {
                id: "domainFeatureContent",
                axis: "vertical",
                sizes: [0.24, 0.76],
                minSizes: [80, 140],
                cascade: false,
                labels: ["Domain 简介", "Data 与 Feature"],
                children: [
                  { region: "domainOverview" },
                  { region: "domainEntities", layout: {
                    id: "domainDataFeature",
                    axis: "horizontal",
                    sizes: [0.42, 0.58],
                    minSizes: [120, 160],
                    cascade: false,
                    labels: ["Data", "Feature"],
                    children: [{ region: "domainData" }, { region: "domainFeatures" }],
                  } },
                ],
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
                  children: [{ region: "interfaceSelector" }, { region: "sourceTree" }],
                },
                { region: "sourceReaderContent" },
              ],
            },
          ],
        },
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
    } else if (child.layout) {
      const found = findSplitDefinition(id, child.layout);
      if (found) return found;
    }
  }
  return undefined;
}
