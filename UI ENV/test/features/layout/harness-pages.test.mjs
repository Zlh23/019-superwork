import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { HarnessWorkspace } from '../../../src/Layout/components/HarnessWorkspace.tsx';

async function renderHarnessPage(page, t) {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'http://localhost/' });
  const saved = {
    window: globalThis.window, document: globalThis.document, HTMLElement: globalThis.HTMLElement,
    fetch: globalThis.fetch, act: globalThis.IS_REACT_ACT_ENVIRONMENT,
  };
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  globalThis.HTMLElement = dom.window.HTMLElement;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  globalThis.fetch = async url => {
    const action = new URL(url, 'http://localhost').searchParams.get('action');
    if (action === 'status') return Response.json({ status: {
      project: '010-my-alpha-workspace', environment: '/project/Codex Harness Runtime',
      repositoryConfigured: true, managedWorktreeConfigured: true,
      dataDirectoryConfigured: true, userApiBuilt: true, ready: true,
    } });
    if (action === 'list') return Response.json({ tickets: [] });
    if (action === 'assistant') return Response.json({ assistant: {
      codex: { available: true, authenticated: false, accountLabel: null, error: null },
      local: { configured: false, baseUrl: null, model: null, apiKeyConfigured: false },
    } });
    return Response.json({ ticket: null });
  };
  const root = createRoot(dom.window.document.getElementById('root'));
  t.after(async () => {
    await act(() => root.unmount());
    dom.window.close();
    Object.assign(globalThis, {
      window: saved.window, document: saved.document, HTMLElement: saved.HTMLElement,
      fetch: saved.fetch, IS_REACT_ACT_ENVIRONMENT: saved.act,
    });
  });
  await act(async () => root.render(React.createElement(HarnessWorkspace, { project: '010-my-alpha-workspace', onClose: () => {} })));
  const tab = [...dom.window.document.querySelectorAll('.harness-primary-nav button')].find(button => button.textContent === page);
  assert.ok(tab, `应存在“${page}”页面入口`);
  await act(async () => tab.click());
  return dom.window.document;
}

test('Harness 聊天页面只显示对话，并在未连接模型时禁用发送', async t => {
  const document = await renderHarnessPage('聊天', t);
  assert.ok(document.querySelector('.harness-chat-page'));
  assert.ok(document.body.textContent.includes('开始一段纯聊天'));
  assert.ok(document.body.textContent.includes('不显示工单详情和工具审计'));
  assert.ok(document.body.textContent.includes('Codex 尚未登录'));
  assert.equal(document.querySelector('.harness-chat-composer textarea')?.disabled, true);
  assert.equal([...document.querySelectorAll('button')].find(button => button.textContent === '发送')?.disabled, true);
});

test('Harness 设置页可发起 Codex 登录并配置本机模型连接', async t => {
  const document = await renderHarnessPage('设置', t);
  assert.ok(document.querySelector('.harness-settings-page'));
  assert.ok(document.body.textContent.includes('Codex / ChatGPT 登录'));
  assert.ok(document.body.textContent.includes('本地模型连接'));
  assert.ok(document.body.textContent.includes('使用 Codex 登录'));
  assert.ok(document.body.textContent.includes('HARNESS_MCP_DATA_DIR'));
  assert.ok(document.body.textContent.includes('已连接'));
  assert.ok(document.querySelector('input[aria-label="本机 API 地址"]'));
  assert.ok(document.querySelector('input[aria-label="模型名称"]'));
  assert.ok(document.querySelector('input[aria-label="本地模型 API Key"]'));
});
