import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

test('Harness ticket serials remain unique across concurrent creates and persisted review approval is external-only', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'harness-ticket-lifecycle-'));
  const legacy = path.join(root, 'legacy');
  const ticketDir = path.join(root, 'project', '.Alpha_Workspace', 'harness', 'tickets');
  await mkdir(ticketDir, { recursive: true });
  process.env.ALPHA_WORKSPACE_ROOT = path.join(root, 'project');
  process.env.ALPHA_HARNESS_PROJECT_DATA_DIR = path.join(root, 'project', '.Alpha_Workspace', 'harness');
  process.env.ALPHA_HARNESS_DATA_DIR = legacy;
  t.after(async () => {
    delete process.env.ALPHA_WORKSPACE_ROOT;
    delete process.env.ALPHA_HARNESS_PROJECT_DATA_DIR;
    delete process.env.ALPHA_HARNESS_DATA_DIR;
    await rm(root, { recursive: true, force: true });
  });
  const { handleRequest, issueTicketAgentToken, ticketStartConflict } = await import(`../../../Harness ENV/src/Runtime/service.ts?lifecycle=${Date.now()}`);
  const response = async (method, action, payload = {}, headers = new Headers()) => {
    const url = new URL(`/api/harness${method === 'GET' ? `?action=${action}` : ''}`, 'http://127.0.0.1');
    const result = await handleRequest(method, url, method === 'POST' ? JSON.stringify({ action, ...payload }) : '', headers);
    return result.json();
  };

  const oldId = '10000000-0000-4000-8000-000000000001';
  const oldTicket = { id: oldId, title: '旧工单', requirement: '历史记录', status: 'closed', conversationId: null, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' };
  await writeFile(path.join(ticketDir, `${oldId}.json`), JSON.stringify(oldTicket));
  const migrated = await response('GET', 'tickets');
  assert.equal(migrated.tickets[0].status, 'approved');
  assert.equal(migrated.tickets[0].serialNumber, 1);

  const created = await Promise.all([
    response('POST', 'ticket-create', { title: '并发一', requirement: '测试唯一编号' }),
    response('POST', 'ticket-create', { title: '并发二', requirement: '测试唯一编号' }),
  ]);
  const serials = [1, ...created.map(item => item.ticket.serialNumber)];
  assert.equal(new Set(serials).size, 3);
  assert.deepEqual([...serials].sort((a, b) => a - b), [1, 2, 3]);

  const active = { ...created[0].ticket, status: 'active', conversationId: 'bound-conversation', executionPlan: [{ id: 'read-related-documents', title: '阅读工单相关文档', status: 'completed' }, { id: 'analyze-requirement', title: '分析需求与实现方案', status: 'completed' }, { id: 'sync-code-and-test-ownership', title: '完成代码与测试认领', status: 'completed' }] };
  await writeFile(path.join(ticketDir, `${active.id}.json`), JSON.stringify(active));
  const token = issueTicketAgentToken(active.id, 'bound-conversation');
  const agentHeaders = new Headers({ 'x-harness-ticket-agent-token': token });
  const review = await response('POST', 'ticket-agent-submit-review', {}, agentHeaders);
  assert.equal(review.ticket.status, 'review');
  assert.equal((await response('POST', 'ticket-agent-submit-review', {}, agentHeaders)).ticket?.status, undefined, 'the agent credential is invalid after submission');

  const queued = created[1].ticket;
  const listing = await response('GET', 'tickets');
  assert.match(ticketStartConflict(listing.tickets, queued.id), /等待审核/);
  assert.equal((await response('POST', 'ticket-approve', { ticketId: queued.id })).error, '只有待审核工单可以批准');
  assert.equal((await response('POST', 'ticket-approve', { ticketId: active.id })).ticket.status, 'approved');
  assert.equal(ticketStartConflict((await response('GET', 'tickets')).tickets, queued.id), null);

  const sequence = JSON.parse(await readFile(path.join(ticketDir, 'sequence.json'), 'utf8'));
  assert.equal(sequence.lastAssigned, 3);
});
