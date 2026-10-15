const RETIRED_MESSAGE =
  "read_workspace_annotation_selections 已退役：Agent 批注现在记录在源码中的 workspace-annotation marker 与 workspace-annotations YAML block；请直接在项目文件中查看批注与方案选择，而不是调用本 MCP 工具。";

export const READ_ANNOTATION_SELECTIONS_TOOL = {
  name: "read_workspace_annotation_selections",
  description:
    "（已退役）旧 AnnotationSet 读取工具；保留描述以便 G-04 清理注册。批注事实现在在项目源码中。",
  inputSchema: {
    type: "object",
    properties: {
      project: { type: "string" },
    },
    required: ["project"],
  },
};

type ReadSelectionArgs = {
  project?: string;
};

export function serveAnnotationSelections(id: string | number | null, args: ReadSelectionArgs) {
  return {
    jsonrpc: "2.0",
    id: id ?? null,
    result: {
      content: [{ type: "text", text: JSON.stringify({ ok: false, reason: RETIRED_MESSAGE }) }],
      isError: true,
    },
  };
}
