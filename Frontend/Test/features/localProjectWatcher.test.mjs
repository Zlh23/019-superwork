import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createLocalProjectWatcher } from "../../../Backend/src/ProjectData/localWorkspaceData.ts";

function nextChange(state) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      state.waiters.delete(done);
      reject(new Error("文件监视器未在预期时间内通知变更"));
    }, 2500);
    const done = () => {
      clearTimeout(timer);
      resolve();
    };
    state.waiters.add(done);
  });
}

test("监视器会为运行期间新建的源码子目录安装 watcher", async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), "superwork-watcher-"));
  const environmentRoot = path.join(root, "App");
  await mkdir(path.join(root, ".Superwork/environments"), { recursive: true });
  await mkdir(path.join(root, ".Superwork/domains"), { recursive: true });
  await mkdir(path.join(environmentRoot, "src/Domain"), { recursive: true });
  await writeFile(path.join(root, ".Superwork/environments/app.json"), JSON.stringify({ name: "App" }));

  const state = { waiters: new Set(), count: 0 };
  let ready;
  const watcherReady = new Promise(resolve => { ready = resolve; });
  const stop = createLocalProjectWatcher(() => {
    state.count += 1;
    for (const resolve of state.waiters) resolve();
    state.waiters.clear();
  }, root, ready);
  t.after(async () => {
    stop();
    await rm(root, { recursive: true, force: true });
  });
  await watcherReady;

  const nestedDirectory = path.join(environmentRoot, "src/Domain/RuntimeAdded");
  const directoryNotice = nextChange(state);
  await mkdir(nestedDirectory);
  await directoryNotice;

  const fileNotice = nextChange(state);
  await writeFile(path.join(nestedDirectory, "entry.ts"), "export {};\n");
  await fileNotice;
  assert.equal(state.count, 2, "目录创建与新目录中文件修改都应各自通知项目变更");
});
