import { compileProject } from "@backend/Compiler/compileProject";
import { publishProjectUpdate } from "@backend/McpServer/projectUpdates";

type JsonRpcId = string | number | null;

function rpcResult(id: JsonRpcId, result: unknown) {
  return { jsonrpc: "2.0", id: id ?? null, result };
}

export const VALIDATE_PROJECT_TOOL = {
  name: "validate_project",
  description: "重新读取项目目录中的 docs，执行完整文档与 controlled-flow 检测；通过后通知已打开的工作台刷新。",
  inputSchema: {
    type: "object",
    properties: {
      project: { type: "string", description: "projects 根目录下的项目目录名" },
      iterationId: { type: "string", description: "本次 Plan Invocation 的稳定身份" },
    },
    required: ["project", "iterationId"],
  },
};

export function serveValidate(
  id: JsonRpcId,
  args: { project?: string; iterationId?: string },
  invalid: (message: string) => unknown,
) {
  const project = String(args.project || "").trim();
  const iterationId = String(args.iterationId || "").trim();
  if (!project || !iterationId) return invalid("validate_project 需要 project 与 iterationId");

  const compiled = compileProject(project);
  const errors = Array.isArray(compiled.body.errors) ? compiled.body.errors : [compiled.body.error].filter(Boolean);
  const warnings = Array.isArray(compiled.body.warnings) ? compiled.body.warnings : [];
  const ok = compiled.status === 200 && errors.length === 0;
  if (ok) publishProjectUpdate(project);
  const result = { iterationId, ok, diagnostics: [...errors, ...warnings] };
  return rpcResult(id, {
    content: [{ type: "text", text: JSON.stringify(result) }],
    structuredContent: result,
    isError: false,
  });
}
