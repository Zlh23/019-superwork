import { z } from "zod";

export const roadmapTaskSchema = z.object({
  text: z.string().min(1),
  completed: z.boolean(),
}).strict();

export const projectRoadmapTaskSchema = z.object({
  id: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u),
  title: z.string().min(1),
  details: z.string(),
  status: z.enum(["planned", "in_progress", "completed"]),
}).strict();

export const launchPlanSchema = z.object({
  summary: z.string().min(1).refine(value => Array.from(value).length <= 12, "版本概述最多 12 个字符"),
  overview: z.string(),
  featureUpdates: z.array(roadmapTaskSchema),
  debugAndFixes: z.array(roadmapTaskSchema),
  steps: z.array(roadmapTaskSchema),
  verification: z.array(z.string().min(1)),
}).strict();

export const roadmapDocumentSchema = z.object({
  schemaVersion: z.literal(3),
  roadmap: z.object({
    purpose: z.string(),
    tasks: z.array(projectRoadmapTaskSchema),
  }).strict(),
  launchPlans: z.record(z.string().min(1), launchPlanSchema),
}).strict().superRefine((document, context) => {
  const ids = new Set<string>();
  for (const [index, task] of document.roadmap.tasks.entries()) {
    if (ids.has(task.id)) context.addIssue({ code: "custom", path: ["roadmap", "tasks", index, "id"], message: `Roadmap task ID 重复：${task.id}` });
    ids.add(task.id);
  }
});

export type RoadmapTask = z.infer<typeof roadmapTaskSchema>;
export type ProjectRoadmapTask = z.infer<typeof projectRoadmapTaskSchema>;
export type LaunchPlan = z.infer<typeof launchPlanSchema>;
export type RoadmapDocument = z.infer<typeof roadmapDocumentSchema>;

export function emptyRoadmapDocument(): RoadmapDocument {
  return {
    schemaVersion: 3,
    roadmap: { purpose: "", tasks: [] },
    launchPlans: {
      current: { summary: "暂无计划", overview: "", featureUpdates: [], debugAndFixes: [], steps: [], verification: [] },
    },
  };
}

export function parseRoadmapDocument(value: unknown): RoadmapDocument {
  return roadmapDocumentSchema.parse(value);
}
