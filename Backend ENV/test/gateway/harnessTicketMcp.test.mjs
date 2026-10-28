import test from 'node:test';
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { createBackendServer } from '../../src/Gateway/server.ts';

async function listen(server) {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return `http://127.0.0.1:${server.address().port}`;
}

async function createTicketControlClient(t) {
  const tickets = new Map();
  let serial = 0;
  const runtime = (await import('node:http')).createServer(async (request, response) => {
    const url = new URL(request.url, 'http://127.0.0.1');
    if (request.method === 'GET' && url.searchParams.get('action') === 'ticket') {
      const ticket = tickets.get(url.searchParams.get('id'));
      response.writeHead(ticket ? 200 : 404, { 'content-type': 'application/json' }).end(JSON.stringify(ticket ? { ticket, transcript: ticket.transcript } : { error: 'not found' }));
      return;
    }
    if (request.method !== 'POST' || url.pathname !== '/api/harness') { response.writeHead(404).end(); return; }
    let raw = '';
    for await (const chunk of request) raw += chunk;
    const body = JSON.parse(raw);
    if (body.action === 'ticket-create') {
      serial += 1;
      const type = body.type === 'version_release' ? 'version_release' : 'task';
      const ticket = { id: `00000000-0000-4000-8000-${String(serial).padStart(12, '0')}`, serialNumber: serial, type, title: type === 'version_release' ? '更新版本' : body.title, requirement: type === 'version_release' ? '完整版本交付：验证、推送 GitHub main 并创建 Alpha tag。' : body.requirement, status: 'queued', conversationId: null, transcript: null };
      tickets.set(ticket.id, ticket);
      response.writeHead(201, { 'content-type': 'application/json' }).end(JSON.stringify({ ticket }));
      return;
    }
    if (body.action === 'ticket-start' || body.action === 'ticket-send') {
      const ticket = tickets.get(body.ticketId);
      if (!ticket) { response.writeHead(404).end(JSON.stringify({ error: 'not found' })); return; }
      if (body.action === 'ticket-start') { ticket.status = 'active'; ticket.conversationId = `conversation-${ticket.id}`; }
      const message = body.message || ticket.requirement;
      const answer = `${body.action}:${message}`;
      const messages = ticket.transcript?.messages || [];
      messages.push({ role: 'user', content: message }, { role: 'assistant', content: answer });
      ticket.transcript = { conversation: { id: ticket.conversationId }, messages, activity: [] };
      response.writeHead(200, { 'content-type': 'text/event-stream' });
      response.write(`data: ${JSON.stringify({ type: 'conversation', conversation: ticket.transcript.conversation })}\n\n`);
      await new Promise(resolve => setTimeout(resolve, 35));
      response.write(`data: ${JSON.stringify({ type: 'delta', text: answer })}\n\n`);
      response.end('data: {"type":"done"}\n\n');
      return;
    }
    response.writeHead(400).end(JSON.stringify({ error: 'unsupported action' }));
  });
  const runtimeOrigin = await listen(runtime);
  const backend = createBackendServer({ harnessRuntimeUrl: runtimeOrigin });
  const origin = await listen(backend);
  const client = new Client({ name: 'ticket-turn-test', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${origin}/harness-control-mcp`)));
  t.after(async () => {
    await client.close();
    await Promise.all([runtime, backend].map(server => new Promise(resolve => server.close(resolve))));
  });
  const invoke = async (name, args) => {
    const result = await client.callTool({ name, arguments: args });
    return { ...result, value: result.isError ? null : JSON.parse(result.content[0].text) };
  };
  return { invoke };
}

function sse(conversation, answer) {
  return new Response(new ReadableStream({
    async start(controller) {
      controller.enqueue(new TextEncoder().encode(`data: ${JSON.stringify({ type: 'conversation', conversation })}\n\n`));
      await new Promise(resolve => setTimeout(resolve, 40));
      controller.enqueue(new TextEncoder().encode(`data: ${JSON.stringify({ type: 'delta', text: answer })}\n\n`));
      controller.enqueue(new TextEncoder().encode('data: {"type":"done"}\n\n'));
      controller.close();
    },
  }), { headers: { 'content-type': 'text/event-stream' } });
}

test('ticket MCP enforces unique serials, four statuses, review submission and external approval', async t => {
  const tickets = new Map();
  let next = 1;
  const runtime = (await import('node:http')).createServer(async (request, response) => {
    const url = new URL(request.url, 'http://127.0.0.1');
    if (request.method === 'GET' && url.searchParams.get('action') === 'tickets') {
      response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ tickets: [...tickets.values()] }));
      return;
    }
    if (request.method === 'GET' && url.searchParams.get('action') === 'ticket') {
      const ticket = tickets.get(url.searchParams.get('id'));
      response.writeHead(ticket ? 200 : 404, { 'content-type': 'application/json' }).end(JSON.stringify(ticket ? { ticket, transcript: ticket.transcript || null } : { error: '工单不存在' }));
      return;
    }
    if (request.method === 'POST') {
      let raw = '';
      for await (const chunk of request) raw += chunk;
      const body = JSON.parse(raw);
      if (body.action === 'ticket-create') {
        const id = `00000000-0000-4000-8000-${String(next++).padStart(12, '0')}`;
        const ticket = { id, serialNumber: next, title: body.title, requirement: body.requirement, status: 'queued', conversationId: null };
        tickets.set(id, ticket);
        response.writeHead(201, { 'content-type': 'application/json' }).end(JSON.stringify({ ticket }));
        return;
      }
      if (body.action === 'ticket-start' || body.action === 'ticket-send') {
        const ticket = tickets.get(body.ticketId);
        if (!ticket) { response.writeHead(404, { 'content-type': 'application/json' }).end(JSON.stringify({ error: '工单不存在' })); return; }
        if (body.action === 'ticket-start') {
          if (ticket.status !== 'queued' || [...tickets.values()].some(item => item.id !== ticket.id && ['active', 'review'].includes(item.status))) {
            response.writeHead(409, { 'content-type': 'application/json' }).end(JSON.stringify({ error: '已有工单正在执行或工单状态不允许开始' })); return;
          }
          ticket.status = 'active';
          ticket.conversationId = `conversation-${ticket.id}`;
        }
        if (body.action === 'ticket-send' && ticket.status !== 'active') {
          response.writeHead(409, { 'content-type': 'application/json' }).end(JSON.stringify({ error: '只有活动工单可以对话' })); return;
        }
        const message = body.message || ticket.requirement;
        const messages = ticket.transcript?.messages || [];
        messages.push({ role: 'user', content: message });
        const answer = `${body.action}:${message}`;
        if (message === '完成，提交审核') ticket.status = 'review';
        messages.push({ role: 'assistant', content: answer });
        ticket.transcript = { conversation: { id: ticket.conversationId }, messages, activity: [{ kind: 'turn', event: '本轮完成' }] };
        response.writeHead(200, { 'content-type': 'text/event-stream' });
        const stream = sse({ id: ticket.conversationId }, answer);
        for await (const chunk of stream.body) response.write(chunk);
        response.end();
        return;
      }
      if (body.action === 'ticket-approve') {
        const ticket = tickets.get(body.ticketId);
        if (!ticket) { response.writeHead(404, { 'content-type': 'application/json' }).end(JSON.stringify({ error: '工单不存在' })); return; }
        if (ticket.status !== 'review') { response.writeHead(409, { 'content-type': 'application/json' }).end(JSON.stringify({ error: '只有待审核工单可以批准' })); return; }
        ticket.status = 'approved';
        response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ ticket }));
        return;
      }
    }
    response.writeHead(404, { 'content-type': 'application/json' }).end(JSON.stringify({ error: 'not found' }));
  });
  const runtimeOrigin = await listen(runtime);
  const backend = createBackendServer({ harnessRuntimeUrl: runtimeOrigin });
  const origin = await listen(backend);
  const client = new Client({ name: 'ticket-mcp-test', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${origin}/harness-control-mcp`)));
  t.after(async () => {
    await client.close();
    await Promise.all([runtime, backend].map(server => new Promise(resolve => server.close(resolve))));
  });
  const invoke = async (name, args) => {
    const result = await client.callTool({ name, arguments: args });
    return { ...result, value: result.isError ? null : JSON.parse(result.content[0].text) };
  };

  const tools = await client.listTools();
  assert.deepEqual(new Set(tools.tools.map(tool => tool.name)), new Set(['ticket', 'ticket_start', 'ticket_continue', 'harness']));
  const first = (await invoke('ticket', { action: 'create', title: '第一个工单', requirement: '调查问题' })).value.ticket;
  const second = (await invoke('ticket', { action: 'create', title: '第二个工单', requirement: '修复功能' })).value.ticket;
  assert.equal(first.status, 'queued');
  assert.equal(second.status, 'queued');
  assert.notEqual(first.serialNumber, second.serialNumber);

  const startAt = Date.now();
  const firstReply = await invoke('ticket_start', { ticketId: first.id });
  assert.equal(firstReply.value.answer, 'ticket-start:调查问题');
  assert.ok(Date.now() - startAt >= 30, 'start must wait for the Runtime reply');
  assert.equal(firstReply.value.conversation.messages.at(-1).content, 'ticket-start:调查问题', 'start returns the completed conversation after the agent reply');
  assert.equal((await invoke('ticket_start', { ticketId: second.id })).isError, true);
  const continueAt = Date.now();
  const continued = await invoke('ticket_continue', { ticketId: first.id, message: '继续' });
  assert.equal(continued.value.answer, 'ticket-send:继续');
  assert.ok(Date.now() - continueAt >= 30, 'continue must wait for the Runtime reply');
  assert.deepEqual(continued.value.conversation.messages.slice(-2).map(message => message.content), ['继续', 'ticket-send:继续']);

  const review = await invoke('ticket_continue', { ticketId: first.id, message: '完成，提交审核' });
  assert.equal(tickets.get(first.id).status, 'review');
  assert.equal(review.value.ticket.status, 'review');
  assert.equal((await invoke('ticket_continue', { ticketId: first.id, message: '再改一点' })).isError, true);
  assert.equal((await invoke('ticket_start', { ticketId: second.id })).isError, true, 'review remains active in the serial queue');
  const approved = await invoke('ticket', { action: 'approve', ticketId: first.id });
  assert.equal(approved.value.ticket.status, 'approved');
  assert.equal(tickets.get(second.id).status, 'queued', 'approving one ticket must not start the queued ticket');
  assert.equal((await invoke('ticket', { action: 'read', ticketId: second.id })).value.ticket.status, 'queued');
  const secondReply = await invoke('ticket_start', { ticketId: second.id });
  assert.equal(secondReply.value.answer, 'ticket-start:修复功能');
});

test('ticket MCP creates a queued special version update ticket without starting it', async t => {
  const { invoke } = await createTicketControlClient(t);
  const result = await invoke('ticket', { action: 'create', type: 'version_release' });
  assert.notEqual(result.isError, true, JSON.stringify(result.content));
  assert.equal(result.value.ticket.type, 'version_release');
  assert.equal(result.value.ticket.title, '更新版本');
  assert.equal(result.value.ticket.status, 'queued');
  assert.match(result.value.ticket.requirement, /GitHub main/);
});

test('ticket_start blocks until the agent reply is in the ticket transcript', async t => {
  const { invoke } = await createTicketControlClient(t);
  const ticket = (await invoke('ticket', { action: 'create', title: '启动验证', requirement: '执行工单' })).value.ticket;
  const result = await invoke('ticket_start', { ticketId: ticket.id });
  assert.notEqual(result.isError, true, JSON.stringify(result.content));
  assert.equal(result.value.answer, 'ticket-start:执行工单');
  assert.equal(result.value.conversation.messages.at(-1).content, 'ticket-start:执行工单');
});

test('ticket_continue blocks until its reply is appended to the existing transcript', async t => {
  const { invoke } = await createTicketControlClient(t);
  const ticket = (await invoke('ticket', { action: 'create', title: '继续验证', requirement: '开始工作' })).value.ticket;
  await invoke('ticket_start', { ticketId: ticket.id });
  const result = await invoke('ticket_continue', { ticketId: ticket.id, message: '继续执行' });
  assert.notEqual(result.isError, true, JSON.stringify(result.content));
  assert.equal(result.value.answer, 'ticket-send:继续执行');
  assert.deepEqual(result.value.conversation.messages.slice(-2).map(message => message.content), ['继续执行', 'ticket-send:继续执行']);
});
