import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import net from "node:net";
import { fileURLToPath } from "node:url";
import path from "node:path";
import process from "node:process";
import nextEnv from "@next/env";

const uiDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../");
const projectRoot = path.dirname(uiDir);
const backendDir = path.join(projectRoot, "Backend");
nextEnv.loadEnvConfig(backendDir);
const projectName = process.env.SUPERWORK_PROJECT || "019-superwork";
const nextCli = path.join(uiDir, "node_modules", "next", "dist", "bin", "next");
const electronCli = path.join(uiDir, "node_modules", "electron", "cli.js");
const backendPort = Number(process.env.BACKEND_PORT || "9666");
const backendUrl = process.env.SUPERWORK_BACKEND_URL || `http://127.0.0.1:${backendPort}`;
const backendEntry = path.join(backendDir, "src", "boot.mjs");
const defaultUiPort = Number(process.env.UI_PORT || "9664");
const requestedUiUrl = process.env.SUPERWORK_UI_URL || `http://127.0.0.1:${defaultUiPort}`;
const uiUrl = normalizeUiUrl(requestedUiUrl, defaultUiPort);
const uiPort = Number(process.env.UI_PORT || uiUrl.port || defaultUiPort);
const serviceEnv = { ...process.env };
serviceEnv.SUPERWORK_PROJECTS_ROOT ||= path.dirname(projectRoot);
serviceEnv.SUPERWORK_TEST_RESULTS_ROOT ||= path.join(uiDir, "test-results");
serviceEnv.BACKEND_PORT = String(backendPort);
serviceEnv.SUPERWORK_BACKEND_URL ||= backendUrl;
const ownedChildren = new Set();
let shuttingDown = false;

function normalizeUiUrl(value, fallbackPort) {
  const url = new URL(value);
  if (url.protocol !== "http:" || !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)) {
    throw new Error("桌面工作台的 UI 地址必须是本机 HTTP 地址。");
  }
  if (url.username || url.password) throw new Error("UI 地址不能包含用户名或密码。");
  if (!url.port) url.port = String(fallbackPort);
  url.pathname = "/";
  url.search = "";
  url.hash = "";
  return url;
}

function assertDesktopSession() {
  if (process.platform === "linux" && !process.env.DISPLAY && !process.env.WAYLAND_DISPLAY) {
    throw new Error("桌面工作台需要可用的图形桌面会话。");
  }
}

function portIsListening(url) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host: url.hostname, port: Number(url.port || 80) });
    const finish = (listening) => {
      socket.destroy();
      resolve(listening);
    };
    socket.setTimeout(1000);
    socket.once("connect", () => finish(true));
    socket.once("error", () => finish(false));
    socket.once("timeout", () => finish(false));
  });
}

async function uiIsReady() {
  // A Next.js root request can trigger a large first compile. Do not use
  // repeated HTTP probes as a readiness check; an open TCP listener is enough
  // to let Electron own the first real page load and display its errors.
  return portIsListening(uiUrl);
}

async function backendIsReady() {
  try {
    const response = await fetch(new URL("/health", backendUrl), { signal: AbortSignal.timeout(500) });
    const body = await response.json();
    return response.ok && body.service === "019-superwork-backend" && body.status === "ready";
  } catch {
    return false;
  }
}

function assertDependencies() {
  const required = [
    ["Next.js", nextCli, uiDir],
    ["Electron", electronCli, uiDir],
    ["Backend tsx", path.join(backendDir, "node_modules", "tsx", "package.json"), backendDir],
    ["Backend MCP handler", path.join(backendDir, "node_modules", "mcp-handler", "package.json"), backendDir],
    ["Backend MCP SDK", path.join(backendDir, "node_modules", "@modelcontextprotocol", "server", "package.json"), backendDir],
    ["Backend Zod", path.join(backendDir, "node_modules", "zod", "package.json"), backendDir],
  ];
  for (const [label, file, environmentDir] of required) {
    if (!existsSync(file)) throw new Error(`${label} 依赖不存在：请先在「${path.basename(environmentDir)}」安装依赖。`);
  }
}

function spawnOwned(label, command, args, cwd, env = process.env, { detached = true } = {}) {
  const child = spawn(command, args, {
    cwd,
    env,
    stdio: "inherit",
    detached: detached && process.platform !== "win32",
  });
  child.label = label;
  child.groupLeader = detached && process.platform !== "win32";
  ownedChildren.add(child);
  child.once("error", (error) => {
    console.error(`[desktop] 无法启动 ${label}：${error.message}`);
    if (!shuttingDown) void shutdown(1);
  });
  child.once("exit", (code, signal) => {
    ownedChildren.delete(child);
    if (!shuttingDown) {
      if (label === "Electron Desktop") console.log("[desktop] 桌面窗口已关闭。");
      else console.error(`[desktop] ${label} 已退出（${signal || code}）。`);
      void shutdown(code && code !== 0 ? code : 0);
    }
  });
  return child;
}

async function waitUntilReady(label, ready, child = null, timeoutMs = 90_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (child && (child.exitCode !== null || child.signalCode !== null)) throw new Error(`${label} 启动进程已提前退出。`);
    if (await ready()) return;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error(`${label} 未在 ${Math.round(timeoutMs / 1000)} 秒内就绪。${child ? "" : "端口已有进程监听；没有重复启动第二个服务。"}`);
}

function stopOwned(child, signal = "SIGTERM") {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  try {
    if (process.platform !== "win32" && child.pid && child.pid !== process.pid) {
      process.kill(child.groupLeader ? -child.pid : child.pid, signal);
    } else {
      child.kill(signal);
    }
  } catch (error) {
    if (error?.code !== "ESRCH") console.warn(`[desktop] 停止 ${child.label} 失败：${error.message}`);
  }
}

async function shutdown(exitCode = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  const children = [...ownedChildren];
  for (const child of children) stopOwned(child);
  await Promise.race([
    Promise.all(children.map((child) => new Promise((resolve) => {
      if (child.exitCode !== null || child.signalCode !== null) return resolve();
      child.once("exit", resolve);
    }))),
    new Promise((resolve) => setTimeout(resolve, 5000)),
  ]);
  for (const child of children) stopOwned(child, "SIGKILL");
  process.exit(exitCode);
}

async function preflight() {
  assertDesktopSession();
  assertDependencies();
  const uiReady = await uiIsReady();
  console.log("[desktop] 图形桌面会话与 Electron/Next 依赖可用。");
  console.log(`[desktop] UI：${uiReady ? "复用运行中浏览器开发服务" : "将按需启动"}`);
  console.log(`[desktop] Backend：${await backendIsReady() ? "复用运行中服务" : "将按需启动"}`);
  console.log("[desktop] 项目数据由独立 Backend HTTP 服务提供；桌面入口管理 Backend、UI 与 Electron 生命周期。");
}

async function run() {
  assertDesktopSession();
  assertDependencies();

  if (!await backendIsReady()) {
    const backend = spawnOwned("Backend", process.execPath, ["--import", "tsx/esm", backendEntry], backendDir, serviceEnv);
    await waitUntilReady("Backend", backendIsReady, backend);
  } else {
    console.log("[desktop] 复用已运行的 Backend HTTP 服务。");
  }

  if (!await uiIsReady()) {
    if (await portIsListening(uiUrl)) {
      console.log(`[desktop] UI 端口 ${uiPort} 已被占用，复用现有服务并由桌面窗口加载页面。`);
    } else {
      const ui = spawnOwned("UI", process.execPath, [nextCli, "dev", "--hostname", "127.0.0.1", "--port", String(uiPort)], uiDir, serviceEnv);
      await waitUntilReady("UI", uiIsReady, ui);
    }
  } else {
    console.log("[desktop] 复用已运行的浏览器开发服务。");
  }

  const desktop = spawnOwned("Electron Desktop", process.execPath, [electronCli, path.join(uiDir, "src", "WorkspaceLayout", "Desktop", "main.cjs")], uiDir, {
    ...process.env,
    SUPERWORK_UI_URL: (() => {
      const desktopUrl = new URL(uiUrl);
      desktopUrl.searchParams.set("project", projectName);
      return desktopUrl.toString();
    })(),
  }, { detached: false });
  if (!desktop.pid) throw new Error("Electron 桌面窗口未能启动。");
  // Keep this supervisor alive: Electron closing must clean up only its own services.
}

process.once("SIGINT", () => void shutdown(0));
process.once("SIGTERM", () => void shutdown(0));

try {
  if (process.argv.includes("--check")) await preflight();
  else await run();
} catch (error) {
  const message = error instanceof Error ? error.stack || error.message : String(error);
  console.error(`[desktop] 启动失败：${message}`);
  if (process.platform === "linux") {
    try {
      const notifier = spawn("notify-send", ["-u", "critical", "019 Superwork 启动失败", `${error.message}\n日志：${process.env.XDG_STATE_HOME || path.join(process.env.HOME || "~", ".local/state")}/019-superwork/desktop.log`], { stdio: "ignore", detached: true });
      notifier.unref();
    } catch {
      // Persistent launcher logs remain available if desktop notifications are unavailable.
    }
  }
  await shutdown(1);
}
