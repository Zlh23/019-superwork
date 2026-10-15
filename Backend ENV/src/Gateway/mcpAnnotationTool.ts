const RETIRED_MESSAGE =
  "annotate_workspace 已退役：Agent 批注现在记录在源码中的 workspace-annotation marker 与 workspace-annotations YAML block；请使用源码编辑提交批注，而不是本 MCP 工具。";

export const ANNOTATE_WORKSPACE_TOOL = {
  name: "annotate_workspace",
  description:
    "（已退役）旧 AnnotationSet 提交工具；保留描述以便 G-04 清理注册。Agent 批注应使用源码编辑。",
  inputSchema: {
    type: "object",
    properties: {
      project: { type: "string" },
      title: { type: "string" },
      annotations: { type: "array", items: { type: "object" } },
    },
    required: ["project", "annotations"],
  },
};

type AnnotationArgs = {
  project?: string;
  title?: string;
  annotations?: Array<{ [k: string]: unknown }>;
};

export function serveAnnotations(id: string | number | null, args: AnnotationArgs) {
  return {
    jsonrpc: "2.0",
    id: id ?? null,
    result: {
      content: [{ type: "text", text: JSON.stringify({ ok: false, reason: RETIRED_MESSAGE }) }],
      isError: true,
    },
  };
}
