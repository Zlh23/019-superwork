import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { useDocumentScrollEdges } from '../../../src/Documents/useDocumentScrollEdges.ts';
import { useSourceDiffState } from '../../../src/Documents/components/SourceDiff.tsx';

function installDom(t, html = '<div id="root"></div>') {
  const dom = new JSDOM(html, { url: 'http://localhost/' });
  const saved = {
    window: globalThis.window,
    document: globalThis.document,
    HTMLElement: globalThis.HTMLElement,
    fetch: globalThis.fetch,
    MutationObserver: globalThis.MutationObserver,
    ResizeObserver: globalThis.ResizeObserver,
    getComputedStyle: globalThis.getComputedStyle,
    requestAnimationFrame: globalThis.requestAnimationFrame,
    cancelAnimationFrame: globalThis.cancelAnimationFrame,
    act: globalThis.IS_REACT_ACT_ENVIRONMENT,
  };
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  globalThis.HTMLElement = dom.window.HTMLElement;
  globalThis.MutationObserver = dom.window.MutationObserver;
  globalThis.getComputedStyle = dom.window.getComputedStyle.bind(dom.window);
  globalThis.requestAnimationFrame = callback => setTimeout(() => callback(Date.now()), 0);
  globalThis.cancelAnimationFrame = clearTimeout;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const root = createRoot(dom.window.document.getElementById('root'));
  t.after(async () => {
    await act(() => root.unmount());
    dom.window.close();
    Object.assign(globalThis, saved);
  });
  return { dom, root };
}

test('useSourceDiffState fetches the selected project, tag and Aspect and returns the response', async t => {
  const { root } = installDom(t);
  const requests = [];
  globalThis.fetch = async url => {
    requests.push(String(url));
    return Response.json({
      files: [{ path: 'src/reader.ts', status: 'modified', patch: '+new', addedLines: 1, removedLines: 0, lineCount: 1 }],
      aspectStatus: 'modified', addedLines: 1, removedLines: 0,
    });
  };
  let state;
  function Probe() {
    state = useSourceDiffState({ project: 'alpha', tag: 'alpha-1.8.000', aspect: 'UI ENV.Documents.Sources', enabled: true });
    return null;
  }
  await act(async () => {
    root.render(React.createElement(Probe));
    await new Promise(resolve => setTimeout(resolve, 0));
  });
  assert.equal(requests.length, 1);
  const url = new URL(requests[0], 'http://localhost');
  assert.equal(url.pathname, '/api/project/source-diff');
  assert.equal(url.searchParams.get('name'), 'alpha');
  assert.equal(url.searchParams.get('tag'), 'alpha-1.8.000');
  assert.equal(url.searchParams.get('aspect'), 'UI ENV.Documents.Sources');
  assert.equal(state.loading, false);
  assert.equal(state.files[0].path, 'src/reader.ts');
  assert.equal(state.addedLines, 1);
});

test('useDocumentScrollEdges tracks vertical scroll position and removes its listener on unmount', async t => {
  const { dom, root } = installDom(t);
  class StubResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  globalThis.ResizeObserver = StubResizeObserver;
  const nativeGetComputedStyle = globalThis.getComputedStyle;
  globalThis.getComputedStyle = element => element.classList?.contains('reading-scroll')
    ? { overflowY: 'auto', overflowX: 'visible' }
    : nativeGetComputedStyle(element);
  let scroll;
  function Probe() {
    const ref = useRef(null);
    useDocumentScrollEdges(ref);
    return React.createElement('div', { ref },
      React.createElement('div', { className: 'docs-workspace' },
        React.createElement('div', { className: 'reading-scroll', style: { overflowY: 'auto' } }, 'content')));
  }
  await act(() => root.render(React.createElement(Probe)));
  scroll = dom.window.document.querySelector('.reading-scroll');
  Object.defineProperty(scroll, 'clientHeight', { configurable: true, value: 50 });
  Object.defineProperty(scroll, 'scrollHeight', { configurable: true, value: 150 });
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 10)); });
  assert.equal(scroll.getAttribute('data-scroll-edges'), '');
  await act(() => scroll.dispatchEvent(new dom.window.Event('scroll', { bubbles: true })));
  assert.equal(scroll.style.getPropertyValue('--scroll-fade-top'), '0px');
  assert.equal(scroll.style.getPropertyValue('--scroll-fade-bottom'), '16px');
  scroll.scrollTop = 40;
  await act(() => scroll.dispatchEvent(new dom.window.Event('scroll', { bubbles: true })));
  assert.equal(scroll.style.getPropertyValue('--scroll-fade-top'), '16px');
  assert.equal(scroll.style.getPropertyValue('--scroll-fade-bottom'), '16px');
});
