import { spawn, type ChildProcess } from "node:child_process";
import { resolve } from "node:path";
import { NextResponse } from "next/server";
import { environmentStartupInfo } from "@/shared/environmentRuntime";

type ManagedProcess = { child: ChildProcess; pid: number };
type RuntimeGlobal = typeof globalThis & { __alphaEnvironmentProcesses?: Map<string, ManagedProcess> };
const runtimeGlobal = globalThis as RuntimeGlobal;
const managedProcesses = runtimeGlobal.__alphaEnvironmentProcesses ??= new Map<string, ManagedProcess>();

async function isRunning(port: number): Promise<boolean> {
  try {
    await fetch(`http://127.0.0.1:${port}/`, { method: "HEAD", cache: "no-store", signal: AbortSignal.timeout(1000) });
    return true;
  } catch {
    return false;
  }
}

function runtimeResponse(name: string, running: boolean) {
  const info = environmentStartupInfo[name];
  const managed = managedProcesses.has(name);
  return NextResponse.json({
    status: running ? "running" : "stopped",
    port: info.port,
    managed,
    canStart: info.managedByWorkbench && !running,
    canStop: info.managedByWorkbench && running && managed,
  }, { headers: { "Cache-Control": "no-store" } });
}

function isLoopback(host: string | null): boolean {
  if (!host) return false;
  try {
    const hostname = new URL(`http://${host}`).hostname.toLowerCase();
    return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]";
  } catch {
    return false;
  }
}

function isLocalControlRequest(request: Request): boolean {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  if (!origin || !isLoopback(host)) return false;
  try {
    return isLoopback(new URL(origin).host);
  } catch {
    return false;
  }
}

export async function GET(request: Request) {
  const name = new URL(request.url).searchParams.get("name") || "";
  const info = environmentStartupInfo[name];
  if (!info) return NextResponse.json({ status: "unknown" }, { headers: { "Cache-Control": "no-store" } });
  return runtimeResponse(name, await isRunning(info.port));
}

export async function POST(request: Request) {
  if (!isLocalControlRequest(request)) return NextResponse.json({ error: "仅允许从本机工作台控制 Environment" }, { status: 403 });

  let input: { name?: unknown; action?: unknown };
  try {
    input = await request.json() as typeof input;
  } catch {
    return NextResponse.json({ error: "请求内容无效" }, { status: 400 });
  }
  const name = typeof input.name === "string" ? input.name : "";
  const action = input.action;
  const info = environmentStartupInfo[name];
  if (!info || (action !== "start" && action !== "stop")) return NextResponse.json({ error: "Environment 或操作无效" }, { status: 400 });
  if (!info.managedByWorkbench) return NextResponse.json({ error: "当前工作台不能控制自身 UI 服务" }, { status: 409 });

  const running = await isRunning(info.port);
  const managedProcess = managedProcesses.get(name);
  if (action === "start") {
    if (running) return runtimeResponse(name, true);
    if (managedProcess) {
      return NextResponse.json({ status: "checking", port: info.port, managed: true, canStart: false, canStop: false }, { status: 202, headers: { "Cache-Control": "no-store" } });
    }

    const root = resolve(process.cwd(), "..");
    const directory = name === "Backend ENV"
      ? resolve(root, "Backend ENV")
      : name === "Diagram Demo Environment"
        ? resolve(root, ".Demo", "Diagram Demo Environment")
        : null;
    if (!directory) return NextResponse.json({ error: "Environment 启动目录未配置" }, { status: 400 });
    const child = spawn("npm", ["run", "dev"], {
      cwd: directory,
      detached: process.platform !== "win32",
      stdio: "ignore",
      windowsHide: true,
      shell: process.platform === "win32",
    });
    if (!child.pid) return NextResponse.json({ error: "启动服务进程失败" }, { status: 500 });
    const managed: ManagedProcess = { child, pid: child.pid };
    managedProcesses.set(name, managed);
    child.once("error", () => { if (managedProcesses.get(name) === managed) managedProcesses.delete(name); });
    child.once("exit", () => { if (managedProcesses.get(name) === managed) managedProcesses.delete(name); });
    child.unref();

    for (let attempt = 0; attempt < 25; attempt++) {
      if (await isRunning(info.port)) return runtimeResponse(name, true);
      if (child.exitCode !== null) break;
      await new Promise((resolveDelay) => setTimeout(resolveDelay, 200));
    }
    if (managedProcesses.get(name) === managed) managedProcesses.delete(name);
    try {
      if (process.platform === "win32") child.kill("SIGTERM");
      else process.kill(-child.pid, "SIGTERM");
    } catch { /* The launcher may already have exited. */ }
    return NextResponse.json({ error: "启动命令已执行，但服务未能在 5 秒内就绪" }, { status: 500 });
  }

  if (!running) {
    managedProcesses.delete(name);
    return runtimeResponse(name, false);
  }
  if (!managedProcess) return NextResponse.json({ error: "服务正在运行，但不是由此工作台启动，不能从这里关闭" }, { status: 409 });

  try {
    if (process.platform === "win32") managedProcess.child.kill("SIGTERM");
    else process.kill(-managedProcess.pid, "SIGTERM");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ESRCH") return NextResponse.json({ error: "无法关闭受管理的服务进程" }, { status: 500 });
  }

  for (let attempt = 0; attempt < 25; attempt++) {
    if (!await isRunning(info.port)) {
      managedProcesses.delete(name);
      return runtimeResponse(name, false);
    }
    await new Promise((resolveDelay) => setTimeout(resolveDelay, 200));
  }
  return NextResponse.json({ error: "已发送关闭信号，但服务仍在响应" }, { status: 500 });
}
