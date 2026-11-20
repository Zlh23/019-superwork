import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const uiRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const desktopEntry = path.join(uiRoot, "../Frontend/src/WorkspaceLayout/Desktop/desktop-dev.mjs");
const projectRoot = path.resolve(uiRoot, "..");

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

test("桌面入口复用运行中的 UI 并由 Backend 提供项目 API", async t => {
  const uiUrl = await startProjectsServer(t);
  const result = await runPreflight({ SUPERWORK_UI_URL: uiUrl });

  assert.equal(result.code, 0, result.stderr);
  assert.match(result.stdout, /UI：复用运行中浏览器开发服务/);
  assert.match(result.stdout, /Backend：(?:复用运行中服务|将按需启动)/);
  assert.match(result.stdout, /独立 Backend HTTP 服务/);
});

test("未运行的 UI 可由桌面入口按需启动", async () => {
  const server = createServer();
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  const result = await runPreflight({ UI_PORT: String(port) });

  assert.equal(result.code, 0, result.stderr);
  assert.match(result.stdout, /UI：将按需启动/);
});

test("Wayland 图形会话也允许运行桌面窗口入口检查", async t => {
  const uiUrl = await startProjectsServer(t);
  const result = await runPreflight({ SUPERWORK_UI_URL: uiUrl, DISPLAY: "", WAYLAND_DISPLAY: "wayland-test" });

  assert.equal(result.code, 0, result.stderr);
  assert.match(result.stdout, /图形桌面会话/);
});
