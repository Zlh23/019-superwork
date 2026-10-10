import {
  replaceAnnotationSet,
  type AgentAnnotation,
} from "@backend/AnnotationStore/store";
import { validateAnnotationTarget } from "@backend/AnnotationStore/targetValidation";
import { compileProject } from "@backend/Compiler/compileProject";

type JsonRpcId = string | number | null;

function rpcResult(id: JsonRpcId, result: unknown) {
  return { jsonrpc: "2.0", id: id ?? null, result };
}

export const ANNOTATE_WORKSPACE_TOOL = {
  name: "annotate_workspace",
  description: "在 My AI Workspace 提交一组空间批注。目标必须使用 Environment/Domain/内部文件/Interface/Stage 等语义身份，不能提交像素坐标。",
  inputSchema: {
    type: "object",
    properties: {
      project: { type: "string", description: "项目目录名" },
      title: { type: "string", description: "本轮批注集合标题" },
      annotations: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: { type: "string" },
            title: { type: "string" },
            message: { type: "string" },
            kind: { type: "string", enum: ["debug", "description"] },
            severity: { type: "string", enum: ["note", "suggestion", "warning"] },
            placement: { type: "string", enum: ["auto", "top", "right", "bottom", "left"] },
            solutions: {
              type: "array",
              items: {
                type: "object",
                properties: { id: { type: "string" }, title: { type: "string" }, description: { type: "string" } },
                required: ["description"],
              },
            },
            target: {
              type: "object",
              properties: {
                environment: { type: "string" },
                domain: { type: "string" },
                internalFile: { type: "string" },
                interface: { type: "string" },
                stage: { type: "string" },
                elementId: { type: "string" },
                flowElementId: { type: "string", description: "Control Flow 元素的稳定语义 id；必须同时提供 stage" },
                stepId: { type: "string", description: "Interface 原始步骤的稳定 id；必须同时提供 Environment/Domain/Interface" },
              },
            },
          },
          required: ["message", "target"],
        },
      },
    },
    required: ["project", "annotations"],
  },
};

export function serveAnnotations(id: JsonRpcId, args: {
  project?: string;
  title?: string;
  annotations?: Array<Partial<AgentAnnotation>>;
}) {
  try {
    const project = String(args.project || "").trim();
    const compiled = compileProject(project);
    if (compiled.status !== 200) throw new Error(String(compiled.body.error || `项目无法读取: ${project}`));
    for (const [index, annotation] of (args.annotations || []).entries()) {
      const annotationId = String(annotation.id || `annotation-${index + 1}`);
      const reason = validateAnnotationTarget(annotation.target || {}, compiled.body);
      if (reason) throw new Error(`Annotation ${annotationId} target 无效：${reason}`);
    }
    const set = replaceAnnotationSet({
      project,
      title: args.title,
      annotations: args.annotations || [],
    });
    return rpcResult(id, {
      content: [{ type: "text", text: JSON.stringify({ ok: true, setId: set.id, count: set.annotations.length }) }],
      isError: false,
    });
  } catch (error) {
    return rpcResult(id, {
      content: [{ type: "text", text: JSON.stringify({ ok: false, reason: String((error as Error).message || error) }) }],
      isError: true,
    });
  }
}
