import test from 'node:test';
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { createBackendServer } from '../../src/Gateway/server.ts';

async function listen(server) {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return `http://127.0.0.1:${server.address().port}`;
}

async function connectControl(origin, clients, name = 'harness-control-test') {
  const client = new Client({ name, version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${origin}/harness-control-mcp`)));
  clients.add(client);
  return client;
}

async function call(client, args) {
  const result = await client.callTool({ name: 'harness', arguments: args });
  return { ...result, value: result.isError ? null : JSON.parse(result.content[0].text) };
}

test('Harness control MCP manages roles and conversations per client and sends through Runtime', async t => {
  const conversations = new Map();
  const roleId = '12345678-1234-4234-8234-123456789abc';
  const createdRoleId = '12345678-1234-4234-8234-123456789abd';
  const roles = [{ id: roleId, name: '测试角色', description: '', provider: 'local', model: 'test-local', configuration: '', rolePrompt: '先读取 Feature。' }];
  const runtime = (await import('node:http')).createServer(async (request, response) => {
    const url = new URL(request.url, 'http://127.0.0.1');
    if (request.method === 'GET' && url.pathname === '/api/harness' && url.searchParams.get('action') === 'assistant') {
      response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ codex: { authenticated: true }, cursor: { authenticated: false }, local: { configured: true } }));
      return;
    }
    if (request.method === 'GET' && url.pathname === '/api/harness' && url.searchParams.get('action') === 'roles') {
      response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ roles }));
      return;
    }
    if (request.method === 'GET' && url.pathname === '/api/harness' && url.searchParams.get('action') === 'models') {
      response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ models: [{ model: 'test-local', displayName: 'Test local' }] }));
      return;
    }
    if (request.method === 'GET' && url.pathname === '/api/harness' && url.searchParams.get('action') === 'conversations') {
      response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ conversations: [...conversations.values()] }));
      return;
    }
    if (request.method === 'GET' && url.pathname === '/api/harness' && url.searchParams.get('action') === 'conversation') {
      const conversation = conversations.get(url.searchParams.get('id'));
      response.writeHead(conversation ? 200 : 404, { 'content-type': 'application/json' }).end(JSON.stringify(conversation ? { conversation, messages: [], activity: [] } : { error: 'Harness 对话不存在' }));
      return;
    }
    if (request.method === 'POST' && url.pathname === '/api/harness') {
      let body = '';
      for await (const chunk of request) body += chunk;
      const payload = JSON.parse(body);
      if (payload.action === 'role-save') {
        const role = { id: payload.id || createdRoleId, name: payload.name, description: payload.description, provider: payload.provider, model: payload.model, configuration: payload.configuration, rolePrompt: payload.rolePrompt };
        if (payload.id) roles[roles.findIndex(item => item.id === payload.id)] = role;
        else roles.push(role);
        response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ role }));
        return;
      }
      if (payload.action === 'role-delete') {
        roles.splice(0, roles.length);
        response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ deleted: true }));
        return;
      }
      if (payload.action === 'conversation-create') {
        const role = roles.find(item => item.id === payload.roleId);
        const conversation = { id: `00000000-0000-4000-8000-${String(conversations.size + 1).padStart(12, '0')}`, title: payload.title || '新对话', roleId: role?.id, roleSnapshot: role };
        conversations.set(conversation.id, conversation);
        response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ conversation }));
        return;
      }
      if (payload.action === 'chat') {
        response.writeHead(200, { 'content-type': 'text/event-stream' });
        response.end([
          `data: ${JSON.stringify({ type: 'conversation', conversation: conversations.get(payload.conversationId) })}\n\n`,
          `data: ${JSON.stringify({ type: 'activity', activity: { kind: 'tool', event: 'test tool' } })}\n\n`,
          `data: ${JSON.stringify({ type: 'delta', text: `echo:${payload.message}` })}\n\n`,
          `data: ${JSON.stringify({ type: 'done' })}\n\n`,
        ].join(''));
        return;
      }
    }
    response.writeHead(404, { 'content-type': 'application/json' }).end(JSON.stringify({ error: 'not found' }));
  });
  const runtimeOrigin = await listen(runtime);
  const backend = createBackendServer({ harnessRuntimeUrl: runtimeOrigin });
  const origin = await listen(backend);
  const clients = new Set();
  t.after(async () => {
    await Promise.all([...clients].map(client => client.close()));
    await Promise.all([runtime, backend].map(server => new Promise(resolve => server.close(resolve))));
  });

  const client = await connectControl(origin, clients);
  const tools = await client.listTools();
  assert.deepEqual(tools.tools.map(tool => tool.name), ['ticket', 'ticket_start', 'ticket_continue', 'harness']);
  assert.equal((await call(client, { action: 'status' })).value.local.configured, true);
  assert.deepEqual((await call(client, { action: 'models.list', provider: 'local' })).value.models, [{ model: 'test-local', displayName: 'Test local' }]);
  assert.deepEqual((await call(client, { action: 'roles.list' })).value.roles, roles);
  const roleCreated = await call(client, { action: 'roles.create', roleName: '项目助手', roleDescription: '测试说明', provider: 'local', model: 'test-local', rolePrompt: '先读 Feature。' });
  assert.equal(roleCreated.value.role.name, '项目助手');
  assert.equal((await call(client, { action: 'roles.select', roleId: roleId })).value.selected.name, '测试角色');
  const created = await call(client, { action: 'conversations.create', title: 'isolated test' });
  const conversationId = created.value.conversation.id;
  assert.equal((await call(client, { action: 'conversations.list' })).value.selectedConversationId, conversationId);
  const sent = await call(client, { action: 'messages.send', message: 'hello' });
  assert.equal(sent.value.answer, 'echo:hello');
  assert.equal(sent.value.activity[0].event, 'test tool');
  assert.equal(sent.value.conversation.id, conversationId);

  const secondClient = await connectControl(origin, clients, 'harness-control-isolated-test');
  const missingSelection = await call(secondClient, { action: 'messages.send', message: 'must not cross session' });
  assert.equal(missingSelection.isError, true);
  assert.equal((await call(secondClient, { action: 'conversations.list' })).value.selectedConversationId, null);
});

test('Harness control MCP refuses to send until the client selects a role and conversation', async t => {
  const backend = createBackendServer({ harnessRuntimeUrl: 'http://127.0.0.1:1' });
  const origin = await listen(backend);
  const client = new Client({ name: 'harness-control-selection-guard', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${origin}/harness-control-mcp`)));
  t.after(async () => {
    await client.close();
    await new Promise(resolve => backend.close(resolve));
  });

  const result = await client.callTool({ name: 'harness', arguments: { action: 'messages.send', message: 'must not send' } });
  assert.equal(result.isError, true);
  assert.match(result.content[0].text, /先新建或选择一条对话/);
});
