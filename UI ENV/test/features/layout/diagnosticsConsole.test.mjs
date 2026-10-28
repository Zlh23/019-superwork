import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { DiagnosticsConsolePanel } from '../../../src/Layout/components/DiagnosticsConsolePanel.tsx';
import { requestWorkbenchConsole } from '../../../src/shared/environmentRuntime.ts';

test('Environment 开发脚本可执行且不依赖 Terminal 面板', async t => {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'http://localhost/' });
  const saved = {
    window: globalThis.window,
    document: globalThis.document,
    HTMLElement: globalThis.HTMLElement,
    CustomEvent: globalThis.CustomEvent,
    fetch: globalThis.fetch,
    act: globalThis.IS_REACT_ACT_ENVIRONMENT,
  };
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  globalThis.HTMLElement = dom.window.HTMLElement;
  globalThis.CustomEvent = dom.window.CustomEvent;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  dom.window.setInterval = () => 1;
  dom.window.clearInterval = () => {};
  const root = createRoot(dom.window.document.getElementById('root'));
  const requests = [];
  globalThis.fetch = async (input, init = {}) => {
    const method = init.method || 'GET';
    requests.push({ url: String(input), method, body: init.body });
    if (String(input).includes('/api/project?')) return Response.json({ errors: [], warnings: [] });
    if (method === 'POST') return Response.json({ job: {
      id: 'build-job-1', project: 'fixture-project', environment: 'Backend ENV',
      stage: 'build', status: 'running', output: 'build output', startedAt: new Date().toISOString(),
    } });
    return Response.json({ job: null });
  };
  t.after(async () => {
    await act(() => root.unmount());
    dom.window.close();
    Object.assign(globalThis, {
      window: saved.window,
      document: saved.document,
      HTMLElement: saved.HTMLElement,
      CustomEvent: saved.CustomEvent,
      fetch: saved.fetch,
      IS_REACT_ACT_ENVIRONMENT: saved.act,
    });
  });

  await act(async () => {
    root.render(React.createElement(DiagnosticsConsolePanel, {
      project: 'fixture-project', activeEnvironment: 'Backend ENV', errors: [], warnings: [],
    }));
    await new Promise(resolve => setTimeout(resolve, 0));
  });
  await act(async () => {
    requestWorkbenchConsole('Backend ENV', 'build', 'run', undefined, 'installed', 'a'.repeat(64));
    await new Promise(resolve => setTimeout(resolve, 0));
  });

  const summary = dom.window.document.querySelector('.workbench-problems-disclosure summary');
  assert.equal(summary.textContent, '警告0');
  assert.equal(summary.getAttribute('aria-label'), '查看警告与错误，共 0 条');
  assert.ok(requests.some(request => request.url.includes('view=diagnostics')), '挂载后应立即获取诊断，不等用户展开浮层');
  assert.equal(dom.window.document.querySelector('.workbench-terminal'), null);
  assert.equal(dom.window.document.body.textContent.includes('Terminal'), false);
  const post = requests.find(request => request.method === 'POST');
  assert.ok(post);
  assert.deepEqual(JSON.parse(post.body), { project: 'fixture-project', environment: 'Backend ENV', stage: 'build', mode: 'installed', scriptHash: 'a'.repeat(64) });
  assert.equal(Object.hasOwn(JSON.parse(post.body), 'script'), false);
});

test('警告数量在面板关闭时也会随项目变更事件实时更新', async t => {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'http://localhost/' });
  const saved = {
    window: globalThis.window, document: globalThis.document, HTMLElement: globalThis.HTMLElement,
    CustomEvent: globalThis.CustomEvent, fetch: globalThis.fetch, act: globalThis.IS_REACT_ACT_ENVIRONMENT,
  };
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  globalThis.HTMLElement = dom.window.HTMLElement;
  globalThis.CustomEvent = dom.window.CustomEvent;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  let diagnosticsWarnings = ['初始警告'];
  const requests = [];
  globalThis.fetch = async input => {
    requests.push(String(input));
    return Response.json({ errors: [], warnings: diagnosticsWarnings });
  };
  const root = createRoot(dom.window.document.getElementById('root'));
  const flush = () => new Promise(resolve => setTimeout(resolve, 0));
  t.after(async () => {
    await act(() => root.unmount());
    dom.window.close();
    Object.assign(globalThis, {
      window: saved.window, document: saved.document, HTMLElement: saved.HTMLElement,
      CustomEvent: saved.CustomEvent, fetch: saved.fetch, IS_REACT_ACT_ENVIRONMENT: saved.act,
    });
  });

  await act(async () => {
    root.render(React.createElement(DiagnosticsConsolePanel, { project: 'fixture-project', activeEnvironment: '', errors: [], warnings: [] }));
    await flush();
  });
  const summary = dom.window.document.querySelector('.workbench-problems-disclosure summary');
  assert.equal(summary.textContent, '警告1');
  diagnosticsWarnings = ['初始警告', '新增警告'];
  await act(async () => {
    dom.window.dispatchEvent(new dom.window.CustomEvent('alpha-workspace:project-changed', { detail: {
      project: 'fixture-project', type: 'project-changed', paths: ['UI ENV/src/changed.ts'],
    } }));
    await flush();
  });
  assert.equal(summary.getAttribute('aria-label'), '查看警告与错误，共 2 条');
  assert.ok(requests.length >= 2, '项目变更应触发新的诊断读取');
  await act(async () => { summary.click(); await flush(); });
  assert.ok(dom.window.document.querySelector('[aria-label="警告详情"]')?.textContent.includes('新增警告'));
});
