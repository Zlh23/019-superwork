import test from 'node:test';
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { createBackendServer } from '@backend/Gateway/server.ts';

async function listen(server) {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return `http://127.0.0.1:${server.address().port}`;
}

async function startTicketAgentMcpTest(t) {
  const token = 'a'.repeat(64);
  const actions = [];
  const runtime = (await import('node:http')).createServer(async (request, response) => {
    let raw = '';
    for await (const chunk of request) raw += chunk;
    const body = JSON.parse(raw);
    actions.push({ action: body.action, body, token: request.headers['x-harness-ticket-agent-token'] });
    const result = body.action === 'ticket-agent-read'
      ? { ticket: { title: '只读验收', requirement: '不得改写', acceptanceCriteria: [], executionPlan: [], status: 'active' } }
      : body.action === 'ticket-agent-submit-review'
        ? { ticket: { title: '只读验收', requirement: '不得改写', status: 'review' } }
        : { ticket: { title: '只读验收', requirement: '不得改写', acceptanceCriteria: body.acceptanceCriteria, executionPlan: body.executionPlan, status: 'active' } };
    response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(result));
  });
  const runtimeOrigin = await listen(runtime);
  const backend = createBackendServer({ harnessRuntimeUrl: runtimeOrigin });
  const origin = await listen(backend);
  const client = new Client({ name: 'internal-ticket-agent', version: '1.0.0' });
  t.after(async () => {
    await client.close();
    await Promise.all([runtime, backend].map(server => new Promise(resolve => server.close(resolve))));
  });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${origin}/harness-ticket-agent-mcp`), { requestInit: { headers: { authorization: `Bearer ${token}` } } }));
  return { client, actions, origin, token };
}

test('Ticket Agent MCP context is session-bound and exposes only its dedicated tools', async t => {
  const { client, actions, origin } = await startTicketAgentMcpTest(t);
  const unauthenticated = await fetch(`${origin}/harness-ticket-agent-mcp`, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'external-agent', version: '1' } } }) });
  assert.equal(unauthenticated.status, 401);
  const listed = await client.listTools();
  assert.deepEqual(listed.tools.map(tool => tool.name).sort(), ['ticket_context', 'ticket_submit_review', 'ticket_update']);
  const context = await client.callTool({ name: 'ticket_context', arguments: {} });
  assert.match(context.content[0].text, /不得改写/);
  assert.deepEqual(actions.map(item => item.action), ['ticket-agent-read']);
});

test('Ticket Agent MCP updates only acceptance criteria and execution plan', async t => {
  const { client, actions, token } = await startTicketAgentMcpTest(t);
  const update = await client.callTool({ name: 'ticket_update', arguments: { acceptanceCriteria: ['需求保持原文'], executionPlan: [{ id: 'read', title: '读取上下文', status: 'in_progress' }] } });
  assert.match(update.content[0].text, /读取上下文/);
  assert.equal('requirement' in actions[0].body, false);
  assert.ok(actions.every(item => item.token === token));
  assert.deepEqual(actions.map(item => item.action), ['ticket-agent-update']);
});

test('Ticket Agent MCP can submit review but cannot approve the ticket', async t => {
  const { client, actions, token } = await startTicketAgentMcpTest(t);
  const submit = await client.callTool({ name: 'ticket_submit_review', arguments: {} });
  assert.match(submit.content[0].text, /review/);
  assert.ok(actions.every(item => item.token === token));
  assert.deepEqual(actions.map(item => item.action), ['ticket-agent-submit-review']);
  assert.deepEqual(actions[0].body, { action: 'ticket-agent-submit-review' });
});
