import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createServer } from 'node:http';

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'alpha-harness-chat-'));
const configDir = path.join(root, 'settings');
const codexHome = path.join(root, 'codex-home');
const fakeCodex = path.join(root, 'fake-codex');
process.env.HARNESS_CHAT_CONFIG_DIR = configDir;
process.env.CODEX_HOME = codexHome;
process.env.HARNESS_CODEX_BIN = fakeCodex;

await fs.writeFile(fakeCodex, `#!/usr/bin/env node
let loggedIn = false;
let turn = 0;
process.stdin.setEncoding('utf8');
let buffer = '';
process.stdin.on('data', chunk => {
  buffer += chunk;
  const lines = buffer.split('\\n'); buffer = lines.pop() || '';
  for (const line of lines) {
    if (!line.trim()) continue;
    const request = JSON.parse(line);
    let result = {};
    if (request.method === 'account/read') result = { account: loggedIn ? { email: 'test@example.invalid' } : null, requiresOpenaiAuth: !loggedIn };
    if (request.method === 'account/login/start') { loggedIn = true; result = { loginId: 'test-login', authUrl: 'https://auth.openai.com/test', userCode: 'ABCD-EFGH' }; }
    if (request.method === 'account/logout') { loggedIn = false; result = {}; }
    if (request.method === 'thread/start') result = { thread: { id: 'thread-test' } };
    process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: request.id, result }) + '\\n');
    if (request.method === 'turn/start') {
      turn += 1;
      process.stdout.write(JSON.stringify({ jsonrpc: '2.0', method: 'item/agentMessage/delta', params: { threadId: 'thread-test', delta: 'Codex answer ' + turn } }) + '\\n');
      process.stdout.write(JSON.stringify({ jsonrpc: '2.0', method: 'turn/completed', params: { threadId: 'thread-test', turn: { status: 'completed' } } }) + '\\n');
    }
  }
});
`);
await fs.chmod(fakeCodex, 0o700);
const runtime = await import('../../src/Gateway/harnessChatRuntime.ts');

test('Harness 正式连接 Codex App Server OAuth，并能在绑定对话中流式收取答复', async t => {
  const initial = await runtime.getChatRuntimeStatus();
  assert.equal(initial.codex.available, true);
  assert.equal(initial.codex.authenticated, false);
  const login = await runtime.startCodexLogin();
  assert.equal(login.authorizationUrl, 'https://auth.openai.com/test');
  assert.equal(login.deviceCode, 'ABCD-EFGH');
  const connected = await runtime.getChatRuntimeStatus();
  assert.equal(connected.codex.authenticated, true);
  assert.equal(connected.codex.accountLabel, 'test@example.invalid');

  const events = [];
  await runtime.sendChatMessage({ provider: 'codex', conversationId: 'codex-conversation', message: '测试 Codex 对话' }, event => events.push(event));
  assert.ok(events.some(event => event.type === 'delta' && event.text === 'Codex answer 1'));
  assert.ok(events.some(event => event.type === 'done'));
  const loggedOut = await runtime.logoutCodex();
  assert.equal(loggedOut.authenticated, false);
  t.after(() => runtime.shutdownChatRuntime());
});

test('本地模型连接仅允许 loopback，保存密钥不回传，并保留多轮上下文', async t => {
  t.after(() => runtime.shutdownChatRuntime());
  const received = [];
  const server = createServer(async (request, response) => {
    if (request.url === '/v1/models') {
      assert.equal(request.headers.authorization, 'Bearer local-secret');
      response.writeHead(200, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify({ data: [{ id: 'test-model' }] }));
      return;
    }
    if (request.url === '/v1/chat/completions') {
      assert.equal(request.headers.authorization, 'Bearer local-secret');
      let body = '';
      for await (const chunk of request) body += chunk;
      received.push(JSON.parse(body));
      const answer = `本地答复${received.length}`;
      response.writeHead(200, { 'Content-Type': 'text/event-stream' });
      response.end(`data: ${JSON.stringify({ choices: [{ delta: { content: answer } }] })}\n\ndata: [DONE]\n\n`);
      return;
    }
    response.writeHead(404); response.end();
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => { await new Promise(resolve => server.close(resolve)); await fs.rm(root, { recursive: true, force: true }); });
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}/v1`;
  await assert.rejects(runtime.configureLocalModel({ baseUrl: 'http://example.com/v1', model: 'test-model' }), /必须是 localhost/);
  const saved = await runtime.configureLocalModel({ baseUrl, model: 'test-model', apiKey: 'local-secret' });
  assert.equal(saved.configured, true);
  assert.equal(saved.apiKeyConfigured, true);
  assert.equal(JSON.stringify(saved).includes('local-secret'), false);
  assert.deepEqual((await runtime.testLocalModel()).models, ['test-model']);
  await runtime.configureLocalModel({ baseUrl, model: 'test-model' });

  for (const message of ['第一轮', '第二轮']) {
    const events = [];
    await runtime.sendChatMessage({ provider: 'local', conversationId: 'local-conversation', message }, event => events.push(event));
    assert.ok(events.some(event => event.type === 'done'));
  }
  assert.equal(received.length, 2);
  assert.deepEqual(received[1].messages.map(item => item.role), ['user', 'assistant', 'user']);
  assert.equal(received[1].messages[1].content, '本地答复1');
  assert.equal(received[1].messages[2].content, '第二轮');
  assert.equal((await runtime.getChatRuntimeStatus()).local.apiKeyConfigured, true);
});
