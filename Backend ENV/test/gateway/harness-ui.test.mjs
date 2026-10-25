import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createBackendServer } from '../../src/Gateway/server.ts';

async function start(t) {
  const app = createBackendServer();
  await new Promise(resolve => app.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => app.close(resolve)));
  return `http://127.0.0.1:${app.address().port}`;
}

async function isolatedHarness(t) {
  const previousDataDir = process.env.HARNESS_MCP_DATA_DIR;
  const temporaryDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'harness-ui-test-'));
  process.env.HARNESS_MCP_DATA_DIR = temporaryDataDir;
  t.after(() => {
    if (previousDataDir === undefined) delete process.env.HARNESS_MCP_DATA_DIR;
    else process.env.HARNESS_MCP_DATA_DIR = previousDataDir;
    fs.rmSync(temporaryDataDir, { recursive: true, force: true });
  });

  const origin = await start(t);
  return { url: `${origin}/api/harness?project=010-my-alpha-workspace`, headers: { origin: 'http://localhost:9664' } };
}

test('Harness 用户 API 读取运行状态和工单列表', async t => {
  const { url, headers } = await isolatedHarness(t);
  const statusResponse = await fetch(`${url}&action=status`, { headers });
  assert.equal(statusResponse.status, 200);
  const status = (await statusResponse.json()).status;
  assert.equal(status.dataDirectoryConfigured, true);
  assert.equal(status.userApiBuilt, true);
  assert.equal(status.ready, true);

  const beforeResponse = await fetch(`${url}&action=list`, { headers });
  assert.equal(beforeResponse.status, 200);
  assert.deepEqual((await beforeResponse.json()).tickets, []);
});

test('Harness 用户 API 创建工单并返回更新后的列表', async t => {
  const { url, headers } = await isolatedHarness(t);
  const createdResponse = await fetch(url, {
    method: 'POST', headers: { ...headers, 'content-type': 'application/json' },
    body: JSON.stringify({ action: 'create', title: '隔离工单', description: '验证用户端创建流程' }),
  });
  assert.equal(createdResponse.status, 200);
  const created = (await createdResponse.json()).ticket;
  assert.equal(created.title, '隔离工单');
  assert.equal(created.status, 'in_progress');

  const afterResponse = await fetch(`${url}&action=list`, { headers });
  assert.equal(afterResponse.status, 200);
  const tickets = (await afterResponse.json()).tickets;
  assert.equal(tickets.length, 1);
  assert.equal(tickets[0].ticket_id, created.ticket_id);
});

test('Harness 用户 API 拒绝未获准的来源', async t => {
  const origin = await start(t);
  const response = await fetch(`${origin}/api/harness?project=010-my-alpha-workspace&action=status`, {
    headers: { origin: 'https://example.invalid' },
  });
  assert.equal(response.status, 403);
});
