import { createHash } from "node:crypto";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";

type ToolServer = Pick<McpServer, "registerTool">;

type HarnessReadToolDependencies = {
  projectSchema: { project: z.ZodString };
  run: <T>(operation: () => T | Promise<T>) => Promise<CallToolResult>;
  readProject: (project: string) => { data: any };
  requiredText: (value: any, name: string) => string;
  resolveHarnessProjectTextFile: (project: string, path: string) => { content: string };
};

export function registerHarnessReadTools(server: ToolServer, dependencies: HarnessReadToolDependencies) {
  server.registerTool("read_document", {
    description: "读取当前项目的 Alpha Workspace 文档，不包含版本历史。",
    inputSchema: { ...dependencies.projectSchema },
  }, (args) => dependencies.run(() => {
    const { data } = dependencies.readProject(args.project);
    const { versionHistory: _versionHistory, ...document } = data;
    return document;
  }));

  server.registerTool("read_source", {
    description: "读取项目内的文本文件，包括源码、测试、根目录清单和配置。文件路径相对于项目根目录；拒绝 Alpha 元数据、依赖/构建目录、凭证、二进制文件和符号链接。单文件上限 250 KB。",
    inputSchema: {
      ...dependencies.projectSchema,
      path: z.string().min(1).describe("项目根目录下的 POSIX 文件路径，可读取源码、测试、清单与配置"),
      startLine: z.number().int().positive().optional().describe("文件起始行，默认 1"),
      endLine: z.number().int().positive().optional().describe("文件结束行，默认文件末尾"),
    },
  }, (args) => dependencies.run(() => {
    const sourcePath = dependencies.requiredText(args.path, "path");
    const { content } = dependencies.resolveHarnessProjectTextFile(args.project, sourcePath);
    const lines = content.split("\n");
    const start = args.startLine ?? 1;
    const end = Math.min(args.endLine ?? lines.length, lines.length);
    if (start > end) throw new Error("startLine 必须小于或等于 endLine");
    return {
      path: sourcePath,
      sha256: createHash("sha256").update(content).digest("hex"),
      startLine: start,
      endLine: end,
      totalLines: lines.length,
      content: lines.slice(start - 1, end).map((line, index) => `${start + index}: ${line}`).join("\n"),
    };
  }));
}
