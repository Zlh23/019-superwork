import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const uiRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const desktopEntry = path.join(uiRoot, "src/Layout/Desktop/desktop-dev.mjs");
const projectRoot = path.resolve(uiRoot, "..");
const require = createRequire(import.meta.url);
const { registerForceRefreshHotkey } = require("../../../src/Layout/Desktop/reloadOnF5.cjs");

async function startProjectsServer(t, status = 200) {
  const server = createServer((_request, response) => {
    response.writeHead(status, { "content-type": "application/json" });
    response.end(JSON.stringify({ projects: ["010-my-alpha-workspace"] }));
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  t.after(() => new Promise(resolve => server.close(resolve)));
  return `http://127.0.0.1:${server.address().port}`;
}

function runPreflight(extraEnv = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [desktopEntry, "--check"], {
      cwd: projectRoot,
      env: {
        ...process.env,
        DISPLAY: ":desktop-overlay-test",
        XDG_SESSION_TYPE: "x11",
        ...extraEnv,
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8").on("data", chunk => { stdout += chunk; });
    child.stderr.setEncoding("utf8").on("data", chunk => { stderr += chunk; });
    child.once("error", reject);
    child.once("close", (code, signal) => resolve({ code, signal, stdout, stderr }));
  });
}

test("桌面窗口入口要求配置的 Backend 就绪", async t => {
  const backendUrl = await startProjectsServer(t);
  const uiUrl = await startProjectsServer(t);
  const result = await runPreflight({ BACKEND_ORIGIN: backendUrl, ALPHA_WORKSPACE_UI_URL: uiUrl });

  assert.equal(result.code, 0, result.stderr);
  assert.match(result.stdout, /Backend：复用运行中的服务/);
  assert.match(result.stdout, /UI：复用运行中浏览器开发服务/);
});

test("配置的 Backend 不可用时桌面入口阻止继续启动", async t => {
  const uiUrl = await startProjectsServer(t, 503);
  const result = await runPreflight({ BACKEND_ORIGIN: "http://127.0.0.1:1", ALPHA_WORKSPACE_UI_URL: uiUrl });

  assert.equal(result.code, 1);
  assert.match(result.stderr, /配置的 Backend 不可用/);
});

test("Wayland 图形会话也允许运行桌面窗口入口检查", async t => {
  const backendUrl = await startProjectsServer(t);
  const uiUrl = await startProjectsServer(t);
  const result = await runPreflight({ BACKEND_ORIGIN: backendUrl, ALPHA_WORKSPACE_UI_URL: uiUrl, DISPLAY: "", WAYLAND_DISPLAY: "wayland-test" });

  assert.equal(result.code, 0, result.stderr);
  assert.match(result.stdout, /图形桌面会话/);
});

test("桌面客户端按 F5 忽略缓存重载页面", () => {
  const webContents = new EventEmitter();
  let prevented = false;
  let reloadCount = 0;
  webContents.reloadIgnoringCache = () => { reloadCount += 1; };
  registerForceRefreshHotkey(webContents);

  webContents.emit("before-input-event", { preventDefault: () => { prevented = true; } }, { type: "keyDown", key: "F5" });
  assert.equal(prevented, true);
  assert.equal(reloadCount, 1);

  prevented = false;
  webContents.emit("before-input-event", { preventDefault: () => { prevented = true; } }, { type: "keyDown", key: "F6" });
  assert.equal(prevented, false);
  assert.equal(reloadCount, 1);
});
