import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import net from "node:net";
import { fileURLToPath } from "node:url";
import path from "node:path";
import process from "node:process";

const uiDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const projectDir = path.resolve(uiDir, "..");
const backendDir = path.join(projectDir, "Backend ENV");
const harnessDir = path.join(projectDir, "Harness ENV");
const projectName = process.env.ALPHA_WORKSPACE_PROJECT || path.basename(projectDir);
const nextCli = path.join(uiDir, "node_modules", "next", "dist", "bin", "next");
const electronCli = path.join(uiDir, "node_modules", "electron", "cli.js");
const backendCli = path.join(backendDir, "node_modules", "tsx", "dist", "cli.mjs");
const harnessServer = path.join(harnessDir, "src", "Runtime", "server.ts");
const defaultUiPort = Number(process.env.UI_PORT || "9664");
const requestedUiUrl = process.env.ALPHA_WORKSPACE_UI_URL || `http://127.0.0.1:${defaultUiPort}`;
const uiUrl = normalizeUiUrl(requestedUiUrl, defaultUiPort);
const uiPort = Number(process.env.UI_PORT || uiUrl.port || defaultUiPort);
const localBackendUrl = new URL("http://127.0.0.1:9765");
const requestedBackendUrl = new URL(process.env.BACKEND_ORIGIN || localBackendUrl.origin);
const isLocalBackendAddress = ["127.0.0.1", "localhost", "[::1]"].includes(requestedBackendUrl.hostname)
  && (requestedBackendUrl.port || "80") === "9765";
const managesLocalBackend = isLocalBackendAddress;
const backendUrl = managesLocalBackend ? localBackendUrl : requestedBackendUrl;
const harnessPort = Number(process.env.ALPHA_HARNESS_PORT || "9965");
const localHarnessUrl = new URL(`http://127.0.0.1:${harnessPort}`);
const harnessUrl = new URL(process.env.ALPHA_HARNESS_ORIGIN || localHarnessUrl.origin);
const managesLocalHarness = ["127.0.0.1", "localhost", "[::1]"].includes(harnessUrl.hostname) && Number(harnessUrl.port || "80") === harnessPort;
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

async function getResponse(url, timeoutMs = 1200) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { signal: controller.signal, redirect: "manual" });
  } finally {
    clearTimeout(timeout);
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
    const response = await getResponse(new URL("/api/projects", backendUrl));
    return response.ok;
  } catch {
    return false;
  }
}

async function harnessIsReady() {
  try { const response = await getResponse(new URL("/api/health", harnessUrl)); return response.ok; }
  catch { return false; }
}

function assertDependencies() {
  const required = [
    ...(managesLocalBackend ? [["Backend ENV 的 tsx", backendCli, backendDir]] : []),
    ...(managesLocalHarness ? [["Harness Runtime 源码", harnessServer, harnessDir], ["Harness Runtime 的 tsx", backendCli, backendDir]] : []),
    ["Next.js", nextCli, uiDir],
    ["Electron", electronCli, uiDir],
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
  const backendReady = await backendIsReady();
  const harnessReady = await harnessIsReady();
  const uiReady = await uiIsReady();
  if (!backendReady && !managesLocalBackend) {
    throw new Error(`配置的 Backend 不可用：${backendUrl.origin}。桌面入口不会替代或启动外部 Backend。`);
  }
  console.log("[desktop] 图形桌面会话与 Backend/Electron/Next 依赖可用。");
  console.log(`[desktop] Backend：${backendReady ? "复用运行中的服务" : "桌面入口启动后按需启动"}`);
  console.log(`[desktop] Harness Runtime：${harnessReady ? "复用运行中的服务" : "桌面入口启动后按需启动"}`);
  console.log(`[desktop] UI：${uiReady ? "复用运行中浏览器开发服务" : "将按需启动"}`);
  console.log("[desktop] 桌面入口负责其启动的 Backend、UI 与 Electron 生命周期；浏览器入口 npm run dev 保持独立。");
}

async function run() {
  assertDesktopSession();
  assertDependencies();

  if (!await backendIsReady()) {
    if (!managesLocalBackend) {
      throw new Error(`配置的 Backend 不可用：${backendUrl.origin}。请先启动该服务，或移除 BACKEND_ORIGIN 以使用桌面管理的本机 Backend。`);
    }
    if (await portIsListening(new URL(backendUrl))) {
      console.log("[desktop] Backend 端口已被占用，等待现有服务恢复响应，不再重复启动。");
      await waitUntilReady("Backend", backendIsReady);
    } else {
      const backend = spawnOwned("Backend", process.execPath, [backendCli, "watch", "src/Gateway/server.ts"], backendDir);
      await waitUntilReady("Backend", backendIsReady, backend);
    }
  } else {
    console.log(`[desktop] 复用已运行的 Backend 服务：${backendUrl.origin}`);
  }

  if (!await harnessIsReady()) {
    if (!managesLocalHarness) {
      throw new Error(`配置的 Harness Runtime 不可用：${harnessUrl.origin}。请先启动该服务，或移除 ALPHA_HARNESS_ORIGIN 以使用本机 Runtime。`);
    }
    if (await portIsListening(harnessUrl)) {
      console.log("[desktop] Harness Runtime 端口已被占用，等待现有服务就绪，不重复启动。");
      await waitUntilReady("Harness Runtime", harnessIsReady);
    } else {
      const harness = spawnOwned("Harness Runtime", process.execPath, [backendCli, "watch", "src/Runtime/server.ts"], harnessDir, { ...process.env, ALPHA_HARNESS_PORT: String(harnessPort) });
      await waitUntilReady("Harness Runtime", harnessIsReady, harness);
    }
  } else console.log(`[desktop] 复用 Harness Runtime：${harnessUrl.origin}`);

  if (!await uiIsReady()) {
    if (await portIsListening(uiUrl)) {
      console.log(`[desktop] UI 端口 ${uiPort} 已被占用，复用现有服务并由桌面窗口加载页面。`);
    } else {
      const ui = spawnOwned("UI", process.execPath, [nextCli, "dev", "--hostname", "127.0.0.1", "--port", String(uiPort)], uiDir, { ...process.env, ALPHA_HARNESS_ORIGIN: harnessUrl.origin });
      await waitUntilReady("UI", uiIsReady, ui);
    }
  } else {
    console.log("[desktop] 复用已运行的浏览器开发服务。");
  }

  const desktop = spawnOwned("Electron Desktop", process.execPath, [electronCli, path.join(uiDir, "src", "Layout", "Desktop", "main.cjs")], uiDir, {
    ...process.env,
    ALPHA_WORKSPACE_UI_URL: (() => {
      const desktopUrl = new URL(uiUrl);
      desktopUrl.searchParams.set("project", projectName);
      return desktopUrl.toString();
    })(),
    BACKEND_ORIGIN: backendUrl.origin,
    ALPHA_HARNESS_ORIGIN: harnessUrl.origin,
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
      const notifier = spawn("notify-send", ["-u", "critical", "010-my-alpha-workspace 启动失败", `${error.message}\n日志：${process.env.XDG_STATE_HOME || path.join(process.env.HOME || "~", ".local/state")}/my-alpha-workspace/desktop.log`], { stdio: "ignore", detached: true });
      notifier.unref();
    } catch {
      // Persistent launcher logs remain available if desktop notifications are unavailable.
    }
  }
  await shutdown(1);
}
