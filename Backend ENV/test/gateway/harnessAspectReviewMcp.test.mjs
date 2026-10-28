import assert from 'node:assert/strict';
import test from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { createServer as createHttpServer } from 'node:http';
import { createBackendServer } from '../../src/Gateway/server.ts';

async function listen(server) {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return `http://127.0.0.1:${server.address().port}`;
}

test('Aspect Review MCP binds its report append tool to a runtime capability and project', async t => {
  const token = 'a'.repeat(64);
  const calls = [];
  const runtime = createHttpServer(async (request, response) => {
    let raw = '';
    for await (const chunk of request) raw += chunk;
    const body = raw ? JSON.parse(raw) : {};
    calls.push({ action: body.action, token: request.headers['x-harness-aspect-review-token'], body });
    if (body.action === 'aspect-review-project' && request.headers['x-harness-aspect-review-token'] === token) {
      response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ project: '010-my-alpha-workspace' }));
      return;
    }
    if (body.action === 'aspect-review-append' && request.headers['x-harness-aspect-review-token'] === token) {
      response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ reportId: 'run-1', aspectPath: body.aspectPath, completedCount: 1, totalCount: 1 }));
      return;
    }
    response.writeHead(403, { 'content-type': 'application/json' }).end(JSON.stringify({ error: 'Aspect 审查凭证无效' }));
  });
  const runtimeOrigin = await listen(runtime);
  const backend = createBackendServer({ harnessRuntimeUrl: runtimeOrigin });
  const backendOrigin = await listen(backend);
  const clients = new Set();
  t.after(async () => {
    await Promise.all([...clients].map(client => client.close().catch(() => undefined)));
    await Promise.all([runtime, backend].map(server => new Promise(resolve => server.close(resolve))));
  });

  const client = new Client({ name: 'aspect-review-test', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${backendOrigin}/harness-aspect-review-mcp`), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
  clients.add(client);
  const tools = await client.listTools();
  assert.deepEqual(tools.tools.map(tool => tool.name), ['aspect_review_append']);
  const result = await client.callTool({ name: 'aspect_review_append', arguments: { aspectPath: 'UI ENV.Layout.Workbench', result: '未发现问题。' } });
  assert.equal(JSON.parse(result.content[0].text).completedCount, 1);
  assert.equal(calls.at(-1).action, 'aspect-review-append');
  assert.ok(calls.slice(0, -1).every(call => call.action === 'aspect-review-project'));
  assert.ok(calls.every(call => call.token === token));

  const denied = await fetch(`${backendOrigin}/harness-aspect-review-mcp`, {
    method: 'POST', headers: { authorization: `Bearer ${'b'.repeat(64)}`, 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'unauthorized', version: '1' } } }),
  });
  assert.equal(denied.status, 403);
});
