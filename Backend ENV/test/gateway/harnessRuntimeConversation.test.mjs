import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

test('Harness Runtime requires a configured role before creating a conversation', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'harness-runtime-control-'));
  const dataRoot = path.join(root, '.Alpha_Workspace', 'harness');
  process.env.ALPHA_WORKSPACE_ROOT = root;
  process.env.ALPHA_HARNESS_PROJECT_DATA_DIR = dataRoot;
  process.env.ALPHA_HARNESS_DATA_DIR = path.join(root, 'empty-legacy');
  const { handleRequest } = await import(pathToFileURL(path.resolve('Harness ENV/src/Runtime/service.ts')).href);
  t.after(async () => {
    delete process.env.ALPHA_WORKSPACE_ROOT;
    delete process.env.ALPHA_HARNESS_PROJECT_DATA_DIR;
    delete process.env.ALPHA_HARNESS_DATA_DIR;
    await fs.rm(root, { recursive: true, force: true });
  });

  const createdResponse = await handleRequest('POST', new URL('http://127.0.0.1:9965/api/harness'), JSON.stringify({ action: 'conversation-create', title: 'MCP isolated chat' }));
  assert.equal(createdResponse.status, 400);
  assert.match((await createdResponse.json()).error, /有效的 Harness 角色/);
  await assert.rejects(fs.access(path.join(dataRoot, 'conversations')),
    error => error.code === 'ENOENT');
});
