import { z } from "zod";

export const projectMilestoneSchema = z.object({
  id: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u),
  title: z.string().min(1),
  details: z.string(),
  status: z.enum(["current", "planned", "paused", "completed"]),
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

function isGitTagName(value: string): boolean {
  return value.length <= 200
    && /^[A-Za-z0-9][A-Za-z0-9._/-]*$/u.test(value)
    && !value.includes("..")
    && !value.includes("//")
    && !value.includes("@{")
    && !value.endsWith("/")
    && !value.endsWith(".")
    && !value.endsWith(".lock")
    && !value.split("/").some(segment => segment.startsWith("."));
}

export const launchPlanTaskSchema = z.object({
  id: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u),
  title: z.string().min(1),
  details: z.string(),
  milestoneIds: z.array(z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u)).min(1),
  acceptanceCriteria: z.array(z.string().min(1)).min(1),
  status: z.enum(["planned", "in_progress", "completed"]),
  relatedDocuments: z.array(currentVersionDocumentReferenceSchema),
  testTargets: z.array(launchPlanTestTargetSchema),
  acceptanceEvidence: z.array(z.string().min(1)),
}).strict();

export const launchPlanSchema = z.object({
  tag: z.string().refine(isGitTagName, "版本 Tag 必须是有效的 Git Tag 名称").optional(),
  summary: z.string().min(1).refine(value => Array.from(value).length <= 12, "版本概述最多 12 个字符"),
  overview: z.string(),
  milestoneIds: z.array(z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u)),
  tasks: z.array(launchPlanTaskSchema),
}).strict().superRefine((plan, context) => {
  const milestoneIds = new Set<string>();
  for (const [index, milestoneId] of plan.milestoneIds.entries()) {
    if (milestoneIds.has(milestoneId)) context.addIssue({ code: "custom", path: ["milestoneIds", index], message: `版本里程重复：${milestoneId}` });
    milestoneIds.add(milestoneId);
  }
  const ids = new Set<string>();
  for (const [index, task] of plan.tasks.entries()) {
    if (ids.has(task.id)) context.addIssue({ code: "custom", path: ["tasks", index, "id"], message: `Launch Plan task ID 重复：${task.id}` });
    ids.add(task.id);
    const taskMilestoneIds = new Set<string>();
    for (const [milestoneIndex, milestoneId] of task.milestoneIds.entries()) {
      if (taskMilestoneIds.has(milestoneId)) context.addIssue({ code: "custom", path: ["tasks", index, "milestoneIds", milestoneIndex], message: `任务里程重复：${milestoneId}` });
      taskMilestoneIds.add(milestoneId);
      if (!milestoneIds.has(milestoneId)) context.addIssue({ code: "custom", path: ["tasks", index, "milestoneIds", milestoneIndex], message: `任务关联了本版本未认领的里程：${milestoneId}` });
    }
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
  schemaVersion: z.literal(6),
  roadmap: z.object({
    milestones: z.array(projectMilestoneSchema),
  }).strict(),
  launchPlans: z.object({ current: launchPlanSchema }).strict(),
}).strict().superRefine((document, context) => {
  const ids = new Set<string>();
  for (const [index, milestone] of document.roadmap.milestones.entries()) {
    if (ids.has(milestone.id)) context.addIssue({ code: "custom", path: ["roadmap", "milestones", index, "id"], message: `项目里程 ID 重复：${milestone.id}` });
    ids.add(milestone.id);
  }
  for (const [index, milestoneId] of document.launchPlans.current.milestoneIds.entries()) {
    if (!ids.has(milestoneId)) context.addIssue({ code: "custom", path: ["launchPlans", "current", "milestoneIds", index], message: `当前 Plan 认领了不存在的项目里程：${milestoneId}` });
  }
  for (const [taskIndex, task] of document.launchPlans.current.tasks.entries()) for (const [milestoneIndex, milestoneId] of task.milestoneIds.entries()) {
    if (!ids.has(milestoneId)) context.addIssue({ code: "custom", path: ["launchPlans", "current", "tasks", taskIndex, "milestoneIds", milestoneIndex], message: `任务引用了不存在的项目里程：${milestoneId}` });
  }
});

export type ProjectMilestone = z.infer<typeof projectMilestoneSchema>;
export type CurrentVersionTask = z.infer<typeof launchPlanTaskSchema>;
export type CurrentVersionDocumentReference = z.infer<typeof currentVersionDocumentReferenceSchema>;
export type LaunchPlan = z.infer<typeof launchPlanSchema>;
export type RoadmapDocument = z.infer<typeof roadmapDocumentSchema>;

export function emptyRoadmapDocument(): RoadmapDocument {
  return {
    schemaVersion: 6,
    roadmap: { milestones: [] },
    launchPlans: {
      current: { summary: "暂无计划", overview: "", milestoneIds: [], tasks: [] },
    },
  };
}

export function parseRoadmapDocument(value: unknown): RoadmapDocument {
  return roadmapDocumentSchema.parse(value);
}
