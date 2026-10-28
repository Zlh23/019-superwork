import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

test('Harness rejects a second chat turn while the same conversation is active', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'harness-runtime-concurrency-'));
  const oldEnv = {
    workspace: process.env.ALPHA_WORKSPACE_ROOT,
    data: process.env.ALPHA_HARNESS_PROJECT_DATA_DIR,
    legacy: process.env.ALPHA_HARNESS_DATA_DIR,
    config: process.env.ALPHA_HARNESS_CONFIG_DIR,
  };
  const oldFetch = globalThis.fetch;
  process.env.ALPHA_WORKSPACE_ROOT = root;
  process.env.ALPHA_HARNESS_PROJECT_DATA_DIR = path.join(root, '.Alpha_Workspace', 'harness');
  process.env.ALPHA_HARNESS_DATA_DIR = path.join(root, 'empty-legacy');
  process.env.ALPHA_HARNESS_CONFIG_DIR = path.join(root, 'config');
  let modelStream;
  let completionStarted = false;
  globalThis.fetch = async input => {
    const url = String(input);
    if (url.endsWith('/models')) return Response.json({ data: [{ id: 'test-model' }] });
    if (url.endsWith('/chat/completions')) {
      completionStarted = true;
      return new Response(new ReadableStream({ start(controller) { modelStream = controller; } }), {
        headers: { 'content-type': 'text/event-stream' },
      });
    }
    throw new Error(`Unexpected fetch: ${url}`);
  };
  t.after(async () => {
    globalThis.fetch = oldFetch;
    for (const [key, value] of Object.entries({
      ALPHA_WORKSPACE_ROOT: oldEnv.workspace,
      ALPHA_HARNESS_PROJECT_DATA_DIR: oldEnv.data,
      ALPHA_HARNESS_DATA_DIR: oldEnv.legacy,
      ALPHA_HARNESS_CONFIG_DIR: oldEnv.config,
    })) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    await fs.rm(root, { recursive: true, force: true });
  });

  const { handleRequest } = await import(pathToFileURL(path.resolve('Harness ENV/src/Runtime/service.ts')).href);
  const post = (body) => handleRequest('POST', new URL('http://127.0.0.1:9965/api/harness'), JSON.stringify(body));
  assert.equal((await post({ action: 'local-save', config: { baseUrl: 'http://model.test/v1' } })).status, 200);
  const roleResponse = await post({ action: 'role-save', name: 'Concurrency', description: '', provider: 'local', model: 'test-model', rolePrompt: 'Reply briefly.', allowedTools: [] });
  const { role } = await roleResponse.json();
  assert.equal(roleResponse.status, 200);
  const conversationResponse = await post({ action: 'conversation-create', roleId: role.id });
  const { conversation } = await conversationResponse.json();

  const firstResponse = await post({ action: 'chat', conversationId: conversation.id, roleId: role.id, message: 'first' });
  for (let attempt = 0; attempt < 20 && !completionStarted; attempt++) await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(completionStarted, true);
  const secondResponse = await post({ action: 'chat', conversationId: conversation.id, roleId: role.id, message: 'second' });
  assert.equal(secondResponse.status, 409);

  modelStream.enqueue(new TextEncoder().encode('data: {"choices":[{"delta":{"content":"done"}}]}\n\ndata: [DONE]\n\n'));
  modelStream.close();
  await firstResponse.text();
  const history = await handleRequest('GET', new URL(`http://127.0.0.1:9965/api/harness?action=conversation&id=${conversation.id}`), '');
  const stored = await history.json();
  assert.deepEqual(stored.messages.map(message => message.role), ['user', 'assistant']);
  assert.equal(stored.messages[0].content, 'first');
});
