import assert from 'node:assert/strict';
import test from 'node:test';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { formatTurnDuration, formatUsageWindow, HarnessWindow, modelSelectOptions } from '../../../src/Layout/components/HarnessWindow.tsx';
import { activityFromPacket, buildCodexContext, buildCursorPrompt, buildHarnessUsage, codexThreadStartParams, cursorActivityFromPacket, cursorChatArgs, cursorCliFailure, cursorCommandCandidates, handleRequest, harnessProjectDataRoot, migrateConversationFiles, normalizeCursorModelId, parseCodexUsage, parseCursorModels, parseOpenAIModels, sanitizeUsageWindow, serializeActivityWrites, validateProviderConfig } from '../../../../Harness ENV/src/Runtime/service.ts';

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

test('OpenAI compatible model responses become selectable and deduplicate model IDs', () => {
  assert.deepEqual(parseOpenAIModels({ data: [{ id: 'gpt-a' }, { id: 'gpt-a' }], models: [{ name: 'local-b' }] }), [
    { model: 'gpt-a', displayName: 'gpt-a' },
    { model: 'local-b', displayName: 'local-b' },
  ]);
  assert.deepEqual(parseOpenAIModels({ data: [] }), []);
});

test('Codex threads use the workspace and inherit CLI tool permissions without Harness overrides', () => {
  const params = codexThreadStartParams('codex-model', 'high');
  assert.equal(params.cwd, process.env.ALPHA_WORKSPACE_ROOT || new URL('../../../../', import.meta.url).pathname.replace(/\/$/, ''));
  assert.equal(params.ephemeral, true);
  assert.equal(params.sandbox, undefined);
  assert.equal(params.approvalPolicy, undefined);
  assert.equal(params.baseInstructions, undefined);
  assert.equal(params.config.mcp_servers, undefined);
  assert.equal(params.config.features, undefined);
  assert.equal(params.config.model_reasoning_effort, 'high');
});

test('saved Codex context replays visible conversation only and omits activity and reasoning summaries', () => {
  const context = buildCodexContext([{ role: 'user', content: '改一下按钮' }, { role: 'assistant', content: '我会先检查实现。' }], '继续完成');
  assert.match(context, /User:\n改一下按钮/);
  assert.match(context, /Assistant:\n我会先检查实现。/);
  assert.match(context, /User:\n继续完成/);
  assert.doesNotMatch(context, /推理摘要|CLI 命令|MCP/);
});

test('Codex activity stores visible reasoning summaries but filters hidden reasoning content', () => {
  const summary = activityFromPacket({ method: 'item/reasoning/summaryTextDelta', _rawByteLength: 90, params: { delta: '先检查输入。', itemId: 'reasoning-1', summaryIndex: 0 } });
  assert.equal(summary?.kind, 'reasoning-summary');
  assert.equal(summary?.text, '先检查输入。');
  assert.deepEqual(summary?.details, { itemId: 'reasoning-1', summaryIndex: 0 });
  assert.ok(summary?.utf8Hex);
  assert.equal(activityFromPacket({ method: 'item/reasoning/textDelta', params: { delta: 'private hidden reasoning' } }), null);
  const item = activityFromPacket({ method: 'item/completed', params: { item: { id: 'reasoning-1', type: 'reasoning', summary: ['检查边界。'], content: ['private hidden reasoning'] } } });
  assert.equal(item?.details?.itemId, 'reasoning-1');
  assert.deepEqual(item?.details?.summary, ['检查边界。']);
  assert.doesNotMatch(JSON.stringify(item), /private hidden reasoning|content/);
});

test('Codex activity writes are serialized in notification order', async () => {
  const order = [];
  const write = serializeActivityWrites(async (value) => {
    if (value === 'first') await new Promise((resolve) => setTimeout(resolve, 10));
    order.push(value);
  });
  await Promise.all([write('first'), write('second'), write('third')]);
  assert.deepEqual(order, ['first', 'second', 'third']);
});

test('Cursor CLI enables workspace trust and Agent actions while preserving MCP approvals', () => {
  const args = cursorChatArgs('cursor-model', 'cursor-session-1');
  assert.deepEqual(args.slice(0, 5), ['-p', '--trust', '--force', '--output-format', 'stream-json']);
  assert.ok(args.includes('--workspace'));
  assert.ok(args.includes('--model'));
  assert.ok(args.includes('--resume'));
  assert.equal(args.includes('--yolo'), false);
  assert.equal(args.includes('--approve-mcps'), false);
  const legacyModelArgs = cursorChatArgs('auto - Auto (default)');
  assert.deepEqual(legacyModelArgs.slice(-2), ['--model', 'auto']);
  assert.equal(normalizeCursorModelId('auto - Auto (default)'), 'auto');
  assert.deepEqual(cursorCommandCandidates().slice(0, 2), process.env.ALPHA_HARNESS_CURSOR_BIN ? [process.env.ALPHA_HARNESS_CURSOR_BIN] : ['agent', 'cursor-agent']);
});

test('Cursor CLI workspace trust failure returns a useful Harness error', () => {
  assert.match(cursorCliFailure('Workspace Trust Required', 1, null), /信任当前工作区/);
  assert.equal(cursorCliFailure('command failed', 1, null), 'command failed');
});

test('Cursor CLI model list and tool events are parsed while hidden thinking is excluded', () => {
  assert.deepEqual(parseCursorModels('\u001b[32mAvailable models\u001b[0m\n• auto\n  claude-sonnet-5\nclaude-opus-4-8'), [
    { model: 'auto', displayName: 'auto' },
    { model: 'claude-sonnet-5', displayName: 'claude-sonnet-5' },
    { model: 'claude-opus-4-8', displayName: 'claude-opus-4-8' },
  ]);
  const tool = cursorActivityFromPacket({ type: 'tool_call', subtype: 'completed', call_id: 'call-1', tool_call: { readToolCall: { args: { path: 'src/app.ts' }, result: { success: { content: 'code' } } } } });
  assert.equal(tool?.kind, 'tool');
  assert.match(tool?.event || '', /readToolCall/);
  assert.equal(tool?.details?.callId, 'call-1');
  assert.equal(cursorActivityFromPacket({ type: 'thinking', text: 'hidden thoughts' }), null);
});

test('Cursor CLI parses model IDs separately from labels and ignores its usage tip', () => {
  assert.deepEqual(parseCursorModels('Available models\n\nauto - Auto (default)\ngpt-5.3-codex-low - Codex 5.3 Low\nTip: use --model <id> to switch.'), [
    { model: 'auto', displayName: 'Auto (default)' },
    { model: 'gpt-5.3-codex-low', displayName: 'Codex 5.3 Low' },
  ]);
});

test('switching to Cursor CLI carries only visible messages from the previous provider', () => {
  const prompt = buildCursorPrompt([{ role: 'user', content: '先分析' }, { role: 'assistant', content: '方案 A。' }], '继续');
  assert.match(prompt, /User:\n先分析/);
  assert.match(prompt, /Assistant:\n方案 A。/);
  assert.match(prompt, /User:\n继续/);
  assert.doesNotMatch(prompt, /推理摘要|CLI 命令|MCP/);
  assert.equal(buildCursorPrompt([], '新问题'), '新问题');
});

test('Harness formats provider-reported duration for Cursor CLI turns', () => {
  assert.equal(formatTurnDuration([{ id: 'cursor-result', createdAt: '2026-10-27T00:00:01.000Z', kind: 'status', event: 'Cursor CLI 已完成', details: { durationMs: 125000 } }]), '用时 2分 5秒');
});

async function mountHarness(t, respond) {
  const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost/' });
  const saved = { window: globalThis.window, document: globalThis.document, fetch: globalThis.fetch, act: globalThis.IS_REACT_ACT_ENVIRONMENT };
  const originalError = console.error;
  const errors = [];
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  globalThis.fetch = async (input, init) => respond(new URL(String(input), 'http://localhost/'), init);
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
    root.render(React.createElement(HarnessWindow, { onClose() {} }));
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  return { dom, errors };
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
  assert.match(dom.window.document.body.textContent, /请登录 Codex/);
  assert.equal(errors.some((message) => message.includes('Each child in a list should have a unique "key" prop')), false, errors.join('\n'));
});

test('Harness displays the available provider model options', async (t) => {
  const { dom } = await mountHarness(t, (url) => {
    if (url.searchParams.get('action') === 'models') return Response.json({ models: [{ model: 'codex-model', displayName: 'Codex 测试模型', defaultReasoningEffort: 'medium', supportedReasoningEfforts: [{ reasoningEffort: 'low', description: '快速响应' }, { reasoningEffort: 'medium', description: '平衡' }] }] });
    if (url.searchParams.get('action') === 'conversations') return Response.json({ conversations: [] });
    return Response.json({ codex: { available: true, authenticated: true }, local: { configured: false } });
  });
  const modelSelect = dom.window.document.querySelectorAll('.harness-window__model-row select')[1];
  assert.ok([...modelSelect.options].some((option) => option.value === 'codex-model' && option.textContent === 'Codex 测试模型'));
  const reasoningSelect = dom.window.document.querySelectorAll('.harness-window__model-row select')[2];
  assert.deepEqual([...reasoningSelect.options].map((option) => option.value), ['low', 'medium']);
  assert.equal([...reasoningSelect.options].every((option) => option.getAttribute('value')), true);
});

test('OpenAI compatible settings ask for a Base URL and API key without a default model', async (t) => {
  const { dom } = await mountHarness(t, (url) => {
    if (url.searchParams.get('action') === 'models') return Response.json({ models: [] });
    if (url.searchParams.get('action') === 'conversations') return Response.json({ conversations: [] });
    if (url.searchParams.get('action') === 'usage') return Response.json({ usage: buildHarnessUsage(parseCodexUsage(null, { authenticated: false })) });
    return Response.json({ codex: { available: true, authenticated: true }, local: { configured: false } });
  });
  await act(async () => { dom.window.document.querySelector('[aria-label="设置"]').click(); await new Promise((resolve) => setTimeout(resolve, 0)); });
  assert.ok(dom.window.document.querySelector('input[type="url"]'));
  assert.ok(dom.window.document.querySelector('input[type="password"]'));
  assert.ok([...dom.window.document.querySelectorAll('button')].some((button) => button.textContent.includes('保存并读取模型列表')));
  assert.equal([...dom.window.document.querySelectorAll('label')].some((label) => /默认模型/.test(label.textContent || '')), false);
});

test('Runtime sanitizes Codex rate-limit windows and omits sensitive account fields', () => {
  const parsed = parseCodexUsage({
    accountId: 'acct_secret',
    rateLimitUpsell: { offer: 'secret' },
    rateLimits: {
      primary: { usedPercent: 37.4, windowDurationMins: 300, resetsAt: 1_767_225_600 },
      secondary: { usedPercent: 12, windowDurationMins: 10080, resetsAt: 1_767_312_000 },
      credits: { balance: 99 },
      limitId: 'codex',
    },
  }, { available: true, authenticated: true });
  assert.equal(parsed.status, 'available');
  assert.deepEqual(parsed.primary, {
    usedPercent: 37.4,
    remainingPercent: 62.6,
    windowDurationMins: 300,
    resetsAt: new Date(1_767_225_600 * 1000).toISOString(),
  });
  assert.equal(parsed.secondary?.remainingPercent, 88);
  assert.doesNotMatch(JSON.stringify(parsed), /acct_secret|rateLimitUpsell|credits|limitId/);
  const unavailable = parseCodexUsage(null, { authenticated: false });
  assert.equal(unavailable.status, 'unavailable');
  assert.match(unavailable.reason || '', /未登录/);
  assert.equal(sanitizeUsageWindow(null), null);
  const harness = buildHarnessUsage(unavailable);
  assert.equal(harness.cursor.status, 'unavailable');
  assert.match(harness.cursor.reason, /Usage|Spending|暂不提供/);
  assert.match(formatUsageWindow(parsed.primary, '主窗口'), /已用 37%|剩余 63%|窗口 5 小时/);
  assert.match(formatUsageWindow(parsed.secondary, '次窗口'), /窗口 1 周/);
});

test('Runtime usage failures stay unavailable without breaking settings status shape', async () => {
  const failed = parseCodexUsage({ rateLimits: {} }, { available: true, authenticated: true });
  assert.equal(failed.status, 'unavailable');
  assert.match(failed.reason || '', /窗口为空|不可用/);
  const protocolMissing = parseCodexUsage(undefined, { available: true, authenticated: true });
  assert.equal(protocolMissing.status, 'unavailable');
  const offline = parseCodexUsage(null, { available: false });
  assert.equal(offline.status, 'unavailable');
  assert.match(offline.reason || '', /不可用/);
});

test('Harness settings show Codex usage cards and Cursor CLI no-quota note', async (t) => {
  let usageCalls = 0;
  const usagePayload = buildHarnessUsage(parseCodexUsage({
    rateLimits: {
      primary: { usedPercent: 20, windowDurationMins: 300, resetsAt: 1_767_225_600 },
      secondary: { usedPercent: 5, windowDurationMins: 10080, resetsAt: 1_767_312_000 },
    },
  }, { authenticated: true }));
  const { dom } = await mountHarness(t, (url) => {
    if (url.searchParams.get('action') === 'models') return Response.json({ models: [] });
    if (url.searchParams.get('action') === 'conversations') return Response.json({ conversations: [] });
    if (url.searchParams.get('action') === 'usage') {
      usageCalls += 1;
      return Response.json({ usage: usagePayload });
    }
    return Response.json({ codex: { available: true, authenticated: true }, cursor: { available: true, authenticated: true }, local: { configured: false } });
  });
  await act(async () => { dom.window.document.querySelector('[aria-label="设置"]').click(); await new Promise((resolve) => setTimeout(resolve, 0)); });
  assert.ok(usageCalls >= 1);
  assert.ok(dom.window.document.querySelector('.harness-window__settings-grid'));
  assert.match(dom.window.document.body.textContent, /连接状态/);
  assert.match(dom.window.document.body.textContent, /主窗口：已用 20%/);
  assert.match(dom.window.document.body.textContent, /次窗口：已用 5%/);
  assert.match(dom.window.document.body.textContent, /Cursor CLI 暂不提供可读取额度/);
  assert.match(dom.window.document.body.textContent, /Usage \/ Spending/);
  assert.ok([...dom.window.document.querySelectorAll('button')].some((button) => button.textContent.includes('刷新用量')));
  assert.ok([...dom.window.document.querySelectorAll('button')].some((button) => button.textContent.includes('刷新连接')));
  assert.ok([...dom.window.document.querySelectorAll('button')].some((button) => button.textContent.includes('保存并读取模型列表')));
  await act(async () => {
    [...dom.window.document.querySelectorAll('button')].find((button) => button.textContent.includes('刷新用量')).click();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  assert.ok(usageCalls >= 2);
  assert.match(dom.window.document.body.textContent, /最近刷新/);
});

test('Harness settings keep working when usage fetch fails', async (t) => {
  const { dom } = await mountHarness(t, (url) => {
    if (url.searchParams.get('action') === 'models') return Response.json({ models: [] });
    if (url.searchParams.get('action') === 'conversations') return Response.json({ conversations: [] });
    if (url.searchParams.get('action') === 'usage') return Response.json({ error: '用量服务暂不可用' }, { status: 503 });
    return Response.json({ codex: { available: true, authenticated: true }, cursor: { available: true, authenticated: false }, local: { configured: false } });
  });
  await act(async () => { dom.window.document.querySelector('[aria-label="设置"]').click(); await new Promise((resolve) => setTimeout(resolve, 0)); });
  assert.match(dom.window.document.body.textContent, /用量读取失败/);
  assert.match(dom.window.document.body.textContent, /连接状态/);
  assert.ok(dom.window.document.querySelector('input[type="url"]'));
  assert.ok([...dom.window.document.querySelectorAll('button')].some((button) => /登录 Codex|重新登录/.test(button.textContent || '')));
  assert.ok([...dom.window.document.querySelectorAll('button')].some((button) => button.textContent.includes('保存并读取模型列表')));
});

test('Harness exposes Cursor CLI as a provider and shows its available models', async (t) => {
  const { dom } = await mountHarness(t, (url) => {
    if (url.searchParams.get('action') === 'models' && url.searchParams.get('provider') === 'cursor') return Response.json({ models: [{ model: 'cursor-auto', displayName: 'Auto' }] });
    if (url.searchParams.get('action') === 'models') return Response.json({ models: [] });
    if (url.searchParams.get('action') === 'conversations') return Response.json({ conversations: [] });
    return Response.json({ codex: { available: true, authenticated: true }, cursor: { available: true, authenticated: true }, local: { configured: false } });
  });
  const selects = dom.window.document.querySelectorAll('.harness-window__model-row select');
  assert.ok([...selects[0].options].some((option) => option.value === 'cursor' && option.textContent === 'Cursor CLI'));
  const propsKey = Object.keys(selects[0]).find((key) => key.startsWith('__reactProps$'));
  await act(async () => {
    selects[0].value = 'cursor';
    selects[0][propsKey].onChange({ target: selects[0] });
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  const modelSelect = dom.window.document.querySelectorAll('.harness-window__model-row select')[1];
  assert.ok([...modelSelect.options].some((option) => option.value === 'cursor-auto' && option.textContent === 'Auto'));
});

test('Harness renders live-shaped reasoning options without React missing-key warnings', async (t) => {
  const { dom, errors } = await mountHarness(t, (url) => {
    if (url.searchParams.get('action') === 'models') return Response.json({ models: [{ model: 'gpt-6.1-sol', displayName: 'GPT-6.1-Sol', defaultReasoningEffort: 'medium', supportedReasoningEfforts: [{ reasoningEffort: 'low', description: 'Fast responses' }, { reasoningEffort: 'medium', description: 'Balanced' }] }] });
    if (url.searchParams.get('action') === 'conversations') return Response.json({ conversations: [] });
    return Response.json({ codex: { available: true, authenticated: true }, local: { configured: false } });
  });
  const reasoningSelect = dom.window.document.querySelectorAll('.harness-window__model-row select')[2];
  assert.deepEqual([...reasoningSelect.options].map((option) => option.value), ['low', 'medium']);
  assert.equal(errors.some((message) => message.includes('Each child in a list should have a unique "key" prop')), false, errors.join('\n'));
});

test('Harness tucks turn activity into a collapsed duration row with expandable action details', async (t) => {
  const { dom } = await mountHarness(t, (url, init) => {
    if (init?.method === 'POST') {
      const turnId = JSON.parse(init.body).turnId;
      const packets = [
        { type: 'progress', label: 'Codex 正在整理推理摘要' },
        { type: 'activity', activity: { id: 'start', turnId, createdAt: '2026-10-27T00:00:00.000Z', kind: 'status', event: 'turn/started', details: { method: 'turn/started' } } },
        { type: 'activity', activity: { id: 'summary-1', turnId, createdAt: '2026-10-27T00:00:01.000Z', kind: 'reasoning-summary', event: 'Codex 推理摘要', text: '先比较', details: { itemId: 'reasoning-1', summaryIndex: 0 } } },
        { type: 'activity', activity: { id: 'summary-2', turnId, createdAt: '2026-10-27T00:00:01.100Z', kind: 'reasoning-summary', event: 'Codex 推理摘要', text: '两个选项。', details: { itemId: 'reasoning-1', summaryIndex: 0 } } },
        { type: 'activity', activity: { id: 'summary-final', turnId, createdAt: '2026-10-27T00:00:01.200Z', kind: 'reasoning-summary', event: 'Codex 推理摘要', details: { itemId: 'reasoning-1', summary: ['先比较两个选项。'] } } },
        { type: 'activity', activity: { id: 'command', turnId, createdAt: '2026-10-27T00:00:02.000Z', kind: 'tool', event: 'CLI 命令', details: { itemId: 'item-1', command: 'pwd', output: '/workspace' } } },
        { type: 'delta', text: '建议采用方案 A。' },
        { type: 'activity', activity: { id: 'complete', turnId, createdAt: '2026-10-27T00:00:03.000Z', kind: 'status', event: 'turn/completed', details: { method: 'turn/completed' } } },
        { type: 'done' },
      ];
      const body = packets.map((packet) => `data: ${JSON.stringify(packet)}\n\n`).join('');
      return new Response(body, { headers: { 'content-type': 'text/event-stream' } });
    }
    if (url.searchParams.get('action') === 'models') return Response.json({ models: [{ model: 'gpt-6.1-sol', displayName: 'GPT-6.1-Sol' }] });
    if (url.searchParams.get('action') === 'conversations') return Response.json({ conversations: [] });
    return Response.json({ codex: { available: true, authenticated: true }, local: { configured: false } });
  });
  const textarea = dom.window.document.querySelector('textarea[aria-label="聊天消息"]');
  const propsKey = Object.keys(textarea).find((key) => key.startsWith('__reactProps$'));
  await act(() => textarea[propsKey].onChange({ target: { value: '比较选项' } }));
  assert.equal(dom.window.document.querySelector('.harness-window__composer button').disabled, false);
  const form = textarea.closest('form');
  await act(async () => {
    form.dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  assert.match(dom.window.document.body.textContent, /先比较两个选项。/);
  assert.equal((dom.window.document.body.textContent.match(/先比较两个选项。/g) || []).length, 1);
  assert.match(dom.window.document.body.textContent, /建议采用方案 A。/);
  assert.match(dom.window.document.body.textContent, /用时/);
  assert.doesNotMatch(dom.window.document.body.textContent, /执行记录|流事件/);
  const process = dom.window.document.querySelector('.harness-window__turn-process');
  assert.ok(process);
  assert.equal(process.open, false);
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
  assert.equal(process.open, false);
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
