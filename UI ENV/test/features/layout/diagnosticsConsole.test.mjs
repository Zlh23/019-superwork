import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { DiagnosticsConsolePanel } from '../../../src/Layout/components/DiagnosticsConsolePanel.tsx';
import { requestWorkbenchConsole } from '../../../src/shared/environmentRuntime.ts';

test('Environment stage execution remains available without a Terminal panel', async t => {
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
    if (method === 'POST') return Response.json({ job: {
      id: 'build-job-1', project: 'fixture-project', target: 'main', environment: 'Backend ENV',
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
      project: 'fixture-project', target: 'main', activeEnvironment: 'Backend ENV', errors: [], warnings: [],
    }));
    await new Promise(resolve => setTimeout(resolve, 0));
  });
  await act(async () => {
    requestWorkbenchConsole('Backend ENV', 'build', 'run', undefined, 'installed', 'a'.repeat(64));
    await new Promise(resolve => setTimeout(resolve, 0));
  });

  assert.equal(dom.window.document.querySelector('.workbench-diagnostics-panel').getAttribute('aria-label'), '问题面板');
  assert.equal(dom.window.document.querySelector('.workbench-terminal'), null);
  assert.equal(dom.window.document.body.textContent.includes('Terminal'), false);
  const post = requests.find(request => request.method === 'POST');
  assert.ok(post);
  assert.deepEqual(JSON.parse(post.body), { project: 'fixture-project', target: 'main', environment: 'Backend ENV', stage: 'build', mode: 'installed', scriptHash: 'a'.repeat(64) });
  assert.equal(Object.hasOwn(JSON.parse(post.body), 'script'), false);
});
