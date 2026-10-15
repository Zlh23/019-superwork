import { readAnnotationView, selectAnnotationSolution, type AnnotationChoiceRequest, type SourceAnnotation } from "@backend/Workspace/compileProject";

type ReadFn = (project: string) => ReturnType<typeof readAnnotationView>;
type SelectFn = (choice: AnnotationChoiceRequest) => ReturnType<typeof selectAnnotationSolution>;

export function createAnnotationRoute(read: ReadFn, select: SelectFn) {
  function toWireAnnotation(source: SourceAnnotation) {
    const flowTarget = source.viewTargets.find((t) => t.kind === "flow");
    const wire: Record<string, unknown> = {
      annotationKey: source.annotationKey,
      documentTarget: {
        sourceFile: source.sourceMarker.sourceFile,
        anchorRange: { start: source.sourceMarker.anchorRange.startByte, end: source.sourceMarker.anchorRange.endByte },
      },
      message: source.message,
      kind: source.kind,
      title: source.title,
      severity: source.severity,
      placement: source.placement,
      solutions: source.solutions,
      selectedSolutionId: source.selectedSolutionId,
    };
    if (flowTarget) {
      wire.flowTarget = { elementRef: flowTarget.elementRef };
    }
    return wire;
  }

  return {
    async GET(request: Request) {
      const name = new URL(request.url).searchParams.get("project") || "";
      if (!name.trim()) {
        return Response.json({ error: "项目参数缺失或为空" }, { status: 400 });
      }
      try {
        const outcome = read(name);
        if (outcome.ok) {
          const wire = {
            sourceRevision: outcome.value.sourceRevision,
            annotations: outcome.value.annotations.map(toWireAnnotation),
          };
          return Response.json(wire, { status: 200 });
        }
        const statusMap: Record<string, number> = {
          "invalid-project": 400,
          "project-not-found": 404,
          "invalid-annotations": 422,
          "source-error": 500,
        };
        const status = statusMap[outcome.kind] || 500;
        return Response.json({ error: outcome.diagnostics[0] || "批注读取失败", errors: outcome.diagnostics }, { status });
      } catch {
        return Response.json({ error: "批注读取失败" }, { status: 500 });
      }
    },
    async POST(request: Request) {
      let input: unknown;
      try {
        input = await request.json();
      } catch {
        return Response.json({ error: "批注方案选择请求不是有效 JSON" }, { status: 400 });
      }
      if (!input || typeof input !== "object" || Array.isArray(input)) {
        return Response.json({ error: "批注方案选择请求缺少必要字段或格式无效" }, { status: 400 });
      }
      const allowedFields = ["project", "sourceRevision", "annotationKey", "solutionId"];
      const inputObj = input as Record<string, unknown>;
      const hasUnknownField = Object.keys(inputObj).some((key) => !allowedFields.includes(key));
      if (hasUnknownField) {
        return Response.json({ error: "批注方案选择请求包含未知字段" }, { status: 400 });
      }
      const choice = input as Partial<AnnotationChoiceRequest>;
      if (typeof choice.project !== "string" || typeof choice.sourceRevision !== "string"
          || typeof choice.annotationKey !== "string"
          || !(choice.solutionId === null || typeof choice.solutionId === "string")) {
        return Response.json({ error: "批注方案选择请求缺少必要字段或格式无效" }, { status: 400 });
      }
      try {
        const outcome = select(choice as AnnotationChoiceRequest);
        if (outcome.ok) {
          const wire = {
            sourceRevision: outcome.value.sourceRevision,
            annotations: outcome.value.annotations.map(toWireAnnotation),
          };
          return Response.json(wire, { status: 200 });
        }
        const statusMap: Record<string, number> = {
          "invalid-project": 400,
          "project-not-found": 404,
          "conflict": 409,
          "invalid-annotations": 422,
          "validation-error": 422,
          "source-error": 500,
          "write-error": 500,
        };
        const status = statusMap[outcome.kind] || 500;
        const body: Record<string, unknown> = { error: outcome.diagnostics[0] || "批注方案选择失败", errors: outcome.diagnostics };
        if (outcome.sourceRevision) body.sourceRevision = outcome.sourceRevision;
        return Response.json(body, { status });
      } catch {
        return Response.json({ error: "批注方案选择失败" }, { status: 500 });
      }
    },
  };
}

// Production exports wired to Workspace
export const { GET, POST } = createAnnotationRoute(readAnnotationView, selectAnnotationSolution);