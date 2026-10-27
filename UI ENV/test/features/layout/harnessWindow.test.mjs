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
import { buildCodexContext, codexThreadStartParams, handleRequest, harnessProjectDataRoot, migrateConversationFiles, parseOpenAIModels, runLocalModelTurn, validateProviderConfig, validateRoleDraft } from '../../../../Harness ENV/src/Runtime/service.ts';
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

async function mountHarness(t, respond) {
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
    root.render(React.createElement(HarnessWindow, { projectName: 'test-project', onClose() {} }));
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
