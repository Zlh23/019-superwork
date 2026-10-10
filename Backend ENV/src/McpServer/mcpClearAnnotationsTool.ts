import { clearAnnotationSet, getAnnotationSet } from "../AnnotationStore/store.ts";

type JsonRpcId = string | number | null;

function rpcResult(id: JsonRpcId, result: unknown) {
  return { jsonrpc: "2.0", id: id ?? null, result };
}

export const CLEAR_WORKSPACE_ANNOTATIONS_TOOL = {
  name: "clear_workspace_annotations",
  description: "清除指定 My AI Workspace 项目的当前空间批注集合。操作幂等，不影响其他项目。",
  inputSchema: {
    type: "object",
    properties: {
      project: { type: "string", description: "项目目录名" },
    },
    required: ["project"],
  },
};

export function serveClearAnnotations(id: JsonRpcId, args: { project?: string }) {
  const project = String(args.project || "").trim();
  if (!project) {
    return rpcResult(id, {
      content: [{ type: "text", text: JSON.stringify({ ok: false, reason: "project 必填" }) }],
      isError: true,
    });
  }
  const previous = getAnnotationSet(project);
  clearAnnotationSet(project);
  return rpcResult(id, {
    content: [{
      type: "text",
      text: JSON.stringify({
        ok: true,
        cleared: Boolean(previous),
        setId: previous?.id || null,
        count: previous?.annotations.length || 0,
      }),
    }],
    isError: false,
  });
}
