const RETIRED_MESSAGE =
  "clear_workspace_annotations 已退役：Agent 批注现在记录在源码中的 workspace-annotation marker 与 workspace-annotations YAML block；请使用源码编辑清除批注，而不是本 MCP 工具。";

export const CLEAR_WORKSPACE_ANNOTATIONS_TOOL = {
  name: "clear_workspace_annotations",
  description:
    "（已退役）旧 AnnotationSet 清除工具；保留描述以便 G-04 清理注册。Agent 批注应使用源码编辑。",
  inputSchema: {
    type: "object",
    properties: {
      project: { type: "string" },
    },
    required: ["project"],
  },
};

type ClearArgs = {
  project?: string;
};

export function serveClearAnnotations(id: string | number | null, args: ClearArgs) {
  return {
    jsonrpc: "2.0",
    id: id ?? null,
    result: {
      content: [{ type: "text", text: JSON.stringify({ ok: false, reason: RETIRED_MESSAGE }) }],
      isError: true,
    },
  };
}
