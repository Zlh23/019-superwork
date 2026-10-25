// Electron's desktop entry is CommonJS, so load its CommonJS API here.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { app, BrowserWindow } = require("electron");
const { registerForceRefreshHotkey } = require("./reloadOnF5.cjs");

const requestedUiUrl = process.env.ALPHA_WORKSPACE_UI_URL || "http://127.0.0.1:9664/";
const parsedUiUrl = new URL(requestedUiUrl);
const localHosts = new Set(["127.0.0.1", "localhost", "[::1]"]);
if (parsedUiUrl.protocol !== "http:" || !localHosts.has(parsedUiUrl.hostname) || parsedUiUrl.username || parsedUiUrl.password) {
  throw new Error("桌面工作台只允许加载本机 HTTP 开发服务。");
}
const uiUrl = parsedUiUrl.toString();
const uiOrigin = parsedUiUrl.origin;
const windowWidth = 960;
const windowHeight = 720;
const windowTitle = "My Alpha Workspace";
let workbenchWindow;
let loadRetryCount = 0;

app.setName("My Alpha Workspace");

// Enable Chromium automation only when explicitly requested. Keep it on loopback;
// a default open DevTools port would let any local process control this window.
if (process.env.ALPHA_WORKSPACE_DEBUG_PORT) {
  const debugPort = Number(process.env.ALPHA_WORKSPACE_DEBUG_PORT);
  if (!Number.isInteger(debugPort) || debugPort < 1024 || debugPort > 65535) {
    throw new Error("ALPHA_WORKSPACE_DEBUG_PORT 必须是 1024–65535 之间的端口号。");
  }
  app.commandLine.appendSwitch("remote-debugging-address", "127.0.0.1");
  app.commandLine.appendSwitch("remote-debugging-port", String(debugPort));
}

function createWindow() {
  workbenchWindow = new BrowserWindow({
    title: windowTitle,
    width: windowWidth,
    height: windowHeight,
    minWidth: 520,
    minHeight: 360,
    show: false,
    // Hide Electron/i3 decorations without changing the normal, non-floating window type.
    frame: false,
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  registerForceRefreshHotkey(workbenchWindow.webContents);

  workbenchWindow.webContents.on("page-title-updated", event => {
    event.preventDefault();
    workbenchWindow?.setTitle(windowTitle);
  });
  workbenchWindow.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  workbenchWindow.webContents.on("will-navigate", (event, targetUrl) => {
    try {
      if (new URL(targetUrl).origin !== uiOrigin) event.preventDefault();
    } catch {
      event.preventDefault();
    }
  });
  workbenchWindow.webContents.on("will-attach-webview", (event) => event.preventDefault());
  workbenchWindow.webContents.on("did-fail-load", (_event, code, description, validatedUrl, isMainFrame) => {
    if (!isMainFrame) return;
    if (code === -3) return;
    console.error(`[desktop] 页面加载失败 (${code})：${description}；地址：${validatedUrl}`);
    const retryDelay = Math.min(10_000, 1000 * (2 ** Math.min(loadRetryCount, 3)));
    loadRetryCount += 1;
    setTimeout(() => {
      if (!workbenchWindow || workbenchWindow.isDestroyed()) return;
      console.log(`[desktop] ${retryDelay / 1000} 秒后重试加载工作台页面。`);
      workbenchWindow.loadURL(uiUrl).catch(error => {
        console.error(`[desktop] 页面重试失败：${error.stack || error.message}`);
      });
    }, retryDelay).unref();
  });

  workbenchWindow.loadURL(uiUrl).catch(error => {
    console.error(`[desktop] 无法打开工作台页面：${error.stack || error.message}`);
  });
  workbenchWindow.once("ready-to-show", () => {
    if (!workbenchWindow || workbenchWindow.isDestroyed()) return;
    workbenchWindow.show();
    console.log("[desktop] 桌面工作台普通窗口已就绪。");
  });
  setTimeout(() => {
    if (!workbenchWindow || workbenchWindow.isDestroyed() || workbenchWindow.isVisible()) return;
    console.error("[desktop] 页面未触发 ready-to-show，先显示窗口以呈现当前错误或加载状态。");
    workbenchWindow.show();
  }, 8000).unref();
  workbenchWindow.on("closed", () => { workbenchWindow = undefined; });
}

app.whenReady().then(() => {
  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});
