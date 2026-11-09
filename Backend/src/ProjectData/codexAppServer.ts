import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";

type JsonRpcMessage = {
  id?: string | number;
  method?: string;
  params?: Record<string, unknown>;
  result?: unknown;
  error?: { code?: number; message?: string; data?: unknown };
};

type PendingRequest = {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  timer: NodeJS.Timeout;
};

export type CodexNotification = { method: string; params?: Record<string, unknown> };

export const PROJECT_AGENT_MCP_SERVER_NAME = "superwork_core";
export const PROJECT_AGENT_MCP_TOOLS = [
  "read_project_map",
  "read_entity",
  "apply_project_patch",
  "search_project",
  "list_project_launch_versions",
  "read_project_launch_plan",
  "read_project_roadmap",
  "apply_project_roadmap_patch",
  "read_current_project_test_status",
  "run_project_tests",
  "list_project_test_runs",
  "read_project_test_run",
  "resolve_test_review",
] as const;

function projectAgentMcpConfigOverride(): string {
  const tools = PROJECT_AGENT_MCP_TOOLS.map(tool => `"${tool}"`).join(",");
  return `mcp_servers.${PROJECT_AGENT_MCP_SERVER_NAME}={url="http://127.0.0.1:9664/api/mcp",enabled=true,required=true,enabled_tools=[${tools}],default_tools_approval_mode="approve",startup_timeout_sec=10}`;
}

export class CodexAppServerError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "CodexAppServerError";
  }
}

/** A Codex CLI app-server process used for model discovery or a task-scoped thread connection. */
export class CodexAppServerClient {
  private readonly child: ChildProcessWithoutNullStreams;
  private readonly pending = new Map<string, PendingRequest>();
  private readonly listeners = new Set<(notification: CodexNotification) => void>();
  private nextId = 0;
  private buffer = "";
  private stderr = "";
  private closed = false;

  private constructor(child: ChildProcessWithoutNullStreams) {
    this.child = child;
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => this.readStdout(chunk));
    child.stderr.on("data", (chunk: string) => {
      this.stderr = `${this.stderr}${chunk}`.slice(-4_000);
    });
    child.on("error", error => this.failAll(new CodexAppServerError("无法启动 Codex CLI app-server", { cause: error })));
    child.on("exit", (code, signal) => {
      if (!this.closed) {
        const detail = this.stderr.trim();
        const suffix = detail ? `：${detail.slice(-800)}` : "";
        this.failAll(new CodexAppServerError(`Codex CLI app-server 已退出（${(signal || code) ?? "未知状态"}）${suffix}`));
      }
    });
  }

  static async start(options: { cwd: string; executable?: string; spawnProcess?: typeof spawn }): Promise<CodexAppServerClient> {
    const spawnProcess = options.spawnProcess ?? spawn;
    const child = spawnProcess(options.executable ?? "codex", ["app-server", "--stdio", "-c", projectAgentMcpConfigOverride()], {
      cwd: options.cwd,
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
    });
    const client = new CodexAppServerClient(child);
    try {
      await client.request("initialize", {
        clientInfo: { name: "019-superwork", title: "019 Superwork", version: "1.9.0-alpha" },
        capabilities: { experimentalApi: true },
      });
      client.notify("initialized", {});
      return client;
    } catch (error) {
      await client.close();
      if (error instanceof CodexAppServerError) throw error;
      throw new CodexAppServerError(error instanceof Error ? error.message : String(error), { cause: error });
    }
  }

  onNotification(listener: (notification: CodexNotification) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  request<T = unknown>(method: string, params: Record<string, unknown>, timeoutMs = 15_000): Promise<T> {
    if (this.closed || this.child.killed) return Promise.reject(new CodexAppServerError("Codex CLI app-server 未运行"));
    const id = this.nextId++;
    const key = String(id);
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(key);
        reject(new CodexAppServerError(`Codex CLI 请求超时：${method}`));
      }, timeoutMs);
      this.pending.set(key, { resolve: value => resolve(value as T), reject, timer });
      this.write({ id, method, params });
    });
  }

  notify(method: string, params: Record<string, unknown>): void {
    if (!this.closed) this.write({ method, params });
  }

  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    this.failAll(new CodexAppServerError("Codex CLI app-server 已关闭"));
    this.child.stdin.end();
    if (this.child.exitCode === null && !this.child.killed) {
      const exited = new Promise<void>(resolve => this.child.once("exit", () => resolve()));
      await Promise.race([exited, new Promise<void>(resolve => setTimeout(resolve, 1_000))]);
      if (this.child.exitCode === null) this.child.kill("SIGTERM");
    }
  }

  private write(message: Record<string, unknown>): void {
    try {
      this.child.stdin.write(`${JSON.stringify(message)}\n`);
    } catch (error) {
      this.failAll(new CodexAppServerError("无法向 Codex CLI app-server 发送请求", { cause: error }));
    }
  }

  private readStdout(chunk: string): void {
    this.buffer += chunk;
    if (this.buffer.length > 8_000_000) {
      this.failAll(new CodexAppServerError("Codex CLI app-server 响应超过大小限制"));
      this.child.kill("SIGTERM");
      return;
    }
    let newline = this.buffer.indexOf("\n");
    while (newline >= 0) {
      const line = this.buffer.slice(0, newline).trim();
      this.buffer = this.buffer.slice(newline + 1);
      if (line) this.readMessage(line);
      newline = this.buffer.indexOf("\n");
    }
  }

  private readMessage(line: string): void {
    let message: JsonRpcMessage;
    try { message = JSON.parse(line) as JsonRpcMessage; }
    catch { return; }
    if (message.id !== undefined && message.method) {
      this.answerServerRequest(message);
      return;
    }
    if (message.id !== undefined) {
      const pending = this.pending.get(String(message.id));
      if (!pending) return;
      this.pending.delete(String(message.id));
      clearTimeout(pending.timer);
      if (message.error) pending.reject(new CodexAppServerError(message.error.message || "Codex CLI 请求失败"));
      else pending.resolve(message.result);
      return;
    }
    if (message.method) {
      const notification = { method: message.method, params: message.params };
      for (const listener of this.listeners) listener(notification);
    }
  }

  private answerServerRequest(message: JsonRpcMessage): void {
    const result = message.method === "item/commandExecution/requestApproval" || message.method === "item/fileChange/requestApproval"
      ? { decision: "decline" }
      : message.method === "item/tool/requestUserInput"
        ? { answers: {} }
        : undefined;
    if (result) this.write({ id: message.id, result });
    else this.write({ id: message.id, error: { code: -32601, message: "此会话不支持该 Codex CLI 交互请求" } });
    for (const listener of this.listeners) listener({ method: "codex/serverRequest", params: { method: message.method } });
  }

  private failAll(error: Error): void {
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timer);
      pending.reject(error);
    }
    this.pending.clear();
  }
}
