import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { useDocumentScrollEdges } from '../../../src/Documents/useDocumentScrollEdges.ts';
import { SourceDiff, useSourceDiffState } from '../../../src/Documents/components/SourceDiff.tsx';
import { focusToken } from '../../../src/Context/focusToken.ts';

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

test('useSourceDiffState returns empty idle state when disabled', async t => {
  const { root } = installDom(t);
  const requests = [];
  globalThis.fetch = async url => {
    requests.push(String(url));
    return Response.json({ files: [], aspectStatus: 'unchanged', addedLines: 0, removedLines: 0 });
  };
  let state;
  function Probe() {
    state = useSourceDiffState({ project: 'alpha', tag: 'alpha-1.8.000', aspect: 'UI ENV.Documents.Sources', enabled: false });
    return null;
  }
  await act(async () => {
    root.render(React.createElement(Probe));
    await new Promise(resolve => setTimeout(resolve, 0));
  });
  assert.equal(requests.length, 0);
  assert.equal(state.loading, false);
  assert.deepEqual(state.files, []);
  assert.equal(state.error, '');
});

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

const sourceBodyPath = 'UI ENV/src/Documents/reader.unknown';
const sourceBodyAspect = 'UI ENV.Documents.Sources';
const sourceBodyOwner = {
  kind: 'feature',
  aspect: sourceBodyAspect,
  groupTitle: '源码阅读',
  featureSummary: '选中 Feature 或接口会定位并框选其源码段。',
};
const foreignOwner = {
  kind: 'feature',
  aspect: 'UI ENV.Documents.Features',
  groupTitle: 'Feature 阅读',
  featureSummary: '每个 Feature 是一句项目功能描述，并且必须归属于一个 Feature Group。',
};

function sourceBodyProps(overrides = {}) {
  return {
    view: 'selected',
    selectedFileId: focusToken('s', sourceBodyPath),
    currentSourceFiles: [sourceBodyPath],
    previousSourceFiles: [sourceBodyPath],
    currentFileStats: [{ path: sourceBodyPath, lineCount: 4, ranges: [[3, 4]], hashMatches: true }],
    previousFileStats: [{ path: sourceBodyPath, lineCount: 4, ranges: [[3, 4]] }],
    sourceClaims: [
      { owner: foreignOwner, ranges: [[1, 2]] },
      { owner: sourceBodyOwner, ranges: [[3, 4]] },
    ],
    selectedOwner: sourceBodyOwner,
    aspectPath: sourceBodyAspect,
    sourceProject: 'alpha',
    readCurrentSource: true,
    aspectDisplay: {
      [sourceBodyAspect]: { domain: 'Documents', aspect: 'Sources', color: '#12ab34', aspectColor: '#9876ab' },
      [foreignOwner.aspect]: { domain: 'Documents', aspect: 'Features', color: '#112233', aspectColor: '#445566' },
    },
    state: {
      files: [],
      aspectStatus: 'unchanged',
      addedLines: 0,
      removedLines: 0,
      error: '',
      loading: false,
    },
    ...overrides,
  };
}

async function settle(ms = 20) {
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, ms));
  });
}

test('SourceDiff loads selected file body by project Aspect and path key', async t => {
  const { dom, root } = installDom(t);
  const requests = [];
  let resolveBody;
  const bodyPromise = new Promise(resolve => { resolveBody = resolve; });
  globalThis.fetch = async url => {
    requests.push(String(url));
    await bodyPromise;
    return Response.json({ content: 'one\ntwo\nthree\nfour\n' });
  };
  await act(() => root.render(React.createElement(SourceDiff, sourceBodyProps())));
  assert.match(dom.window.document.body.textContent, /正在读取源码正文/);
  assert.equal(requests.length, 1);
  const url = new URL(requests[0], 'http://localhost');
  assert.equal(url.pathname, '/api/project/source');
  assert.equal(url.searchParams.get('name'), 'alpha');
  assert.equal(url.searchParams.get('aspect'), sourceBodyAspect);
  assert.equal(url.searchParams.get('path'), sourceBodyPath);
  await act(async () => { resolveBody(); await new Promise(resolve => setTimeout(resolve, 20)); });
  assert.ok(dom.window.document.querySelector('.source-reader-body'));
  assert.match(dom.window.document.body.textContent, /three/);
  assert.equal(dom.window.document.querySelectorAll('.source-reader-line').length >= 2, true);
});

test('SourceDiff shows source body fetch errors for the selected file', async t => {
  const { dom, root } = installDom(t);
  globalThis.fetch = async () => Response.json({ error: '正文不可用' }, { status: 500 });
  await act(() => root.render(React.createElement(SourceDiff, sourceBodyProps())));
  await settle();
  const alert = dom.window.document.querySelector('.source-diff-message.is-error');
  assert.ok(alert);
  assert.equal(alert.getAttribute('role'), 'alert');
  assert.match(alert.textContent, /正文不可用/);
  assert.equal(dom.window.document.querySelector('.source-reader-body'), null);
});

test('SourceDiff remembers expanded ownership ranges for the current file key', async t => {
  const { dom, root } = installDom(t);
  globalThis.fetch = async () => Response.json({ content: 'one\ntwo\nthree\nfour\n' });
  await act(() => root.render(React.createElement(SourceDiff, sourceBodyProps())));
  await settle(40);
  const foldButton = dom.window.document.querySelector('.source-reader-fold__button');
  assert.ok(foldButton, 'foreign ownership range should render a fold control');
  assert.equal(foldButton.getAttribute('aria-expanded'), 'false');
  assert.equal(dom.window.document.querySelector('.source-reader-fold__lines'), null);
  await act(() => foldButton.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })));
  assert.equal(foldButton.getAttribute('aria-expanded'), 'true');
  assert.ok(dom.window.document.querySelector('.source-reader-fold__lines'));
  assert.ok(dom.window.document.querySelector('.source-reader-fold__lines .source-reader-line'));
  await act(() => foldButton.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })));
  assert.equal(foldButton.getAttribute('aria-expanded'), 'false');
  assert.equal(dom.window.document.querySelector('.source-reader-fold__lines'), null);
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
