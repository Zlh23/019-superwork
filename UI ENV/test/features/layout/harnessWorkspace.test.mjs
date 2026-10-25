import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { HarnessWorkspace } from '../../../src/Layout/components/HarnessWorkspace.tsx';

test('Harness 工作台展示连接状态、真实工单详情和 Rust 时间戳', async t => {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'http://localhost/' });
  const saved = {
    window: globalThis.window, document: globalThis.document, HTMLElement: globalThis.HTMLElement,
    fetch: globalThis.fetch, act: globalThis.IS_REACT_ACT_ENVIRONMENT,
  };
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  globalThis.HTMLElement = dom.window.HTMLElement;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const root = createRoot(dom.window.document.getElementById('root'));
  const calls = [];
  let closed = false;
  const ticketId = 'ticket_fixture_1';
  const timestamp = [2026, 298, 3, 47, 46, 823802058, 0, 0, 0];
  globalThis.fetch = async input => {
    const url = new URL(String(input), 'http://localhost');
    calls.push(url.searchParams.get('action'));
    if (url.searchParams.get('action') === 'status') return Response.json({ status: {
      project: '010-my-alpha-workspace', environment: '/project/Codex Harness Runtime',
      repositoryConfigured: true, managedWorktreeConfigured: true,
      dataDirectoryConfigured: true, userApiBuilt: true, ready: true,
    } });
    if (url.searchParams.get('action') === 'list') return Response.json({ tickets: [{
      ticket_id: ticketId, title: '隔离工单', status: 'blocked', review_gate: 'open',
    }] });
    if (url.searchParams.get('action') === 'get') return Response.json({ ticket: {
      ticket_id: ticketId, title: '隔离工单', status: 'blocked', blocked_reason: 'human_review',
      review_epoch: 1, review_gate: 'open', created_at: timestamp,
      problem_revisions: [{ revision: 1, review_epoch: 1, created_at: timestamp, text: '验证用户端详情读取', author: '测试' }],
      location_revisions: [{ revision: 1, review_epoch: 1, created_at: timestamp, refined_description: '工作台显示工单详情' }],
      criteria_revisions: [{ revision: 1, review_epoch: 1, created_at: timestamp, criteria: [{ index: 1, text: '正确显示本地时间' }] }],
      plan_revisions: [{ revision: 1, review_epoch: 1, created_at: timestamp, steps: [{ id: 'P1', title: '检查时间转换' }] }],
      stage_progress: [], progress_notes: [], acceptance_records: [], questions: [], tool_audits: [],
    } });
    throw new Error(`Unexpected Harness request: ${url}`);
  };
  t.after(async () => {
    await act(() => root.unmount());
    dom.window.close();
    Object.assign(globalThis, {
      window: saved.window, document: saved.document, HTMLElement: saved.HTMLElement,
      fetch: saved.fetch, IS_REACT_ACT_ENVIRONMENT: saved.act,
    });
  });

  await act(async () => {
    root.render(React.createElement(HarnessWorkspace, { project: '010-my-alpha-workspace', onClose: () => { closed = true; } }));
  });
  await act(async () => {
    for (let attempt = 0; attempt < 30 && !dom.window.document.querySelector('.harness-ticket-row'); attempt += 1) {
      await new Promise(resolve => setTimeout(resolve, 10));
    }
  });
  const ticketRow = dom.window.document.querySelector('.harness-ticket-row');
  assert.ok(ticketRow, '工单列表应显示首个工单');
  assert.equal(dom.window.document.querySelector('.harness-workspace-overlay')?.contains(dom.window.document.querySelector('[role="dialog"][aria-label="Harness 工作台"]')), true);
  await act(async () => {
    ticketRow.click();
    for (let attempt = 0; attempt < 20 && !calls.includes('get'); attempt += 1) {
      await new Promise(resolve => setTimeout(resolve, 10));
    }
  });

  assert.ok(dom.window.document.body.textContent.includes('已连接'));
  assert.ok(dom.window.document.body.textContent.includes('隔离工单'));
  assert.ok(dom.window.document.body.textContent.includes('2026/10/25'), `${dom.window.document.body.textContent} :: ${calls.join(',')}`);
  assert.equal(dom.window.document.body.textContent.includes('298'), false);
  assert.ok(calls.includes('status') && calls.includes('list') && calls.includes('get'));

  const runtimeTab = [...dom.window.document.querySelectorAll('button')].find(button => button.textContent === '运行状态');
  assert.ok(runtimeTab);
  await act(async () => runtimeTab.click());
  assert.ok(dom.window.document.body.textContent.includes('运行状态'));
  assert.ok(dom.window.document.body.textContent.includes('HARNESS_MCP_DATA_DIR'));
  await act(async () => dom.window.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
  assert.equal(closed, true, 'Esc 应关闭 Harness 浮窗');
});
