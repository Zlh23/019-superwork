import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { safeProjectDir } from "@backend/Workspace/projectPath";
import { loadLocalEnvironment } from "@backend/Gateway/loadLocalEnvironment";
import { configureLocalModel, getChatModelOptions, getChatRuntimeStatus, logoutCodex, sendChatMessage, startCodexLogin, testLocalModel } from "@backend/Gateway/harnessChatRuntime";

type UiAction = "list" | "get" | "create" | "answer" | "resolve" | "withdraw" | "codex-login" | "codex-logout" | "local-model-save" | "local-model-test" | "local-model-clear" | "chat";
type UiRequest = { action: UiAction; ticket_id?: string; title?: string; description?: string; question_id?: string; answer?: string; config?: unknown; provider?: "codex" | "local"; conversation_id?: string; message?: string; model?: string; configuration?: string };

function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

function resolveHarness(project: string) {
  const root = safeProjectDir(project);
  if (!root) return null;
  const environment = path.join(root, "Codex Harness Runtime");
  try {
    if (!fs.statSync(environment).isDirectory()) return null;
  } catch {
    return null;
  }
  return { root, environment, executable: path.join(environment, "target", "debug", "harness_ui_api") };
}

function ticketStoreConfig() {
  loadLocalEnvironment();
  const dataDir = process.env.HARNESS_MCP_DATA_DIR?.trim() || "";
  if (!dataDir || !path.isAbsolute(dataDir)) return { dataDir: "", ready: false };
  try {
    const resolved = fs.realpathSync(dataDir);
    return { dataDir: resolved, ready: fs.statSync(resolved).isDirectory() };
  } catch {
    return { dataDir, ready: false };
  }
}

async function invoke(executable: string, dataDir: string, payload: UiRequest): Promise<Response> {
  if (!fs.existsSync(executable)) return json({ error: "Harness 用户端 API 尚未构建；请先构建 Codex Harness Runtime 的 harness_ui_api。" }, 503);
  const child = spawn(executable, [], {
    env: { PATH: process.env.PATH || "/usr/bin:/bin", HOME: process.env.HOME || "", HARNESS_MCP_DATA_DIR: dataDir },
    stdio: ["pipe", "pipe", "pipe"],
    windowsHide: true,
  });
  let stdout = "";
  let stderr = "";
  let settled = false;
  return await new Promise<Response>((resolve) => {
    const finish = (response: Response) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(response);
    };
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      finish(json({ error: "Harness 操作超时" }, 504));
    }, 15000);
    child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
      stdout += chunk;
      if (stdout.length > 2_000_000) {
        child.kill("SIGKILL");
        finish(json({ error: "Harness 响应超过大小限制" }, 502));
      }
    });
    child.stderr.setEncoding("utf8").on("data", (chunk: string) => { stderr = (stderr + chunk).slice(-4000); });
    child.once("error", (error) => finish(json({ error: `无法启动 Harness 用户端 API：${error.message}` }, 503)));
    child.once("close", (code) => {
      if (settled) return;
      try {
        const result = JSON.parse(stdout.trim()) as { ok?: boolean; data?: unknown; error?: string };
        finish(result.ok ? json(result.data) : json({ error: result.error || "Harness 操作失败" }, 400));
      } catch {
        finish(json({ error: code === 0 ? "Harness 返回了无效响应" : `Harness API 退出异常${stderr ? `：${stderr.trim()}` : `（${code ?? "unknown"}）`}` }, 502));
      }
    });
    child.stdin.end(JSON.stringify(payload));
  });
}

export async function getHarnessUi(request: Request) {
  const params = new URL(request.url).searchParams;
  const project = params.get("project") || "";
  const harness = resolveHarness(project);
  if (!harness) return json({ error: "当前项目没有 Codex Harness Runtime Environment" }, 404);
  const data = ticketStoreConfig();
  const status = {
    project,
    environment: harness.environment,
    repositoryConfigured: !!process.env.HARNESS_MCP_REPOSITORY_ROOT,
    managedWorktreeConfigured: !!process.env.HARNESS_MCP_MANAGED_WORKTREE_ROOT,
    dataDirectoryConfigured: data.ready,
    userApiBuilt: fs.existsSync(harness.executable),
    ready: data.ready && fs.existsSync(harness.executable),
  };
  const action = params.get("action") || "status";
  if (action === "status") return json({ status });
  if (action === "assistant") return json({ assistant: await getChatRuntimeStatus() });
  if (action === "models") {
    const provider = params.get("provider");
    if (provider !== "codex" && provider !== "local") return json({ error: "请选择 ChatGPT 或本地模型服务商" }, 400);
    try { return json(await getChatModelOptions(provider)); }
    catch (error) { return json({ models: [], error: error instanceof Error ? error.message : "读取模型目录失败" }, 400); }
  }
  if (action === "local-model-test") {
    try { return json(await testLocalModel()); }
    catch (error) { return json({ error: error instanceof Error ? error.message : "本地模型连接测试失败" }, 400); }
  }
  if (!data.ready) return json({ error: "Harness 工单数据目录未配置或不可读取；请将 Backend 与 Agent 的 HARNESS_MCP_DATA_DIR 指向同一现有目录。", status }, 503);
  if (action === "list") return invoke(harness.executable, data.dataDir, { action: "list" });
  if (action === "get") {
    const ticketId = params.get("ticketId") || "";
    if (!ticketId) return json({ error: "缺少 ticketId" }, 400);
    return invoke(harness.executable, data.dataDir, { action: "get", ticket_id: ticketId });
  }
  return json({ error: "不支持的查询操作" }, 400);
}

export async function postHarnessUi(request: Request) {
  const body = await request.json().catch(() => null) as Partial<UiRequest> | null;
  if (!body || typeof body !== "object") return json({ error: "请求体必须是 JSON 对象" }, 400);
  const action = body.action;
  if (!["create", "answer", "resolve", "withdraw", "codex-login", "codex-logout", "local-model-save", "local-model-test", "local-model-clear", "chat"].includes(String(action))) return json({ error: "不支持的 Harness 操作" }, 400);
  const project = new URL(request.url).searchParams.get("project") || "";
  const harness = resolveHarness(project);
  if (!harness) return json({ error: "当前项目没有 Codex Harness Runtime Environment" }, 404);
  if (action === "codex-login" || action === "codex-logout" || action === "local-model-save" || action === "local-model-test" || action === "local-model-clear" || action === "chat") {
    try {
      if (action === "codex-login") return json({ login: await startCodexLogin() });
      if (action === "codex-logout") return json({ assistant: { codex: await logoutCodex() } });
      if (action === "local-model-save") return json({ local: await configureLocalModel(body.config) });
      if (action === "local-model-test") return json(await testLocalModel(body.config));
      if (action === "local-model-clear") {
        const { clearLocalModel } = await import("@backend/Gateway/harnessChatRuntime");
        await clearLocalModel();
        return json({ local: { configured: false } });
      }
      if (typeof body.message !== "string" || body.message.length > 40_000 || (body.provider !== "codex" && body.provider !== "local")) return json({ error: "聊天消息或模型类型无效" }, 400);
      if (body.model !== undefined && (typeof body.model !== "string" || body.model.length > 200)) return json({ error: "模型名称无效" }, 400);
      if (body.configuration !== undefined && (typeof body.configuration !== "string" || body.configuration.length > 80)) return json({ error: "模型配置无效" }, 400);
      const encoder = new TextEncoder();
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          const write = (event: Record<string, unknown>) => controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
          void sendChatMessage({ provider: body.provider!, conversationId: body.conversation_id || "", message: body.message!, model: body.model, configuration: body.configuration, projectDir: fs.realpathSync(harness.root) }, write, request.signal)
            .catch((error) => write({ type: "error", error: error instanceof Error ? error.message : "聊天请求失败" }))
            .finally(() => controller.close());
        },
        cancel() { /* request.signal interrupts the underlying turn/request */ },
      });
      return new Response(stream, { headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-store, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" } });
    } catch (error) {
      return json({ error: error instanceof Error ? error.message : "Harness 连接设置操作失败" }, 400);
    }
  }
  const data = ticketStoreConfig();
  if (!data.ready) return json({ error: "Harness 工单数据目录未配置或不可读取；请将 Backend 与 Agent 的 HARNESS_MCP_DATA_DIR 指向同一现有目录。" }, 503);
  const allowed: UiRequest = { action: action as UiAction };
  for (const key of ["ticket_id", "title", "description", "question_id", "answer"] as const) {
    const value = body[key];
    if (value !== undefined) {
      if (typeof value !== "string" || value.length > 200_000) return json({ error: `${key} 必须是 20 万字符以内的字符串` }, 400);
      allowed[key] = value;
    }
  }
  return invoke(harness.executable, data.dataDir, allowed);
}
