import type { SplitDefinition } from "./workspaceSplit";

export const DIVIDER_SIZE_PX = 8;

/** The tree records the real workbench panes and their split relationships. */
export const WORKBENCH_LAYOUT_TREE: SplitDefinition = {
  id: "workspaceShell",
  axis: "horizontal",
  sizes: [0.31, 0.22, 0.47],
  minSizes: [300, 240, 480],
  cascade: true,
  labels: ["展示数据", "Domain 内容", "项目里程与文档"],
  children: [
    {
      region: "visualData",
      layout: {
        id: "environmentColumn",
        axis: "vertical",
        sizes: [0.42, 0.58],
        minSizes: [220, 220],
        cascade: false,
        labels: ["项目图", "Environment 图"],
        children: [{ region: "projectSummary" }, { region: "environment" }],
      },
    },
    {
      region: "domainContent",
      layout: {
        id: "domainFeatureContent",
        axis: "vertical",
        sizes: [0.24, 0.76],
        minSizes: [80, 140],
        cascade: false,
        labels: ["Domain 简介", "Data 与 Feature"],
        children: [
          { region: "domainOverview" },
          {
            region: "domainEntities",
            layout: {
              id: "domainDataFeature",
              axis: "horizontal",
              sizes: [0.42, 0.58],
              minSizes: [120, 160],
              cascade: false,
              labels: ["Data", "Feature"],
              children: [{ region: "domainData" }, { region: "domainFeatures" }],
            },
          },
        ],
      },
    },
    {
      region: "rightWorkspace",
      layout: {
        id: "roadmapReaderSections",
        axis: "vertical",
        sizes: [0.56, 0.44],
        minSizes: [220, 180],
        cascade: false,
        labels: ["项目里程", "文档阅读器"],
        children: [{ region: "roadmap" }, { region: "documentReader" }],
      },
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
