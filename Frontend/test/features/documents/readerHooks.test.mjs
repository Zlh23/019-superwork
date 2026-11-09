import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { useWorkbenchScrollEdges } from '../../../../Frontend/src/WorkspaceLayout/useWorkbenchScrollEdges.ts';
import { SourceReader } from '../../../../Frontend/src/ProjectExplorer/components/SourceReader.tsx';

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

const sourceBodyPath = 'UI ENV/src/ProjectExplorer/reader.unknown';

function sourceBodyProps(overrides = {}) {
  return {
    selectedFilePath: sourceBodyPath,
    currentSourceFiles: [sourceBodyPath],
    sourceProject: 'alpha',
    readCurrentSource: true,
    ...overrides,
  };
}

async function settle(ms = 20) {
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, ms));
  });
}

test('SourceReader loads a selected Domain source file by project and path', async t => {
  const { dom, root } = installDom(t);
  const requests = [];
  let resolveBody;
  const bodyPromise = new Promise(resolve => { resolveBody = resolve; });
  globalThis.fetch = async url => {
    requests.push(String(url));
    await bodyPromise;
    return Response.json({ content: 'one\ntwo\nthree\nfour\n' });
  };
  await act(() => root.render(React.createElement(SourceReader, sourceBodyProps())));
  assert.match(dom.window.document.body.textContent, /正在读取源码正文/);
  assert.equal(requests.length, 1);
  const url = new URL(requests[0], 'http://localhost');
  assert.equal(url.pathname, '/api/project/source');
  assert.equal(url.searchParams.get('name'), 'alpha');
  assert.equal(url.searchParams.has('aspect'), false);
  assert.equal(url.searchParams.get('path'), sourceBodyPath);
  await act(async () => { resolveBody(); await new Promise(resolve => setTimeout(resolve, 20)); });
  assert.ok(dom.window.document.querySelector('.source-reader-body'));
  assert.match(dom.window.document.body.textContent, /three/);
  assert.equal(dom.window.document.querySelectorAll('.source-reader-line').length >= 2, true);
});

test('SourceReader shows source body fetch errors for the selected file', async t => {
  const { dom, root } = installDom(t);
  globalThis.fetch = async () => Response.json({ error: '正文不可用' }, { status: 500 });
  await act(() => root.render(React.createElement(SourceReader, sourceBodyProps())));
  await settle();
  const alert = dom.window.document.querySelector('.source-reader-message.is-error');
  assert.ok(alert);
  assert.equal(alert.getAttribute('role'), 'alert');
  assert.match(alert.textContent, /正文不可用/);
  assert.equal(dom.window.document.querySelector('.source-reader-body'), null);
});

test('useWorkbenchScrollEdges tracks vertical scroll position for a nested reading viewport', async t => {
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
    useWorkbenchScrollEdges(ref);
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
  assert.equal(scroll.style.getPropertyValue('--scroll-fade-bottom'), '32px');
  scroll.scrollTop = 40;
  await act(() => scroll.dispatchEvent(new dom.window.Event('scroll', { bubbles: true })));
  assert.equal(scroll.style.getPropertyValue('--scroll-fade-top'), '32px');
  assert.equal(scroll.style.getPropertyValue('--scroll-fade-bottom'), '32px');
});
