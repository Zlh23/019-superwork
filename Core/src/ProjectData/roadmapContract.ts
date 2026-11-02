import { z } from "zod";

export const projectRoadmapTaskSchema = z.object({
  id: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u),
  title: z.string().min(1),
  details: z.string(),
  status: z.enum(["planned", "in_progress", "completed"]),
}).strict();

export const launchPlanTestTargetSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("project") }).strict(),
  z.object({ kind: z.enum(["environment", "domain", "interface"]), id: z.string().min(1) }).strict(),
]);

export const currentVersionDocumentReferenceSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("environment"), id: z.string().min(1) }).strict(),
  z.object({ kind: z.literal("domain"), id: z.string().min(1) }).strict(),
  z.object({ kind: z.enum(["data", "feature", "interface"]), domainId: z.string().min(1), id: z.string().min(1) }).strict(),
]);

export const launchPlanTaskSchema = z.object({
  id: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u),
  title: z.string().min(1),
  details: z.string(),
  acceptanceCriteria: z.array(z.string().min(1)).min(1),
  status: z.enum(["planned", "in_progress", "completed"]),
  relatedDocuments: z.array(currentVersionDocumentReferenceSchema),
  testTargets: z.array(launchPlanTestTargetSchema),
  acceptanceEvidence: z.array(z.string().min(1)),
}).strict();

export const launchPlanSchema = z.object({
  tag: z.string().regex(/^alpha-\d+\.\d+$/u, "当前 Tag 必须使用 alpha-数字.数字 格式").optional(),
  summary: z.string().min(1).refine(value => Array.from(value).length <= 12, "版本概述最多 12 个字符"),
  overview: z.string(),
  tasks: z.array(launchPlanTaskSchema),
}).strict().superRefine((plan, context) => {
  const ids = new Set<string>();
  for (const [index, task] of plan.tasks.entries()) {
    if (ids.has(task.id)) context.addIssue({ code: "custom", path: ["tasks", index, "id"], message: `Launch Plan task ID 重复：${task.id}` });
    ids.add(task.id);
    const targets = new Set<string>();
    for (const [targetIndex, target] of task.testTargets.entries()) {
      const key = target.kind === "project" ? "project" : `${target.kind}:${target.id}`;
      if (targets.has(key)) context.addIssue({ code: "custom", path: ["tasks", index, "testTargets", targetIndex], message: `测试目标重复：${key}` });
      targets.add(key);
    }
    const documents = new Set<string>();
    for (const [documentIndex, document] of task.relatedDocuments.entries()) {
      const key = document.kind === "environment" || document.kind === "domain"
        ? `${document.kind}:${document.id}`
        : `${document.kind}:${document.domainId}:${document.id}`;
      if (documents.has(key)) context.addIssue({ code: "custom", path: ["tasks", index, "relatedDocuments", documentIndex], message: `关联文档重复：${key}` });
      documents.add(key);
    }
  }
});

export const roadmapDocumentSchema = z.object({
  schemaVersion: z.literal(4),
  roadmap: z.object({
    purpose: z.string(),
    tasks: z.array(projectRoadmapTaskSchema),
  }).strict(),
  launchPlans: z.object({ current: launchPlanSchema }).strict(),
}).strict().superRefine((document, context) => {
  const ids = new Set<string>();
  for (const [index, task] of document.roadmap.tasks.entries()) {
    if (ids.has(task.id)) context.addIssue({ code: "custom", path: ["roadmap", "tasks", index, "id"], message: `Roadmap task ID 重复：${task.id}` });
    ids.add(task.id);
  }
});

export type ProjectRoadmapTask = z.infer<typeof projectRoadmapTaskSchema>;
export type CurrentVersionTask = z.infer<typeof launchPlanTaskSchema>;
export type CurrentVersionDocumentReference = z.infer<typeof currentVersionDocumentReferenceSchema>;
export type LaunchPlan = z.infer<typeof launchPlanSchema>;
export type RoadmapDocument = z.infer<typeof roadmapDocumentSchema>;

export function emptyRoadmapDocument(): RoadmapDocument {
  return {
    schemaVersion: 4,
    roadmap: { purpose: "", tasks: [] },
    launchPlans: {
      current: { summary: "暂无计划", overview: "", tasks: [] },
    },
  };
}

export function parseRoadmapDocument(value: unknown): RoadmapDocument {
  return roadmapDocumentSchema.parse(value);
}
