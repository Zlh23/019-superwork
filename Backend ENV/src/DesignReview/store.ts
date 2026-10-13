export type AnnotationSeverity = "note" | "suggestion" | "warning";
export type AnnotationPlacement = "auto" | "top" | "right" | "bottom" | "left";
export type AnnotationKind = "debug" | "description";

export type AnnotationTarget = {
  environment?: string;
  domain?: string;
  internalFile?: string;
  interface?: string;
  stage?: string;
  flowElementId?: string;
  stepId?: string;
};
export type AnnotationSolution = { id: string; title: string; description: string };

export type AgentAnnotation = {
  id: string;
  title: string;
  message: string;
  kind: AnnotationKind;
  solutions: AnnotationSolution[];
  target: AnnotationTarget;
  severity: AnnotationSeverity;
  placement: AnnotationPlacement;
};

export type AnnotationSet = {
  id: string;
  project: string;
  title: string;
  createdAt: number;
  annotations: AgentAnnotation[];
  selections: Record<string, string>;
};

const sets = new Map<string, AnnotationSet>();
let setSequence = 0;

const text = (value: unknown) => String(value || "").trim();

function normalizeTarget(raw: AnnotationTarget | null | undefined): AnnotationTarget {
  const target = {
    environment: text(raw?.environment),
    domain: text(raw?.domain),
    internalFile: text(raw?.internalFile),
    interface: text(raw?.interface),
    stage: text(raw?.stage),
    flowElementId: text(raw?.flowElementId),
    stepId: text(raw?.stepId),
  };
  if (!Object.values(target).some(Boolean)) {
    throw new Error("Annotation target 至少需要一个语义身份字段");
  }
  return target;
}

export function replaceAnnotationSet(input: {
  project: string;
  title?: string;
  annotations: Array<Partial<AgentAnnotation> & { target?: AnnotationTarget }>;
}): AnnotationSet {
  const project = text(input.project);
  if (!project) throw new Error("project 必填");
  const seen = new Set<string>();
  const annotations = (input.annotations || []).map((raw, index) => {
    const id = text(raw.id) || `annotation-${index + 1}`;
    if (seen.has(id)) throw new Error(`Annotation id 重复: ${id}`);
    seen.add(id);
    const message = text(raw.message);
    if (!message) throw new Error(`Annotation ${id} 缺少 message`);
    const inputKind = text(raw.kind);
    if (inputKind && inputKind !== "debug" && inputKind !== "description") {
      throw new Error(`Annotation ${id} kind 无效: ${inputKind}`);
    }
    const kind: AnnotationKind = inputKind === "description" ? "description" : "debug";
    const severity = ["note", "suggestion", "warning"].includes(text(raw.severity))
      ? text(raw.severity) as AnnotationSeverity
      : "suggestion";
    const placement = ["auto", "top", "right", "bottom", "left"].includes(text(raw.placement))
      ? text(raw.placement) as AnnotationPlacement
      : "auto";
    const solutionIds = new Set<string>();
    const solutions = ((raw as Partial<AgentAnnotation>).solutions || []).map((solution, solutionIndex) => {
      const solutionId = text(solution.id) || `solution-${solutionIndex + 1}`;
      if (solutionIds.has(solutionId)) throw new Error(`Annotation ${id} solution id 重复: ${solutionId}`);
      solutionIds.add(solutionId);
      const description = text(solution.description);
      if (!description) throw new Error(`Annotation ${id} solution ${solutionId} 缺少 description`);
      return { id: solutionId, title: text(solution.title) || `方案 ${solutionIndex + 1}`, description };
    });
    if (kind === "description" && solutions.length) {
      throw new Error(`Annotation ${id} 是 description，不能包含 solutions`);
    }
    return {
      id,
      title: text(raw.title) || `注释 ${index + 1}`,
      message,
      kind,
      target: normalizeTarget(raw.target),
      severity,
      placement,
      solutions,
    };
  });
  if (!annotations.length) throw new Error("annotations 至少需要一条");
  const now = Date.now();
  const set: AnnotationSet = {
    id: `annotations-${now}-${++setSequence}`,
    project,
    title: text(input.title) || "Agent 注释",
    createdAt: now,
    annotations,
    selections: {},
  };
  sets.set(project, set);
  return set;
}

export function selectAnnotationSolution(input: { project: string; setId: string; annotationId: string; solutionId: string }): AnnotationSet {
  const project = text(input.project);
  const set = sets.get(project);
  if (!set) throw new Error("当前项目没有 AnnotationSet");
  if (set.id !== text(input.setId)) throw new Error("AnnotationSet 已更新，请刷新后重试");
  const annotation = set.annotations.find((item) => item.id === text(input.annotationId));
  if (!annotation) throw new Error("Annotation 不存在");
  if (annotation.kind === "description") throw new Error("描述注释不能选择方案");
  if (!annotation.solutions.some((item) => item.id === text(input.solutionId))) throw new Error("Solution 不存在");
  const solutionId = text(input.solutionId);
  const selections = { ...set.selections };
  if (selections[annotation.id] === solutionId) delete selections[annotation.id];
  else selections[annotation.id] = solutionId;
  const next = { ...set, selections };
  sets.set(project, next);
  return next;
}

export function getAnnotationSet(project: string): AnnotationSet | null {
  return sets.get(text(project)) || null;
}

export function clearAnnotationSet(project: string): null {
  sets.delete(text(project));
  return null;
}
