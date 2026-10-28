import assert from 'node:assert/strict';
import test from 'node:test';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { HarnessWindow, modelSelectOptions } from '../../../src/Layout/components/HarnessWindow.tsx';
import { WorkspaceLayoutProvider } from '../../../src/Layout/workspace/WorkspaceLayout.tsx';
import { ASPECT_REVIEW_MESSAGE_TEMPLATE, ASPECT_REVIEW_ROLE_PROMPT, aspectReviewMcpApprovalResult, buildAspectReviewMcpOverrides, buildCodexContext, buildTicketAgentMcpOverrides, buildTicketAgentRolePrompt, codexThreadStartParams, createFixedTicketExecutionPlan, enforceFixedTicketExecutionPlan, handleRequest, harnessProjectDataRoot, migrateConversationFiles, parseOpenAIModels, runLocalModelTurn, ticketAgentMcpApprovalResult, ticketPlanReadyForReview, ticketStartConflict, validateProviderConfig, validateRoleDraft, validateTicketAgentUpdate } from '../../../../Harness ENV/src/Runtime/service.ts';
import { callHarnessMcpTool, closeHarnessMcp, listHarnessMcpTools, openHarnessMcp } from '../../../../Harness ENV/src/Runtime/backendMcpClient.ts';
import { harnessMcpAllowsTool, HARNESS_MCP_TOOL_NAMES } from '../../../../Backend ENV/src/Harness Tools/harnessMcpPolicy.ts';

test('Harness conversations default to the project Alpha Workspace data directory', () => {
  assert.equal(harnessProjectDataRoot('/project/example'), path.join('/project/example', '.Alpha_Workspace', 'harness'));
});

test('Harness migrates existing conversation files without deleting the source or overwriting conflicts', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'alpha-harness-migration-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const source = path.join(root, 'legacy', 'conversations');
  const target = path.join(root, 'project', '.Alpha_Workspace', 'harness', 'conversations');
  await mkdir(source, { recursive: true });
  const id = '12345678-1234-4234-8234-123456789abc';
  const records = new Map([
    [`${id}.json`, '{"id":"12345678-1234-4234-8234-123456789abc"}\n'],
    [`${id}.jsonl`, '{"role":"user","content":"保留对话"}\n'],
    [`${id}.events.jsonl`, '{"kind":"tool","event":"记录活动"}\n'],
  ]);
  for (const [name, content] of records) await writeFile(path.join(source, name), content, { mode: 0o600 });
  assert.equal(await migrateConversationFiles(source, target), records.size);
  assert.deepEqual(new Set(await readdir(target)), new Set(records.keys()));
  for (const [name, content] of records) assert.equal(await readFile(path.join(target, name), 'utf8'), content);
  assert.equal(await readdir(source).then((files) => files.length), records.size);
  await writeFile(path.join(target, `${id}.jsonl`), 'conflicting target\n');
  await assert.rejects(migrateConversationFiles(source, target), /迁移冲突/);
  assert.equal(await readFile(path.join(source, `${id}.jsonl`), 'utf8'), records.get(`${id}.jsonl`));
});

test('OpenAI compatible provider accepts arbitrary HTTP or HTTPS Base URLs without a configured model', () => {
  assert.deepEqual(validateProviderConfig({ baseUrl: 'https://api.example.com/v1/', apiKey: 'secret' }), { baseUrl: 'https://api.example.com/v1', apiKey: 'secret' });
  assert.deepEqual(validateProviderConfig({ baseUrl: 'http://192.168.1.20:8000/v1', model: 'ignored-old-default' }), { baseUrl: 'http://192.168.1.20:8000/v1' });
  assert.throws(() => validateProviderConfig({ baseUrl: 'file:///tmp/models' }), /HTTP\/HTTPS/);
  assert.throws(() => validateProviderConfig({ baseUrl: 'https://user:pass@api.example.com/v1' }), /HTTP\/HTTPS/);
  assert.throws(() => validateProviderConfig({ baseUrl: 'https://api.example.com/v1?token=secret' }), /HTTP\/HTTPS/);
});

test('Harness roles require a named provider model and a role prompt', () => {
  assert.deepEqual(validateRoleDraft({ name: '项目助手', provider: 'codex', model: 'gpt-6.1-sol', configuration: 'low', rolePrompt: '先阅读 Feature，再实现。' }), {
    name: '项目助手', description: '', provider: 'codex', model: 'gpt-6.1-sol', configuration: 'low', rolePrompt: '先阅读 Feature，再实现。',
  });
  assert.throws(() => validateRoleDraft({ name: '无提示角色', provider: 'codex', model: 'gpt-6.1-sol', rolePrompt: '' }), /角色提示词/);
  assert.throws(() => validateRoleDraft({ name: '无模型角色', provider: 'local', model: '', rolePrompt: '有效提示' }), /绑定有效模型/);
});

test('Codex role stores prompt and model without Harness tool permissions', () => {
  const role = validateRoleDraft({ name: 'Codex 助手', provider: 'codex', model: 'gpt-6.1-sol', configuration: 'low', rolePrompt: '始终遵循这个角色提示。', allowedTools: [] });
  assert.deepEqual(role, { name: 'Codex 助手', description: '', provider: 'codex', model: 'gpt-6.1-sol', configuration: 'low', rolePrompt: '始终遵循这个角色提示。' });
  assert.equal(Object.hasOwn(role, 'allowedTools'), false);
  assert.throws(() => validateRoleDraft({ name: 'Codex 助手', provider: 'codex', model: 'gpt-6.1-sol', rolePrompt: '提示', allowedTools: ['read_source'] }), /不配置 Harness 工具权限/);
});

test('Codex conversation includes role prompt and requests its selected native CLI model', () => {
  const context = buildCodexContext([{ role: 'user', content: '之前的消息' }, { role: 'assistant', content: '之前的回答' }], '现在的问题', '只负责解释。');
  assert.match(context, /只负责解释/);
  assert.match(context, /之前的消息/);
  assert.match(context, /现在的问题/);
  const params = codexThreadStartParams('gpt-6.1-sol', 'low');
  assert.equal(params.model, 'gpt-6.1-sol');
  assert.equal(params.config.model_reasoning_effort, 'low');
  assert.equal(params.ephemeral, true);
});

test('Ticket start permits only one active ticket and does not treat queued tickets as active', () => {
  const active = { id: '11111111-1111-4111-8111-111111111111', status: 'active' };
  const queued = { id: '22222222-2222-4222-8222-222222222222', status: 'queued' };
  assert.match(ticketStartConflict([active, queued], queued.id), /已有工单正在执行或等待审核/);
  assert.equal(ticketStartConflict([{ ...active, status: 'closed' }, queued], queued.id), null);
  assert.equal(ticketStartConflict([{ ...queued, status: 'active' }], queued.id), '工单已经开始');
  assert.equal(ticketStartConflict([], queued.id), '工单不存在');
});

test('Ticket execution plans keep document reading, analysis and final code/test ownership steps fixed and ordered', () => {
  const initial = createFixedTicketExecutionPlan();
  assert.deepEqual(initial.map(({ id, title, status }) => ({ id, title, status })), [
    { id: 'read-related-documents', title: '阅读工单相关文档', status: 'pending' },
    { id: 'analyze-requirement', title: '分析需求与实现方案', status: 'pending' },
    { id: 'sync-code-and-test-ownership', title: '完成代码与测试认领', status: 'pending' },
  ]);
  assert.deepEqual(enforceFixedTicketExecutionPlan([]).map((step) => step.id), initial.map((step) => step.id), 'an omitted plan is populated with fixed steps');
  const readDone = { ...initial[0], status: 'completed' };
  const analyze = { ...initial[1], status: 'completed' };
  const finish = { ...initial[2], status: 'pending' };
  assert.throws(() => enforceFixedTicketExecutionPlan([{ ...initial[1], status: 'in_progress' }]), /完成「阅读工单相关文档」/);
  assert.throws(() => enforceFixedTicketExecutionPlan([readDone, { ...analyze, status: 'in_progress' }, { id: 'code', title: '修改代码', status: 'in_progress' }]), /最多只能有一个进行中的步骤/);
  assert.throws(() => enforceFixedTicketExecutionPlan([readDone, { ...analyze, status: 'pending' }, { id: 'code', title: '修改代码', status: 'in_progress' }, finish]), /完成「分析需求与实现方案」/);
  assert.throws(() => enforceFixedTicketExecutionPlan([{ ...initial[0], title: '其他步骤', status: 'pending' }]), /固定步骤.*不可修改/);
  const plan = enforceFixedTicketExecutionPlan([readDone, analyze, { id: 'code', title: '修改代码和测试', status: 'completed' }, { ...finish, status: 'completed' }]);
  assert.deepEqual(plan.map((step) => step.id), ['read-related-documents', 'analyze-requirement', 'code', 'sync-code-and-test-ownership']);
  assert.equal(ticketPlanReadyForReview(plan), true);
  assert.deepEqual(enforceFixedTicketExecutionPlan([{ id: 'code', title: '中间步骤', status: 'pending' }, finish]).map((step) => step.id), ['read-related-documents', 'analyze-requirement', 'code', 'sync-code-and-test-ownership'], 'fixed steps retain canonical positions regardless of incoming plan order');
  assert.equal(ticketPlanReadyForReview(enforceFixedTicketExecutionPlan([readDone, analyze, { id: 'code', title: '修改代码和测试', status: 'in_progress' } ])), false);
  assert.match(buildTicketAgentRolePrompt('工单角色提示词'), /先用工单项目 MCP 读取项目状态和与需求相关的全部 Alpha Workspace 文档/);
  assert.match(buildTicketAgentRolePrompt('工单角色提示词'), /源码认领和测试认领/);
});

test('OpenAI compatible model responses become selectable and deduplicate model IDs', () => {
  assert.deepEqual(parseOpenAIModels({ data: [{ id: 'gpt-a' }, { id: 'gpt-a' }], models: [{ name: 'local-b' }] }), [
    { model: 'gpt-a', displayName: 'gpt-a' },
    { model: 'local-b', displayName: 'local-b' },
  ]);
  assert.deepEqual(parseOpenAIModels({ data: [] }), []);
});

test('Backend Harness MCP policy includes only project reading and ownership tools', () => {
  assert.deepEqual([...HARNESS_MCP_TOOL_NAMES].sort(), ['read_document', 'read_source', 'search', 'source_ownership', 'state', 'test_ownership']);
  assert.equal(harnessMcpAllowsTool('project'), false);
  assert.equal(harnessMcpAllowsTool('version_history'), false);
  assert.equal(harnessMcpAllowsTool('environment'), false);
  assert.equal(harnessMcpAllowsTool('domain'), false);
  assert.equal(harnessMcpAllowsTool('aspect'), false);
  assert.equal(harnessMcpAllowsTool('apply_patches'), false);
  assert.equal(harnessMcpAllowsTool('test_ownership'), true);
});

test('Harness Runtime reads the Backend MCP tool list and forwards tool calls through its restricted endpoint', async (t) => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init) => {
    const request = init.body ? JSON.parse(init.body) : null;
    calls.push({ url: String(url), method: init.method, request });
    if (init.method === 'DELETE') return new Response(null, { status: 200 });
    if (request?.method === 'initialize') return new Response('event: message\ndata: {"jsonrpc":"2.0","id":1,"result":{"protocolVersion":"2025-03-26"}}\n\n', { status: 200, headers: { 'content-type': 'text/event-stream', 'mcp-session-id': 'test-session' } });
    if (request?.method === 'tools/list') return new Response('event: message\ndata: {"jsonrpc":"2.0","id":2,"result":{"tools":[{"name":"environment","description":"Manage environments","inputSchema":{"type":"object","properties":{"action":{"type":"string"}}}}]}}\n\n', { status: 200, headers: { 'content-type': 'text/event-stream' } });
    if (request?.method === 'tools/call') return new Response('event: message\ndata: {"jsonrpc":"2.0","id":3,"result":{"content":[{"type":"text","text":"Environment changed"}]}}\n\n', { status: 200, headers: { 'content-type': 'text/event-stream' } });
    return new Response(null, { status: 202 });
  };
  t.after(() => { globalThis.fetch = originalFetch; });
  const session = await openHarnessMcp('http://127.0.0.1:9765', '010-my-alpha-workspace');
  assert.deepEqual(await listHarnessMcpTools(session), [{ type: 'function', function: { name: 'environment', description: 'Manage environments', parameters: { type: 'object', properties: { action: { type: 'string' } } } } }]);
  assert.equal(await callHarnessMcpTool(session, 'environment', '{"project":"other-project","action":"list"}', '010-my-alpha-workspace'), 'Environment changed');
  await closeHarnessMcp(session);
  assert.ok(calls.every((call) => call.url.endsWith('/harness-mcp?project=010-my-alpha-workspace')));
  assert.deepEqual(calls.find((call) => call.request?.method === 'tools/call').request.params, { name: 'environment', arguments: { project: '010-my-alpha-workspace', action: 'list' } });
});

test('Harness local model receives Backend tools, forwards calls, then continues to a final answer', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'alpha-harness-local-turn-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(path.join(root, 'Harness ENV'));
  await writeFile(path.join(root, 'Harness ENV', 'sample.ts'), 'export const value = 1;\n');
  const originalFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (url, init) => {
    const request = JSON.parse(init.body);
    if (String(url).includes('/harness-mcp?project=')) {
      if (request.method === 'initialize') return new Response('event: message\ndata: {"jsonrpc":"2.0","id":1,"result":{"protocolVersion":"2025-03-26"}}\n\n', { status: 200, headers: { 'content-type': 'text/event-stream', 'mcp-session-id': 'turn-session' } });
      if (request.method === 'tools/list') return new Response('event: message\ndata: {"jsonrpc":"2.0","id":2,"result":{"tools":[{"name":"read_document","description":"Read project document","inputSchema":{"type":"object","properties":{"project":{"type":"string"}},"required":["project"]}}]}}\n\n', { status: 200, headers: { 'content-type': 'text/event-stream' } });
      if (request.method === 'tools/call') return new Response('event: message\ndata: {"jsonrpc":"2.0","id":3,"result":{"content":[{"type":"text","text":"Project feature details"}]}}\n\n', { status: 200, headers: { 'content-type': 'text/event-stream' } });
      return new Response(null, { status: 202 });
    }
    requests.push(request);
    if (requests.length === 1) return Response.json({ choices: [{ message: { role: 'assistant', content: null, tool_calls: [{ id: 'call-1', type: 'function', function: { name: 'read_document', arguments: JSON.stringify({ project: 'ignored' }) } }] } }] });
    return Response.json({ choices: [{ message: { role: 'assistant', content: '我读到了项目 Feature。' } }] });
  };
  const conversationId = randomUUID();
  const eventsFile = path.join(harnessProjectDataRoot(new URL('../../../../', import.meta.url).pathname), 'conversations', `${conversationId}.events.jsonl`);
  t.after(async () => { globalThis.fetch = originalFetch; await rm(eventsFile, { force: true }); });
  const deltas = [];
  const answer = await runLocalModelTurn({ config: { baseUrl: 'http://model.test/v1' }, model: 'test-model', history: [], message: '读一下文件', rolePrompt: '先读取 Feature 契约。', allowedTools: ['read_document'], conversationId, turnId: randomUUID(), signal: new AbortController().signal, emit: (event) => { if (event.type === 'delta') deltas.push(event.text); }, projectRoot: root });
  assert.equal(answer, '我读到了项目 Feature。');
  assert.deepEqual(deltas, ['我读到了项目 Feature。']);
  assert.deepEqual(requests[0].tools.map((tool) => tool.function.name), ['read_document']);
  assert.match(requests[0].messages[0].content, /先读取 Feature 契约。/);
  assert.equal(requests[1].messages.at(-1).role, 'tool');
  assert.equal(requests[1].messages.at(-1).content, 'Project feature details');
});

async function mountHarness(t, respond, harnessProps = {}) {
  const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost/' });
  const saved = { window: globalThis.window, document: globalThis.document, fetch: globalThis.fetch, act: globalThis.IS_REACT_ACT_ENVIRONMENT };
  const originalError = console.error;
  const errors = [];
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  globalThis.fetch = async (input, init) => {
    const url = new URL(String(input), 'http://localhost/');
    if (url.searchParams.get('action') === 'roles') {
      const value = await respond(url, init);
      if (value) {
        const payload = await value.clone().json().catch(() => ({}));
        if (Array.isArray(payload.roles)) return value;
      }
      return Response.json({ roles: [{ id: '12345678-1234-4234-8234-123456789abc', name: '默认测试角色', description: '', provider: 'codex', model: 'codex-model', configuration: 'low', rolePrompt: '测试角色提示词', createdAt: '2026-10-27T00:00:00.000Z', updatedAt: '2026-10-27T00:00:00.000Z' }] });
    }
    return respond(url, init);
  };
  console.error = (...args) => errors.push(args.map(String).join(' '));
  const root = createRoot(dom.window.document.getElementById('root'));
  t.after(async () => {
    await act(() => root.unmount());
    dom.window.close();
    globalThis.window = saved.window;
    globalThis.document = saved.document;
    globalThis.fetch = saved.fetch;
    globalThis.IS_REACT_ACT_ENVIRONMENT = saved.act;
    console.error = originalError;
  });
  await act(async () => {
    root.render(React.createElement(WorkspaceLayoutProvider, null,
      React.createElement(HarnessWindow, { projectName: 'test-project', onClose() {}, ...harnessProps }),
    ));
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  return { dom, errors };
}

async function selectSettingsPage(dom, title) {
  const tab = [...dom.window.document.querySelectorAll('[role="tab"]')].find((item) => item.textContent === title);
  assert.ok(tab, `缺少 Harness 设置页签：${title}`);
  await act(async () => { tab.click(); await new Promise((resolve) => setTimeout(resolve, 0)); });
}

test('Harness no-model options have unique keys and render without a React key warning', async (t) => {
  for (const provider of ['codex', 'local']) {
    const options = modelSelectOptions([], provider);
    assert.equal(options.length, 1);
    assert.equal(options[0].key, `empty-model-${provider}`);
  }
  const modelOptions = modelSelectOptions([{ model: 'alpha', displayName: 'Alpha' }, { model: 'beta', displayName: 'Beta' }], 'codex');
  assert.deepEqual(modelOptions.map((option) => option.key), ['alpha', 'beta']);
  const { dom, errors } = await mountHarness(t, (url) => {
    if (url.searchParams.get('action') === 'models') return Response.json({ models: [] });
    if (url.searchParams.get('action') === 'conversations') return Response.json({ conversations: [] });
    return Response.json({ codex: { available: true, authenticated: false }, local: { configured: false } });
  });
  assert.match(dom.window.document.body.textContent, /先创建一个角色|选择角色/);
  assert.equal(errors.some((message) => message.includes('Each child in a list should have a unique "key" prop')), false, errors.join('\n'));
});

test('Harness settings replace the whole chat view, hide the sidebar, and separate settings into pages', async (t) => {
  const { dom } = await mountHarness(t, (url) => {
    if (url.searchParams.get('action') === 'models') return Response.json({ models: [] });
    if (url.searchParams.get('action') === 'conversations') return Response.json({ conversations: [] });
    return Response.json({ codex: { available: true, authenticated: true }, cursor: { available: true, authenticated: false }, local: { configured: false } });
  });
  assert.ok(dom.window.document.querySelector('.harness-window__sidebar'));
  await act(async () => { dom.window.document.querySelector('[aria-label="设置"]').click(); await new Promise((resolve) => setTimeout(resolve, 0)); });
  assert.equal(dom.window.document.querySelector('.harness-window__sidebar'), null);
  assert.ok(dom.window.document.querySelector('[aria-label="Harness 设置分页"]'));
  assert.ok(dom.window.document.querySelector('.harness-window__role-form'));
  assert.ok(dom.window.document.querySelector('.harness-window__settings-tabs'));
  await selectSettingsPage(dom, '连接与用量');
  assert.match(dom.window.document.querySelector('.harness-window__settings-grid').textContent, /Codex 连接/);
  assert.equal(dom.window.document.querySelector('.harness-window__role-form'), null);
  await selectSettingsPage(dom, '本地 API');
  assert.ok(dom.window.document.querySelector('input[type="url"]'));
  assert.doesNotMatch(dom.window.document.querySelector('.harness-window__settings-grid').textContent, /Codex 连接/);
  await act(async () => { dom.window.document.querySelector('[aria-label="返回聊天"]').click(); await new Promise((resolve) => setTimeout(resolve, 0)); });
  assert.ok(dom.window.document.querySelector('.harness-window__sidebar'));
});

test('Harness ticket view is read-only and displays the selected ticket transcript', async (t) => {
  const ticket = { id: '33333333-3333-4333-8333-333333333333', serialNumber: 7, title: '修复登录问题', requirement: '请调查并修复登录报错。', acceptanceCriteria: ['登录成功后跳转到主页。', '密码错误时展示明确提示。'], executionPlan: [{ id: 'inspect', title: '检查登录错误路径', status: 'completed' }, { id: 'fix', title: '修复并验证登录流程', status: 'in_progress' }], status: 'active', conversationId: '44444444-4444-4444-8444-444444444444', createdAt: '2026-10-27T00:00:00.000Z', updatedAt: '2026-10-27T00:01:00.000Z' };
  let currentTicket = ticket;
  let ticketReads = 0;
  const { dom } = await mountHarness(t, (url) => {
    if (url.searchParams.get('action') === 'models') return Response.json({ models: [] });
    if (url.searchParams.get('action') === 'conversations') return Response.json({ conversations: [] });
    if (url.searchParams.get('action') === 'tickets') return Response.json({ tickets: [currentTicket] });
    if (url.searchParams.get('action') === 'ticket') {
      ticketReads += 1;
      return Response.json({ ticket: currentTicket, transcript: { messages: [{ role: 'user', content: currentTicket.requirement }, { role: 'assistant', content: '我会先检查登录流程和错误日志。' }], activity: [
        { id: 'turn-start', createdAt: '2026-10-27T00:01:00.000Z', event: '本轮开始', details: { startedAt: '2026-10-27T00:01:00.000Z' } },
        { id: 'tool-1', createdAt: '2026-10-27T00:01:05.000Z', kind: 'tool', event: '读取项目文件', details: { itemId: 'read-1', path: 'src/login.ts', content: '登录处理函数' } },
        { id: 'turn-end', createdAt: '2026-10-27T00:01:10.000Z', event: '本轮完成', details: { completedAt: '2026-10-27T00:01:10.000Z', usage: { totalTokens: 25, inputTokens: 20, outputTokens: 5 } } },
      ] } });
    }
    return Response.json({ codex: { available: true, authenticated: true }, local: { configured: false } });
  }, { ticketOpenRequest: { ticketId: ticket.id, nonce: 1 } });
  assert.ok(dom.window.document.querySelector('.harness-tickets'));
  const ticketList = dom.window.document.querySelector('.harness-tickets__list[aria-label="项目工单列表"]');
  assert.ok(ticketList);
  assert.match(ticketList.textContent, /修复登录问题/);
  assert.match(ticketList.textContent, /执行中/);
  assert.equal(ticketList.querySelector('button[aria-current="true"] strong').textContent, '#000007 · 修复登录问题');
  assert.equal(dom.window.document.querySelector('.harness-tickets__detail > header button').textContent, '返回聊天');
  const columns = dom.window.document.querySelectorAll('.harness-tickets__columns > .harness-tickets__column');
  assert.equal(columns.length, 3);
  assert.match(columns[0].textContent, /请调查并修复登录报错/);
  assert.match(columns[0].textContent, /验收标准/);
  assert.match(columns[0].textContent, /密码错误时展示明确提示/);
  assert.match(columns[1].textContent, /执行计划/);
  assert.match(columns[1].textContent, /当前步骤/);
  assert.match(columns[1].textContent, /1\/2 步完成/);
  assert.match(columns[1].textContent, /检查登录错误路径/);
  const planSteps = [...columns[1].querySelectorAll('.harness-tickets__plan-step')];
  assert.equal(planSteps.length, 2);
  assert.ok(planSteps.every(step => step.open === false), 'each plan step starts collapsed');
  assert.equal(planSteps[1].querySelector('summary').textContent.includes('当前步骤'), true);
  await act(() => { planSteps[0].open = true; planSteps[0].dispatchEvent(new dom.window.Event('toggle')); });
  assert.match(planSteps[0].textContent, /此步骤暂无补充说明/);
  assert.match(columns[2].textContent, /我会先检查登录流程和错误日志/);
  const ticketAssistant = columns[2].querySelector('.harness-tickets__chat-message.harness-window__message--assistant');
  assert.ok(ticketAssistant);
  assert.equal(ticketAssistant.open, false, 'ticket assistant messages use the collapsed Harness Chat card');
  const ticketProcess = ticketAssistant.querySelector('.harness-window__turn-process');
  assert.ok(ticketProcess);
  assert.equal(ticketProcess.parentElement, ticketAssistant.querySelector('.harness-window__message-content'));
  assert.match(columns[2].textContent, /Token 25（输入 20 · 输出 5）/);
  await act(() => { ticketAssistant.open = true; ticketAssistant.dispatchEvent(new dom.window.Event('toggle')); });
  await act(() => { ticketProcess.open = true; ticketProcess.dispatchEvent(new dom.window.Event('toggle')); });
  assert.match(ticketProcess.textContent, /读取项目文件/);
  const ticketTool = ticketProcess.querySelector('.harness-window__turn-step');
  assert.ok(ticketTool);
  assert.equal(ticketTool.open, false, 'each recorded tool action is independently collapsible');
  assert.equal(columns[0].getAttribute('aria-label'), '工单需求和验收标准');
  assert.equal(columns[1].getAttribute('aria-label'), '执行计划');
  assert.equal(columns[2].getAttribute('aria-label'), '工单对话');
  assert.equal([...dom.window.document.querySelectorAll('.harness-tickets button:not([role="tab"])')].some((button) => /开始|发送|关闭/.test(button.textContent)), false);
  const readsBeforeTicketEvent = ticketReads;
  currentTicket = { ...ticket, status: 'approved', executionPlan: ticket.executionPlan.map((step) => ({ ...step, status: 'completed' })) };
  await act(async () => {
    dom.window.dispatchEvent(new dom.window.CustomEvent('alpha-workspace:project-changed', {
      detail: { project: 'test-project', paths: [`.Alpha_Workspace/harness/tickets/${ticket.id}.json`] },
    }));
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  assert.equal(ticketReads, readsBeforeTicketEvent + 1);
  assert.match(dom.window.document.querySelector('.harness-tickets__detail > header').textContent, /已通过/);
  assert.match(dom.window.document.querySelector('[aria-label="执行计划"]').textContent, /2\/2 步完成/);
  const readsBeforeConversationEvent = ticketReads;
  await act(async () => {
    dom.window.dispatchEvent(new dom.window.CustomEvent('alpha-workspace:project-changed', {
      detail: { project: 'test-project', paths: ['.Alpha_Workspace/harness/conversations/44444444-4444-4444-8444-444444444444.jsonl'] },
    }));
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  assert.equal(ticketReads, readsBeforeConversationEvent + 1);
});

test('Harness ticket view surfaces and resolves Codex approval requests from the ticket activity log', async (t) => {
  const ticket = { id: '55555555-5555-4555-8555-555555555555', title: '审批透传检查', requirement: '检查工单审批。', acceptanceCriteria: [], executionPlan: [], status: 'active', conversationId: '66666666-6666-4666-8666-666666666666', createdAt: '2026-10-28T00:00:00.000Z', updatedAt: '2026-10-28T00:00:00.000Z' };
  const approval = { id: 'approval-activity', createdAt: '2026-10-28T00:00:01.000Z', event: 'Codex 请求操作确认', details: { requestId: '42', method: 'item/commandExecution/requestApproval', params: { command: 'npm run typecheck', cwd: '/project' }, canAccept: true } };
  const decisions = [];
  const { dom } = await mountHarness(t, (url, init) => {
    if (init?.method === 'POST') {
      const body = JSON.parse(init.body);
      if (body.action === 'approval') { decisions.push(body); return Response.json({ resolved: true }); }
    }
    if (url.searchParams.get('action') === 'models') return Response.json({ models: [] });
    if (url.searchParams.get('action') === 'conversations') return Response.json({ conversations: [] });
    if (url.searchParams.get('action') === 'tickets') return Response.json({ tickets: [ticket] });
    if (url.searchParams.get('action') === 'ticket') return Response.json({ ticket, transcript: {
      messages: [{ role: 'user', content: ticket.requirement }],
      activity: decisions.length ? [approval, { id: 'resolved', createdAt: '2026-10-28T00:00:02.000Z', event: '用户已允许', details: { requestId: '42' } }] : [approval],
    } });
    return Response.json({ codex: { available: true, authenticated: true }, local: { configured: false } });
  }, { ticketOpenRequest: { ticketId: ticket.id, nonce: 1 } });
  assert.match(dom.window.document.querySelector('[aria-label="工单对话"]').textContent, /工单 Agent 请求操作确认/);
  assert.match(dom.window.document.querySelector('[aria-label="工单对话"]').textContent, /npm run typecheck/);
  await act(async () => { [...dom.window.document.querySelectorAll('[aria-label="工单对话"] button')].find((button) => button.textContent === '允许').click(); await new Promise((resolve) => setTimeout(resolve, 0)); });
  assert.deepEqual(decisions, [{ action: 'approval', requestId: '42', decision: 'accept', answer: '' }]);
  assert.equal(dom.window.document.querySelector('.harness-window__approval'), null);
});

test('Ticket Agent updates only acceptance criteria and valid progress steps; ticket MCP overrides isolate its toolset', () => {
  assert.deepEqual(validateTicketAgentUpdate({ acceptanceCriteria: ['验收一'], executionPlan: [{ id: 'a', title: '检查', status: 'in_progress' }] }), {
    acceptanceCriteria: ['验收一'], executionPlan: [{ id: 'a', title: '检查', status: 'in_progress' }],
  });
  assert.throws(() => validateTicketAgentUpdate({ requirement: '改写需求' }), /只允许更新验收标准和执行计划/);
  assert.throws(() => validateTicketAgentUpdate({ executionPlan: [{ id: 'a', title: 'A', status: 'in_progress' }, { id: 'b', title: 'B', status: 'in_progress' }] }), /最多只能有一个进行中的步骤/);
  const overrides = buildTicketAgentMcpOverrides({
    externalControl: { url: 'http://127.0.0.1:9765/harness-control-mcp' },
    alphaWorkspace: { url: 'http://127.0.0.1:9765/mcp' },
    remoteMcp: { url: 'https://example.invalid/mcp' },
  }, { otherPlugin: { enabled: true } }, 'http://127.0.0.1:9765/harness-ticket-agent-mcp', 'a'.repeat(64));
  assert.equal(overrides['mcp_servers.externalControl.enabled'], false);
  assert.equal(overrides['mcp_servers.remoteMcp.enabled'], false);
  assert.equal(overrides['mcp_servers.alphaWorkspace.enabled'], false);
  assert.equal(overrides['plugins.otherPlugin.enabled'], false);
  assert.deepEqual(overrides['mcp_servers.harness-ticket-agent'].enabled_tools, ['ticket_context', 'ticket_update', 'ticket_submit_review']);
  assert.equal(overrides['mcp_servers.harness-ticket-agent'].default_tools_approval_mode, 'approve');
  assert.equal(overrides['mcp_servers.harness-ticket-agent-project'].url, 'http://127.0.0.1:9765/harness-ticket-agent-project-mcp');
  assert.deepEqual(overrides['mcp_servers.harness-ticket-agent-project'].enabled_tools, [
    'ticket_project_state', 'ticket_project_search', 'ticket_project_read_document', 'ticket_project_read_source',
    'ticket_project_write_source', 'ticket_project_run_check', 'ticket_project_aspect',
    'ticket_project_domain',
    'ticket_project_source_ownership', 'ticket_project_test_ownership',
  ]);
  assert.equal(ticketAgentMcpApprovalResult({ method: 'mcpServer/elicitation/request', params: { serverName: 'harness-ticket-agent', message: 'Allow the harness-ticket-agent MCP server to run tool "ticket_update"?', _meta: { codex_approval_kind: 'mcp_tool_call' } } }).tool, 'ticket_update');
  assert.equal(ticketAgentMcpApprovalResult({ method: 'mcpServer/elicitation/request', params: { serverName: 'harness-ticket-agent-project', message: 'Allow the harness-ticket-agent-project MCP server to run tool "ticket_project_read_source"?', _meta: { codex_approval_kind: 'mcp_tool_call' } } }).tool, 'ticket_project_read_source');
  assert.equal(ticketAgentMcpApprovalResult({ method: 'mcpServer/elicitation/request', params: { serverName: 'harness-ticket-agent-project', message: 'Allow the harness-ticket-agent-project MCP server to run tool "ticket_project_write_source"?', _meta: { codex_approval_kind: 'mcp_tool_call' } } }).tool, 'ticket_project_write_source');
  assert.equal(ticketAgentMcpApprovalResult({ method: 'mcpServer/elicitation/request', params: { serverName: 'harness-ticket-agent-project', message: 'Allow the harness-ticket-agent-project MCP server to run tool "ticket_project_run_check"?', _meta: { codex_approval_kind: 'mcp_tool_call' } } }).tool, 'ticket_project_run_check');
  assert.equal(ticketAgentMcpApprovalResult({ method: 'mcpServer/elicitation/request', params: { serverName: 'harness-ticket-agent-project', message: 'Allow the harness-ticket-agent-project MCP server to run tool "environment"?', _meta: { codex_approval_kind: 'mcp_tool_call' } } }), null);
  assert.equal(ticketAgentMcpApprovalResult({ method: 'mcpServer/elicitation/request', params: { serverName: 'other-server', message: 'Allow the other MCP server to run tool "ticket_update"?', _meta: { codex_approval_kind: 'mcp_tool_call' } } }), null);
  assert.equal(codexThreadStartParams('gpt-6.1-sol', 'medium', overrides).config['mcp_servers.externalControl.enabled'], false);
});

test('Aspect 审查使用单变量提示词、只读 Codex 线程和唯一报告 MCP 工具', () => {
  assert.equal((ASPECT_REVIEW_MESSAGE_TEMPLATE.match(/\{\{ASPECT_CONTEXT\}\}/g) || []).length, 1);
  assert.match(ASPECT_REVIEW_ROLE_PROMPT, /只读/);
  assert.match(ASPECT_REVIEW_ROLE_PROMPT, /aspect_review_append/);
  const overrides = buildAspectReviewMcpOverrides({ inherited: { enabled: true } }, { 'plugin@test': { enabled: true } }, 'http://127.0.0.1:9765/harness-aspect-review-mcp', 'a'.repeat(64));
  assert.equal(overrides['mcp_servers.inherited.enabled'], false);
  assert.equal(overrides['plugins.plugin@test.enabled'], false);
  assert.deepEqual(overrides['mcp_servers.harness-aspect-review'].enabled_tools, ['aspect_review_append']);
  assert.equal(codexThreadStartParams('gpt-test', '', overrides, 'read-only').sandbox, 'read-only');
  assert.equal(codexThreadStartParams('gpt-test').sandbox, undefined);
  assert.equal(aspectReviewMcpApprovalResult({ method: 'mcpServer/elicitation/request', params: { serverName: 'harness-aspect-review', message: 'Allow the harness-aspect-review MCP server to run tool "aspect_review_append"?', _meta: { codex_approval_kind: 'mcp_tool_call' } } }).result.action, 'accept');
  assert.equal(aspectReviewMcpApprovalResult({ method: 'mcpServer/elicitation/request', params: { serverName: 'harness-aspect-review', message: 'Allow the harness-aspect-review MCP server to run tool "write_source"?', _meta: { codex_approval_kind: 'mcp_tool_call' } } }), null);
});

test('Harness refreshes its conversation list when an external project event changes Harness data', async (t) => {
  let conversationReads = 0;
  const { dom } = await mountHarness(t, (url) => {
    if (url.searchParams.get('action') === 'conversations') {
      conversationReads += 1;
      return Response.json({ conversations: [] });
    }
    if (url.searchParams.get('action') === 'models') return Response.json({ models: [] });
    return Response.json({ codex: { available: true, authenticated: false }, local: { configured: false } });
  });
  const initialReads = conversationReads;
  await act(async () => {
    dom.window.dispatchEvent(new dom.window.CustomEvent('alpha-workspace:project-changed', {
      detail: { project: 'test-project', paths: ['.Alpha_Workspace/harness/conversations/new.json'] },
    }));
    await new Promise(resolve => setTimeout(resolve, 0));
  });
  assert.equal(conversationReads, initialReads + 1);
});

test('Harness displays the available provider model options', async (t) => {
  const { dom } = await mountHarness(t, (url) => {
    if (url.searchParams.get('action') === 'models') return Response.json({ models: [{ model: 'codex-model', displayName: 'Codex 测试模型', defaultReasoningEffort: 'medium', supportedReasoningEfforts: [{ effort: 'low', description: '快速响应' }, { effort: 'medium', description: '平衡' }] }] });
    if (url.searchParams.get('action') === 'conversations') return Response.json({ conversations: [] });
    return Response.json({ codex: { available: true, authenticated: true }, local: { configured: false } });
  });
  await act(async () => { dom.window.document.querySelector('[aria-label="设置"]').click(); await new Promise((resolve) => setTimeout(resolve, 0)); });
  const modelSelect = dom.window.document.querySelectorAll('.harness-window__role-form select')[1];
  assert.ok([...modelSelect.options].some((option) => option.value === 'codex-model' && option.textContent === 'Codex 测试模型'));
  const reasoningSelect = dom.window.document.querySelectorAll('.harness-window__role-form select')[2];
  assert.deepEqual([...reasoningSelect.options].map((option) => option.value), ['', 'low', 'medium']);
});

test('OpenAI compatible settings ask for a Base URL and API key without a default model', async (t) => {
  const { dom } = await mountHarness(t, (url) => {
    if (url.searchParams.get('action') === 'models') return Response.json({ models: [] });
    if (url.searchParams.get('action') === 'conversations') return Response.json({ conversations: [] });
    return Response.json({ codex: { available: true, authenticated: true }, local: { configured: false } });
  });
  await act(async () => { dom.window.document.querySelector('[aria-label="设置"]').click(); await new Promise((resolve) => setTimeout(resolve, 0)); });
  await selectSettingsPage(dom, '本地 API');
  assert.ok(dom.window.document.querySelector('input[type="url"]'));
  assert.ok(dom.window.document.querySelector('input[type="password"]'));
  assert.ok([...dom.window.document.querySelectorAll('button')].some((button) => button.textContent.includes('保存并读取模型列表')));
  assert.equal([...dom.window.document.querySelectorAll('label')].some((label) => /默认模型/.test(label.textContent || '')), false);
});

test('Harness renders live-shaped reasoning options without React missing-key warnings', async (t) => {
  const { dom, errors } = await mountHarness(t, (url) => {
    if (url.searchParams.get('action') === 'models') return Response.json({ models: [{ model: 'gpt-6.1-sol', displayName: 'GPT-6.1-Sol', defaultReasoningEffort: 'medium', supportedReasoningEfforts: [{ effort: 'low', description: 'Fast responses' }, { effort: 'medium', description: 'Balanced' }] }] });
    if (url.searchParams.get('action') === 'conversations') return Response.json({ conversations: [] });
    return Response.json({ codex: { available: true, authenticated: true }, local: { configured: false } });
  });
  await act(async () => { dom.window.document.querySelector('[aria-label="设置"]').click(); await new Promise((resolve) => setTimeout(resolve, 0)); });
  const reasoningSelect = dom.window.document.querySelectorAll('.harness-window__role-form select')[2];
  assert.deepEqual([...reasoningSelect.options].map((option) => option.value), ['', 'low', 'medium']);
  assert.equal(errors.some((message) => message.includes('Each child in a list should have a unique "key" prop')), false, errors.join('\n'));
});

test('Harness nests each turn activity process inside its assistant message card', async (t) => {
  let conversationId = '';
  let currentTurnId = '';
  let recordedActivities = [];
  const { dom } = await mountHarness(t, (url, init) => {
    if (init?.method === 'POST') {
      const request = JSON.parse(init.body);
      conversationId = request.conversationId;
      currentTurnId = request.turnId;
      const turnId = currentTurnId;
      const packets = [
        { type: 'progress', label: 'Codex 正在整理推理摘要' },
        { type: 'activity', activity: { id: 'start', turnId, createdAt: '2026-10-27T00:00:00.000Z', kind: 'status', event: 'turn/started', details: { method: 'turn/started' } } },
        { type: 'activity', activity: { id: 'turn-start', turnId, createdAt: '2026-10-27T00:00:00.000Z', kind: 'turn', event: '本轮开始', details: { startedAt: '2026-10-27T00:00:00.000Z', provider: 'codex', model: 'gpt-6.1-sol' } } },
        { type: 'activity', activity: { id: 'summary-1', turnId, createdAt: '2026-10-27T00:00:01.000Z', kind: 'reasoning-summary', event: 'Codex 推理摘要', text: '先比较', details: { itemId: 'reasoning-1', summaryIndex: 0 } } },
        { type: 'activity', activity: { id: 'summary-2', turnId, createdAt: '2026-10-27T00:00:01.100Z', kind: 'reasoning-summary', event: 'Codex 推理摘要', text: '两个选项。', details: { itemId: 'reasoning-1', summaryIndex: 0 } } },
        { type: 'activity', activity: { id: 'summary-final', turnId, createdAt: '2026-10-27T00:00:01.200Z', kind: 'reasoning-summary', event: 'Codex 推理摘要', details: { itemId: 'reasoning-1', summary: ['先比较两个选项。'] } } },
        { type: 'activity', activity: { id: 'command', turnId, createdAt: '2026-10-27T00:00:02.000Z', kind: 'tool', event: 'CLI 命令', details: { itemId: 'item-1', command: 'pwd', output: '/workspace' } } },
        { type: 'delta', text: '建议采用方案 A。' },
        { type: 'activity', activity: { id: 'complete', turnId, createdAt: '2026-10-27T00:00:03.000Z', kind: 'status', event: 'turn/completed', details: { method: 'turn/completed' } } },
        { type: 'activity', activity: { id: 'turn-complete', turnId, createdAt: '2026-10-27T00:00:03.000Z', kind: 'turn', event: '本轮完成', details: { startedAt: '2026-10-27T00:00:00.000Z', completedAt: '2026-10-27T00:00:03.000Z', durationMs: 3000, usage: { inputTokens: 11, outputTokens: 7, totalTokens: 18 } } } },
        { type: 'done' },
      ];
      recordedActivities = packets.filter((packet) => packet.type === 'activity').map((packet) => packet.activity);
      const body = packets.map((packet) => `data: ${JSON.stringify(packet)}\n\n`).join('');
      return new Response(body, { headers: { 'content-type': 'text/event-stream' } });
    }
    if (url.searchParams.get('action') === 'models') return Response.json({ models: [{ model: 'gpt-6.1-sol', displayName: 'GPT-6.1-Sol' }] });
    if (url.searchParams.get('action') === 'conversations') return Response.json({ conversations: [] });
    if (url.searchParams.get('action') === 'conversation') return Response.json({
      conversation: { id: conversationId, title: '比较选项', provider: 'codex', model: 'gpt-6.1-sol', roleId: '12345678-1234-4234-8234-123456789abc' },
      messages: [{ role: 'user', content: '比较选项', turnId: currentTurnId }, { role: 'assistant', content: '建议采用方案 A。', turnId: currentTurnId }],
      activity: recordedActivities,
    });
    return Response.json({ codex: { available: true, authenticated: true }, local: { configured: false } });
  });
  const textarea = dom.window.document.querySelector('textarea[aria-label="聊天消息"]');
  const propsKey = Object.keys(textarea).find((key) => key.startsWith('__reactProps$'));
  await act(() => textarea[propsKey].onChange({ target: { value: '比较选项' } }));
  assert.equal(dom.window.document.querySelector('.harness-window__composer button').disabled, false);
  const form = textarea.closest('form');
  await act(async () => {
    form.dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
  assert.match(dom.window.document.body.textContent, /先比较两个选项。/);
  assert.equal((dom.window.document.body.textContent.match(/先比较两个选项。/g) || []).length, 1);
  assert.match(dom.window.document.body.textContent, /建议采用方案 A。/);
  assert.match(dom.window.document.body.textContent, /用时/);
  assert.doesNotMatch(dom.window.document.body.textContent, /执行记录|流事件/);
  const process = dom.window.document.querySelector('.harness-window__turn-process');
  assert.ok(process);
  const assistantCard = process.closest('.harness-window__message--assistant');
  assert.ok(assistantCard);
  assert.equal(assistantCard.open, false, 'message cards start collapsed');
  assert.equal(dom.window.document.querySelector('.harness-window__message--user').open, false, 'user cards also start collapsed');
  assert.match(dom.window.document.body.textContent, /Token 18（输入 11 · 输出 7）/);
  assert.match(dom.window.document.body.textContent, /完成于/);
  assert.equal(process.parentElement, assistantCard.querySelector('.harness-window__message-content'));
  assert.match(assistantCard.textContent, /建议采用方案 A。/);
  assert.equal(process.open, false);
  await act(() => { assistantCard.open = true; assistantCard.dispatchEvent(new dom.window.Event('toggle')); });
  await act(() => { process.open = true; process.dispatchEvent(new dom.window.Event('toggle')); });
  const command = [...process.querySelectorAll('.harness-window__turn-step > summary')].find((summary) => summary.textContent.includes('CLI 命令'));
  assert.ok(command);
  assert.equal(command.parentElement.open, false);
  await act(() => { command.parentElement.open = true; command.parentElement.dispatchEvent(new dom.window.Event('toggle')); });
  assert.match(process.textContent, /\/workspace/);
  assert.match(process.textContent, /先比较两个选项。/);
});

test('Harness lets users switch to a saved chat and start a separate blank conversation', async (t) => {
  const savedConversation = { id: '11111111-1111-4111-8111-111111111111', title: '保存的对话', provider: 'codex', model: 'codex-model', createdAt: '2026-10-27T00:00:00.000Z', updatedAt: '2026-10-27T00:00:00.000Z' };
  const { dom } = await mountHarness(t, (url) => {
    if (url.searchParams.get('action') === 'models') return Response.json({ models: [] });
    if (url.searchParams.get('action') === 'conversations') return Response.json({ conversations: [savedConversation] });
    if (url.searchParams.get('action') === 'conversation') return Response.json({ conversation: savedConversation, messages: [{ role: 'user', content: '历史消息内容', turnId: 'saved-turn' }, { role: 'assistant', content: '完成。', turnId: 'saved-turn' }], activity: [{ id: 'event-1', turnId: 'saved-turn', createdAt: '2026-10-27T00:00:00.000Z', kind: 'tool', event: 'CLI 命令', details: { itemId: 'saved-command', command: 'pwd', output: '/workspace' } }] });
    return Response.json({ codex: { available: true, authenticated: false }, local: { configured: false } });
  });
  const savedButton = [...dom.window.document.querySelectorAll('.harness-window__conversations button')].find((button) => button.textContent.includes('保存的对话'));
  await act(async () => { savedButton.click(); await new Promise((resolve) => setTimeout(resolve, 0)); });
  assert.match(dom.window.document.body.textContent, /历史消息内容/);
  const process = dom.window.document.querySelector('.harness-window__turn-process');
  assert.ok(process);
  assert.equal(process.parentElement, process.closest('.harness-window__message--assistant')?.querySelector('.harness-window__message-content'));
  assert.equal(process.open, false);
  assert.equal(process.closest('.harness-window__message--assistant').open, false);
  assert.doesNotMatch(dom.window.document.body.textContent, /执行记录|流事件/);
  await act(() => { process.open = true; process.dispatchEvent(new dom.window.Event('toggle')); });
  const command = process.querySelector('.harness-window__turn-step > summary');
  assert.match(command.textContent, /CLI 命令/);
  await act(() => { command.parentElement.open = true; command.parentElement.dispatchEvent(new dom.window.Event('toggle')); });
  assert.match(process.textContent, /\/workspace/);
  const newButton = [...dom.window.document.querySelectorAll('button')].find((button) => button.textContent.includes('新对话'));
  await act(() => newButton.click());
  assert.match(dom.window.document.body.textContent, /开始一段新对话/);
  assert.doesNotMatch(dom.window.document.body.textContent, /历史消息内容/);
});

test('Harness exposes a local health endpoint and a non-modal chat window', async (t) => {
  const health = await handleRequest('GET', new URL('http://127.0.0.1:9965/api/health'), '');
  assert.deepEqual(await health.json(), { ready: true });
  const { dom } = await mountHarness(t, (url) => {
    if (url.searchParams.get('action') === 'models') return Response.json({ models: [] });
    if (url.searchParams.get('action') === 'conversations') return Response.json({ conversations: [] });
    return Response.json({ codex: { available: true, authenticated: false }, local: { configured: false } });
  });
  const dialog = dom.window.document.querySelector('[role="dialog"][aria-label="Harness 聊天"]');
  assert.equal(dialog?.getAttribute('aria-modal'), 'false');
});
