import { getAnnotationSet } from "../AnnotationStore/store.ts";

type JsonRpcId = string | number | null;
const rpcResult = (id: JsonRpcId, result: unknown) => ({ jsonrpc: "2.0", id: id ?? null, result });

export const READ_ANNOTATION_SELECTIONS_TOOL = {
  name: "read_workspace_annotation_selections",
  description: "读取指定项目当前空间批注、候选解决方案和 Human 已选择的方案。",
  inputSchema: { type: "object", properties: { project: { type: "string" } }, required: ["project"] },
};

export function serveAnnotationSelections(id: JsonRpcId, args: { project?: string }) {
  const project = String(args.project || "").trim();
  if (!project) return rpcResult(id, { content: [{ type: "text", text: JSON.stringify({ ok: false, reason: "project 必填" }) }], isError: true });
  const set = getAnnotationSet(project);
  const view = set ? {
    ok: true, project, setId: set.id, title: set.title,
    annotations: set.annotations.map((annotation) => {
      const selectedSolutionId = set.selections[annotation.id] || null;
      return { id: annotation.id, title: annotation.title, kind: annotation.kind, message: annotation.message, solutions: annotation.solutions, selectedSolutionId, selectedSolution: annotation.solutions.find((item) => item.id === selectedSolutionId) || null };
    }),
  } : { ok: true, project, setId: null, title: "", annotations: [] };
  return rpcResult(id, { content: [{ type: "text", text: JSON.stringify(view) }], isError: false });
}
