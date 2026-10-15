import { validateProject } from "@backend/Workspace/compileProject";
import { publishProjectUpdate } from "@backend/Gateway/projectUpdates";

type JsonRpcId = string | number | null;

function rpcResult(id: JsonRpcId, result: unknown) {
  return { jsonrpc: "2.0", id: id ?? null, result };
}

function rpcError(id: JsonRpcId, code: number, message: string) {
  return { jsonrpc: "2.0", id: id ?? null, error: { code, message } };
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

export function createServeValidate({
  validateProjectFn = validateProject,
  publishFn = publishProjectUpdate,
} = {}) {
  return function serveValidate(
    id: JsonRpcId,
    args: { project?: string; iterationId?: string },
    invalid: (message: string) => unknown,
  ) {
    // G-07: strict type-check before any string operation to avoid toString() side effects
    if (typeof args?.project !== "string" || typeof args?.iterationId !== "string") {
      return invalid("validate_project 需要 string 类型 project 与 iterationId");
    }
    const project = args.project.trim();
    const iterationId = args.iterationId.trim();

    // G-07: missing/invalid params → invalid-params callback (caller uses -32602)
    if (!project || !iterationId) {
      return invalid("validate_project 需要 project 与 iterationId");
    }

    // G-07: unexpected execution exception → JSON-RPC internal-error (-32603), no raw detail
    let validation;
    try {
      validation = validateProjectFn(project);
    } catch {
      return rpcError(id, -32603, `validate_project 执行异常: ${project}`);
    }

    // G-07: missing/assembly failure (ok:false with no diagnostics) → -32001
    if (!validation.ok && validation.errors.length === 0 && validation.warnings.length === 0) {
      return rpcError(id, -32001, `项目无法读取或装配失败: ${project}`);
    }

    // G-07: business failure → ValidationResult with isError:false
    const diagnostics = [...validation.errors, ...validation.warnings];
    if (validation.ok) {
      try {
        publishFn(project);
      } catch {
        return rpcError(id, -32603, `validate_project 发布失败: ${project}`);
      }
    }

    return rpcResult(id, {
      content: [{ type: "text", text: JSON.stringify({ iterationId, ok: validation.ok, diagnostics }) }],
      structuredContent: { iterationId, ok: validation.ok, diagnostics },
      isError: false,
    });
  };
}

// Production default: inject real dependencies
export const serveValidate = createServeValidate();