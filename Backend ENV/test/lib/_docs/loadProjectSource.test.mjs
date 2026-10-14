import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { loadProjectSource } = require('../../../src/ProjectDocuments/loadProjectSource.cjs');

// 有效 fixture：Project 声明 TestEnv 与 bridge App；装配顺序固定为 Bridge → Environment → Project stage。
const PROJECT = [
  '# Test Project',
  '',
  '```controlled-flow',
  'project: Test Project',
  '',
  'declare environment TestEnv',
  '',
  'import bridge App [[bridge/_TestBridge.md]]',
  '',
  'stage_marker_PROJECT',
  '```',
  '',
].join('\n');
const ENV_DOC = [
  '# Test Env',
  '',
  '```controlled-flow',
  'declare environment TestEnv',
  '  env_marker_ENV',
  '```',
  '',
].join('\n');
const BRIDGE_DOC = [
  '# Test Bridge',
  '',
  '```controlled-flow',
  'declare bridge App',
  '  bridge_marker_BRIDGE',
  '```',
  '',
].join('\n');

function fixture(t, files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'load-project-source-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const [rel, content] of Object.entries(files)) {
    const abs = path.join(dir, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content);
  }
  return dir;
}

test('缺失 Environment 文档以精确错误失败，不用空块继续', (t) => {
  const dir = fixture(t, { '__Project.md': PROJECT }); // _TestEnv/_TestEnv.md 不存在
  assert.throws(() => loadProjectSource(dir), /缺少 Environment 文档：_TestEnv\/_TestEnv\.md（TestEnv）/);
});

test('缺失 Bridge 文档以精确错误失败，不用空块继续', (t) => {
  const dir = fixture(t, {
    '__Project.md': PROJECT,
    '_TestEnv/_TestEnv.md': ENV_DOC, // Environment 有效，Bridge 文件缺失
  });
  assert.throws(() => loadProjectSource(dir), /缺少 Bridge 文档：bridge\/_TestBridge\.md（App）/);
});

test('Environment 缺少 controlled-flow 围栏以精确错误失败', (t) => {
  const dir = fixture(t, {
    '__Project.md': PROJECT,
    '_TestEnv/_TestEnv.md': '# Test Env\n\n无围栏正文\n',
    'bridge/_TestBridge.md': BRIDGE_DOC,
  });
  assert.throws(() => loadProjectSource(dir), /Environment 文档无 controlled-flow：_TestEnv\/_TestEnv\.md/);
});

test('Bridge 缺少 controlled-flow 围栏以精确错误失败', (t) => {
  const dir = fixture(t, {
    '__Project.md': PROJECT,
    '_TestEnv/_TestEnv.md': ENV_DOC,
    'bridge/_TestBridge.md': '# Test Bridge\n\n无围栏正文\n',
  });
  assert.throws(() => loadProjectSource(dir), /Bridge 文档无 controlled-flow：bridge\/_TestBridge\.md/);
});

test('装配顺序固定为 Bridge → Environment → Project，且去除 Project 的 Environment 声明壳', (t) => {
  const dir = fixture(t, {
    '__Project.md': PROJECT,
    '_TestEnv/_TestEnv.md': ENV_DOC,
    'bridge/_TestBridge.md': BRIDGE_DOC,
  });
  const source = loadProjectSource(dir);
  assert.ok(source.startsWith('```controlled-flow\n') && source.endsWith('\n```\n'));
  assert.ok(source.includes('bridge_marker_BRIDGE'));
  assert.ok(source.includes('env_marker_ENV'));
  assert.ok(source.includes('stage_marker_PROJECT'));
  const b = source.indexOf('bridge_marker_BRIDGE');
  const e = source.indexOf('env_marker_ENV');
  const p = source.indexOf('stage_marker_PROJECT');
  assert.ok(b < e && e < p, `期望 Bridge→Environment→Project 顺序，实际 b=${b} e=${e} p=${p}`);
  // Project 的 declare environment 声明壳被剔除：Project stage 切片（最后一个拼接块）不含声明行。
  const body = source.slice('```controlled-flow\n'.length, -'\n```\n'.length);
  const projectStage = body.split('\n\n').at(-1);
  assert.ok(projectStage.includes('stage_marker_PROJECT'));
  assert.ok(!/^\s*declare environment\s+/.test(projectStage), `Project stage 不应保留声明壳：${JSON.stringify(projectStage)}`);
  // 整段 source 只出现一次 declare environment（来自 Environment 文档自身围栏头），Project 声明未重复保留。
  assert.equal((source.match(/declare environment TestEnv/g) || []).length, 1);
});
