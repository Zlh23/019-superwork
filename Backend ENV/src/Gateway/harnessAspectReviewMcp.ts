import { randomUUID } from "node:crypto";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";

function runtimeOrigin(value = process.env.ALPHA_HARNESS_RUNTIME_URL || "http://127.0.0.1:9965") {
  const url = new URL(value);
  if (url.protocol !== "http:" || url.username || url.password || !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname.toLowerCase())) {
    throw new Error("Harness Runtime URL 必须是本机 HTTP 地址");
  }
  return url.origin;
}

export function createHarnessAspectReviewMcpHandler(capabilityToken: string, runtimeUrl?: string) {
  const origin = runtimeOrigin(runtimeUrl);
  const server = new McpServer({ name: "alpha-harness-aspect-review", version: "1.0.0" });
  server.registerTool("aspect_review_append", {
    description: "Aspect 审查角色专用报告工具。将当前只读审查结果追加到本次审查报告的下一项。Aspect 必须使用收到的完整路径；不得重复提交，也不得通过此工具修改项目文件或项目文档。",
    inputSchema: {
      aspectPath: z.string().trim().min(1).max(500).describe("当前正在审查的 Environment.Domain.Aspect 完整路径"),
      result: z.string().trim().min(1).max(40_000).describe("该 Aspect 的只读审查结果，需明确问题证据或说明未发现问题"),
    },
  }, async ({ aspectPath, result }) => {
    try {
      const response = await fetch(new URL("/api/harness", origin), {
        method: "POST",
        headers: { "content-type": "application/json", "x-harness-aspect-review-token": capabilityToken },
        body: JSON.stringify({ action: "aspect-review-append", aspectPath, result }),
        signal: AbortSignal.timeout(30_000),
        cache: "no-store",
      });
      const payload = await response.json() as { error?: string };
      if (!response.ok) throw new Error(payload.error || `Aspect Review Runtime 返回 HTTP ${response.status}`);
      return { content: [{ type: "text" as const, text: JSON.stringify(payload) }] };
    } catch (error) {
      return { isError: true, content: [{ type: "text" as const, text: error instanceof Error ? error.message : String(error) }] };
    }
  });
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: randomUUID });
  const ready = server.connect(transport);
  return { transport, ready, close: async () => { await transport.close(); await server.close(); } };
}
