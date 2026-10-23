import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { TestCaseCard } from '../../../src/Layout/components/TestCaseCard.tsx';

test('test card uses the scenario as its title and expands into input, expected result, and source proof', async t => {
  const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost/' });
  const saved = {
    window: globalThis.window,
    document: globalThis.document,
    HTMLElement: globalThis.HTMLElement,
    fetch: globalThis.fetch,
    act: globalThis.IS_REACT_ACT_ENVIRONMENT,
  };
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  globalThis.HTMLElement = dom.window.HTMLElement;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const requests = [];
  globalThis.fetch = async url => {
    requests.push(new URL(String(url), 'http://localhost'));
    return Response.json({ path: 'UI ENV/test/reader.test.mjs', content: "test('renders it', () => { assert.equal(input, output); });", ranges: [[8, 8]] });
  };
  const root = createRoot(dom.window.document.getElementById('root'));
  t.after(async () => {
    await act(() => root.unmount());
    dom.window.close();
    Object.assign(globalThis, saved);
  });

  await act(() => root.render(React.createElement(TestCaseCard, {
    project: '010-my-alpha-workspace',
    target: 'main',
    aspect: 'UI ENV.Layout.Workbench',
    path: 'UI ENV/test/reader.test.mjs',
    index: 0,
    test: {
      name: 'renders an English test declaration',
      ranges: [[6, 6]],
      title: 'Feature title that must not become the test title',
      scenario: '给出一组输入，检查渲染结果。',
      input: '{ "name": "Ada" }',
      expectedOutput: '显示 Ada',
      evidence: '断言页面中包含 Ada。',
    },
  })));
  const details = dom.window.document.querySelector('details');
  assert.equal(details.querySelector('summary').textContent.includes('给出一组输入，检查渲染结果。'), true);
  assert.equal(details.querySelector('summary').textContent.includes('Feature title that must not become the test title'), false);
  assert.equal(dom.window.document.body.textContent.includes('renders an English test declaration'), false, 'raw declaration name stays in the expanded card');

  await act(async () => {
    details.open = true;
    details.dispatchEvent(new dom.window.Event('toggle'));
    await new Promise(resolve => setTimeout(resolve, 0));
  });
  assert.equal(dom.window.document.body.textContent.includes('给出一组输入，检查渲染结果。'), true);
  assert.equal(dom.window.document.body.textContent.includes('{ "name": "Ada" }'), true);
  assert.equal(dom.window.document.body.textContent.includes('显示 Ada'), true);
  assert.equal(dom.window.document.body.textContent.includes('断言页面中包含 Ada。'), true);
  assert.deepEqual(
    [...dom.window.document.querySelectorAll('.workbench-reading-test__body h4')].map(node => node.textContent),
    ['示例输入', '预期输出', '实际测试代码', '验证依据'],
  );
  assert.equal(dom.window.document.body.textContent.includes('assert.equal(input, output)'), true);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].pathname, '/api/project/source');
  assert.equal(requests[0].searchParams.get('testName'), 'renders an English test declaration');
  assert.equal(requests[0].searchParams.get('testLine'), '6');
});
