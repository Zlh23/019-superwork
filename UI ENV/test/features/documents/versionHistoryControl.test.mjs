import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { VersionHistoryControl } from '../../../src/Documents/components/VersionHistoryControl.tsx';

const history = {
  agentRules: ['旧版本接口需按历史 JSON 解读。'],
  entries: [{
    version: 'Alpha 1.8', tag: 'alpha-1.8.000', title: '测试归属',
    changes: ['Feature 可关联测试用例。'], agentGuidance: ['补齐已有 Feature 的测试映射。'],
  }],
};

test('VersionHistoryControl opens project history in a modal and closes on request', async t => {
  const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost/' });
  const saved = { window: globalThis.window, document: globalThis.document, HTMLElement: globalThis.HTMLElement, act: globalThis.IS_REACT_ACT_ENVIRONMENT };
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  globalThis.HTMLElement = dom.window.HTMLElement;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const root = createRoot(dom.window.document.getElementById('root'));
  t.after(async () => {
    await act(() => root.unmount());
    dom.window.close();
    Object.assign(globalThis, saved);
  });

  await act(() => root.render(React.createElement(VersionHistoryControl, { history, projectName: '010-my-alpha-workspace' })));
  const open = dom.window.document.querySelector('.workbench-version-history-button');
  assert.ok(open);
  await act(() => open.click());
  const dialog = dom.window.document.querySelector('[role="dialog"]');
  assert.ok(dialog);
  assert.ok(dialog.textContent.includes('010-my-alpha-workspace'));
  assert.ok(dialog.textContent.includes('alpha-1.8.000'));
  assert.ok(dialog.textContent.includes('Feature 可关联测试用例。'));

  await act(() => dom.window.document.querySelector('[aria-label="关闭版本历史"]').click());
  assert.equal(dom.window.document.querySelector('[role="dialog"]'), null);
});

test('VersionHistoryControl hides its trigger when there are no history entries', async t => {
  const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost/' });
  const saved = { window: globalThis.window, document: globalThis.document, act: globalThis.IS_REACT_ACT_ENVIRONMENT };
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const root = createRoot(dom.window.document.getElementById('root'));
  t.after(async () => {
    await act(() => root.unmount());
    dom.window.close();
    Object.assign(globalThis, saved);
  });
  await act(() => root.render(React.createElement(VersionHistoryControl, { history: { agentRules: [], entries: [] }, projectName: 'empty' })));
  assert.equal(dom.window.document.querySelector('.workbench-version-history-button'), null);
});
