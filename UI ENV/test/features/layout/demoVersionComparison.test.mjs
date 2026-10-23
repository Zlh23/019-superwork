import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { VersionComparison } from '../../../src/Layout/components/VersionComparison.tsx';

test('Demo comparison reuses the tag control while displaying Demo time tags and returning file diffs', async t => {
  const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost/' });
  const saved = { window: globalThis.window, document: globalThis.document, fetch: globalThis.fetch, act: globalThis.IS_REACT_ACT_ENVIRONMENT };
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const root = createRoot(dom.window.document.getElementById('root'));
  const requests = [];
  const historyChanges = [];
  const comparisons = [];
  const tag = '26-10-18-21-24';
  globalThis.fetch = async input => {
    const url = new URL(String(input), 'http://localhost/');
    requests.push(url);
    return url.pathname === '/api/demo/tags'
      ? Response.json({ tags: [tag] })
      : Response.json({ tag, files: [{ path: 'src/ControlFlow.tsx', status: 'modified', patch: '@@ -1 +1 @@\n-old\n+new', addedLines: 1, removedLines: 1, binary: false }], addedLines: 1, removedLines: 1 });
  };
  const flush = () => new Promise(resolve => setTimeout(resolve, 0));
  t.after(async () => {
    await act(() => root.unmount());
    dom.window.close();
    Object.assign(globalThis, { window: saved.window, document: saved.document, fetch: saved.fetch, IS_REACT_ACT_ENVIRONMENT: saved.act });
  });

  await act(async () => {
    root.render(React.createElement(VersionComparison, {
      projectId: '010-my-alpha-workspace', source: 'demo', currentVersionLabel: 'Alpha 1.10.000',
      onClose: () => {}, onHistoryProjectChange: value => historyChanges.push(value),
      onDemoComparisonChange: value => comparisons.push(value),
    }));
    await flush();
  });
  await act(async () => { await flush(); });
  const select = dom.window.document.querySelector('select');
  assert.equal(requests[0].pathname, '/api/demo/tags');
  assert.ok([...select.options].some(option => option.textContent === '26-10-18_21:24'));
  assert.equal(dom.window.document.querySelector('.version-comparison-current'), null);

  await act(async () => { select.value = tag; select.dispatchEvent(new dom.window.Event('change', { bubbles: true })); await flush(); });
  await act(async () => { await flush(); });
  const compareRequest = requests.find(url => url.pathname === '/api/demo/compare');
  assert.equal(compareRequest.searchParams.get('tag'), tag);
  assert.equal(comparisons.at(-1).files[0].path, 'src/ControlFlow.tsx');
  assert.equal(historyChanges.at(-1), null);
});
