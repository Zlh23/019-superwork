import assert from 'node:assert/strict';
import test from 'node:test';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { HarnessAspectReviewPanel } from '../../../src/Layout/components/HarnessAspectReviewPanel.tsx';

test('Aspect 审查面板创建专用角色、支持全选并展示逐项报告进度', async t => {
  const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost/' });
  const saved = { window: globalThis.window, document: globalThis.document, fetch: globalThis.fetch, act: globalThis.IS_REACT_ACT_ENVIRONMENT };
  Object.assign(globalThis, { window: dom.window, document: dom.window.document, IS_REACT_ACT_ENVIRONMENT: true });
  const calls = [];
  const roles = [{ id: 'source-role', name: '本地模型', provider: 'local', model: 'local-test' }];
  let report = null;
  globalThis.fetch = async (input, init) => {
    const url = new URL(String(input), 'http://localhost/');
    const body = init?.body ? JSON.parse(init.body) : {};
    calls.push({ action: body.action || url.searchParams.get('action'), body });
    if (init?.method === 'POST' && body.action === 'aspect-review-role-create') {
      const role = { id: 'review-role', name: 'Aspect 审查员', provider: 'local', model: 'local-test' };
      roles.push(role);
      return Response.json({ role }, { status: 201 });
    }
    if (init?.method === 'POST' && body.action === 'aspect-review-start') {
      report = { id: 'review-1', title: 'Aspect 审查 · 测试', status: 'running', currentIndex: 1, items: [
        { aspectPath: 'UI ENV.Layout.Workbench', status: 'completed', conversationId: 'conversation-1', result: '发现一项可改进点。' },
        { aspectPath: 'Harness ENV.Runtime.Chat', status: 'running', conversationId: 'conversation-2' },
      ] };
      return Response.json({ report }, { status: 202 });
    }
    if (url.searchParams.get('action') === 'aspect-review-catalog') return Response.json({ reviewerRoleName: 'Aspect 审查员', roles, aspects: [
      { path: 'UI ENV.Layout.Workbench', environment: 'UI ENV', domain: 'Layout', aspect: 'Workbench', featureCount: 4 },
      { path: 'Harness ENV.Runtime.Chat', environment: 'Harness ENV', domain: 'Runtime', aspect: 'Chat', featureCount: 3 },
    ] });
    if (url.searchParams.get('action') === 'aspect-reviews') return Response.json({ reports: report ? [report] : [] });
    if (url.searchParams.get('action') === 'aspect-review') return Response.json({ report });
    throw new Error(`Unexpected request: ${init?.method || 'GET'} ${url}`);
  };
  const root = createRoot(dom.window.document.getElementById('root'));
  t.after(async () => {
    await act(() => root.unmount());
    dom.window.close();
    Object.assign(globalThis, { window: saved.window, document: saved.document, fetch: saved.fetch, IS_REACT_ACT_ENVIRONMENT: saved.act });
  });
  await act(async () => { root.render(React.createElement(HarnessAspectReviewPanel)); await new Promise(resolve => setTimeout(resolve, 0)); });
  assert.ok(dom.window.document.querySelector('.harness-aspect-review__role-setup'));
  await act(async () => { [...dom.window.document.querySelectorAll('button')].find(button => button.textContent === '创建 Aspect 审查员').click(); await new Promise(resolve => setTimeout(resolve, 0)); });
  assert.equal(dom.window.document.querySelector('.harness-aspect-review__role strong')?.textContent, 'Aspect 审查员');
  const checks = [...dom.window.document.querySelectorAll('.harness-aspect-review__aspect-list input')];
  await act(async () => { dom.window.document.querySelector('.harness-aspect-review__aspect-head button').click(); await new Promise(resolve => setTimeout(resolve, 0)); });
  assert.ok(checks.every(input => input.checked));
  const start = [...dom.window.document.querySelectorAll('button')].find(button => button.textContent.includes('开始审查'));
  await act(async () => { start.click(); await new Promise(resolve => setTimeout(resolve, 0)); });
  assert.deepEqual(calls.find(call => call.action === 'aspect-review-start').body.aspectPaths, ['UI ENV.Layout.Workbench', 'Harness ENV.Runtime.Chat']);
  assert.match(dom.window.document.querySelector('.harness-aspect-review__report').textContent, /1\/2 个 Aspect/);
  assert.match(dom.window.document.querySelector('.harness-aspect-review__report').textContent, /发现一项可改进点/);
  assert.match(dom.window.document.querySelector('.harness-aspect-review__report').textContent, /审查中/);
});
