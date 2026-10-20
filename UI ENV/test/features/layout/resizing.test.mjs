import assert from 'node:assert/strict';
import test from 'node:test';
import React, {act} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createRoot} from 'react-dom/client';
import {JSDOM} from 'jsdom';
import {ResizeDivider} from '../../../src/Layout/components/ResizeDivider.tsx';
import {readPersistedLayout, writePersistedLayout} from '../../../src/Layout/layoutSettings.ts';
import {WorkspaceLayoutProvider, WorkspaceSplit} from '../../../src/Layout/workspace/WorkspaceLayout.tsx';
import {DIVIDER_SIZE_PX, findSplitDefinition, WORKBENCH_LAYOUT_TREE} from '../../../src/Layout/workspace/workbenchLayoutTree.ts';

function splitNodes(node = WORKBENCH_LAYOUT_TREE, result = []) {
  result.push(node);
  for (const child of node.children) {
    if ('id' in child) splitNodes(child, result);
    else if (child.layout) splitNodes(child.layout, result);
  }
  return result;
}

function setupDom(t, url = 'http://localhost/') {
  const dom = new JSDOM('<div id="root"></div>', {url});
  const keys = ['window', 'document', 'localStorage', 'Element', 'HTMLElement', 'MutationObserver', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'IS_REACT_ACT_ENVIRONMENT'];
  const saved = Object.fromEntries(keys.map(key => [key, globalThis[key]]));
  Object.assign(globalThis, {
    window: dom.window,
    document: dom.window.document,
    localStorage: dom.window.localStorage,
    Element: dom.window.Element,
    HTMLElement: dom.window.HTMLElement,
    MutationObserver: dom.window.MutationObserver,
    getComputedStyle: dom.window.getComputedStyle.bind(dom.window),
    requestAnimationFrame: callback => setTimeout(() => callback(0), 0),
    cancelAnimationFrame: clearTimeout,
    IS_REACT_ACT_ENVIRONMENT: true,
  });
  const root = createRoot(dom.window.document.getElementById('root'));
  t.after(async () => {
    await act(() => root.unmount());
    dom.window.close();
    for (const key of keys) globalThis[key] = saved[key];
  });
  return {dom, root};
}

test('WORKBENCH_LAYOUT_TREE centrally defines unique split nodes, ordered children and complete layout fields', () => {
  const nodes = splitNodes();
  const ids = nodes.map(node => node.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const node of nodes) {
    assert.ok(['horizontal', 'vertical'].includes(node.axis));
    assert.equal(node.sizes.length, node.children.length);
    assert.equal(node.minSizes.length, node.children.length);
    assert.equal(node.labels.length, node.children.length);
    assert.ok(node.sizes.every(size => Number.isFinite(size) && size > 0));
    assert.ok(node.minSizes.every(size => Number.isFinite(size) && size > 0));
    assert.equal(typeof node.cascade, 'boolean');
  }
  assert.deepEqual(nodes.find(node => node.id === 'workspace').children.map(child => 'region' in child ? child.region : child.id), ['environmentColumn', 'aspect', 'readerComposition']);
});

test('WORKBENCH_LAYOUT_TREE exports a stable root with the workbench pane defaults', () => {
  assert.equal(WORKBENCH_LAYOUT_TREE.id, 'workspace');
  assert.deepEqual(WORKBENCH_LAYOUT_TREE.sizes, [0.324, 0.396, 0.28]);
  assert.deepEqual(WORKBENCH_LAYOUT_TREE.labels, ['Environment 与 Domain', 'Aspect', '源码与警告']);
});

test('DIVIDER_SIZE_PX is the shared track width used by layout calculations', () => {
  assert.equal(DIVIDER_SIZE_PX, 8);
});

test('SplitDefinition nodes describe panes with stable ids, axis, ratios, minimums, labels, cascade and children', () => {
  const definition = findSplitDefinition('workspace');
  assert.deepEqual(Object.keys(definition).sort(), ['axis', 'cascade', 'children', 'id', 'labels', 'minSizes', 'sizes'].sort());
  assert.deepEqual(definition.sizes, [0.324, 0.396, 0.28]);
  assert.deepEqual(definition.minSizes, [220, 260, 220]);
  assert.equal(definition.children.length, 3);
});

test('findSplitDefinition locates nested split nodes and returns undefined for an unknown id', () => {
  assert.equal(findSplitDefinition('readerTop').labels[0], '源码文件');
  assert.equal(findSplitDefinition('aspectFeatureContent').axis, 'vertical');
  assert.equal(findSplitDefinition('not-a-split'), undefined);
});

test('reader composition places the file and diagnostics panes above one full-width reader', () => {
  const reader = findSplitDefinition('readerComposition');
  const top = findSplitDefinition('readerTop');
  assert.equal(reader.axis, 'vertical');
  assert.deepEqual(reader.children.map(child => 'region' in child ? child.region : child.id), ['readerTop', 'sourceReaderContent']);
  assert.equal(top.axis, 'horizontal');
  assert.deepEqual(top.children.map(child => child.region), ['sourceTree', 'interfaceDiagnostics']);
});

test('WorkspaceSplit renders one track and one labeled separator between each pane', async t => {
  const {dom, root} = setupDom(t);
  await act(() => root.render(React.createElement(WorkspaceLayoutProvider, null,
    React.createElement(WorkspaceSplit, {id: 'readerTop'}, React.createElement('div', null, 'Files'), React.createElement('div', null, 'Warnings')),
  )));
  const split = dom.window.document.querySelector('.workspace-split');
  assert.match(split.style.gridTemplateColumns, /minmax\(0,0\.55fr\) 8px minmax\(0,0\.45fr\)/);
  const separator = split.querySelector('[role="separator"]');
  assert.equal(separator.getAttribute('aria-orientation'), 'vertical');
  assert.equal(separator.getAttribute('aria-label'), '调整源码文件与错误与警告区域');
});

test('WorkspaceSplit rejects a pane count that differs from its layout definition', () => {
  assert.throws(() => {
    const markup = React.createElement(WorkspaceLayoutProvider, null,
      React.createElement(WorkspaceSplit, {id: 'workspace'}, React.createElement('div', null, 'Only one pane')),
    );
    // Rendering reaches the arity check before any browser-only layout effect.
    renderToStaticMarkup(markup);
  }, /expects 3 regions, received 1/);
});

test('WorkspaceLayoutProvider persists changed pane ratios through the shared ResizeDivider', async t => {
  const {dom, root} = setupDom(t);
  dom.window.HTMLElement.prototype.getBoundingClientRect = () => ({left: 0, top: 0, right: 1000, bottom: 500, width: 1000, height: 500, x: 0, y: 0, toJSON() {}});
  await act(() => root.render(React.createElement(WorkspaceLayoutProvider, null,
    React.createElement(WorkspaceSplit, {id: 'workspace'}, ...['Environment', 'Aspect', 'Reader'].map(text => React.createElement('div', {key: text}, text))),
  )));
  const firstSeparator = dom.window.document.querySelector('[role="separator"]');
  assert.ok(firstSeparator);
  await act(() => firstSeparator.dispatchEvent(new dom.window.KeyboardEvent('keydown', {key: 'ArrowRight', bubbles: true})));
  const saved = JSON.parse(dom.window.localStorage.getItem('my-ai-workspace:alpha-1.4:layout'));
  assert.ok(saved.splits.workspace[0] > WORKBENCH_LAYOUT_TREE.sizes[0]);
  assert.ok(Math.abs(saved.splits.workspace.reduce((sum, size) => sum + size, 0) - 1) < 1e-9);
});

test('WorkspaceSplitProps support the declared style, container ref and overlay on the split root', async t => {
  const {dom, root} = setupDom(t);
  const ref = React.createRef();
  await act(() => root.render(React.createElement(WorkspaceLayoutProvider, null,
    React.createElement(WorkspaceSplit, {id: 'readerTop', className: 'custom-split', containerRef: ref, style: {opacity: 0.9}, overlay: React.createElement('span', null, 'Overlay')}, React.createElement('div', null, 'Files'), React.createElement('div', null, 'Warnings')),
  )));
  const split = dom.window.document.querySelector('.workspace-split');
  assert.ok(split.classList.contains('custom-split'));
  assert.equal(split.style.opacity, '0.9');
  assert.equal(split.querySelector('span').textContent, 'Overlay');
  assert.equal(ref.current, split);
});

test('PersistedLayoutState round-trips a split id to its pane-ratio array', t => {
  const {dom} = setupDom(t);
  const state = {splits: {workspace: [0.6, 0.25, 0.15], readerComposition: [0.7, 0.3]}};
  writePersistedLayout(state);
  const loaded = readPersistedLayout();
  assert.deepEqual(loaded.splits.workspace, state.splits.workspace);
  assert.deepEqual(loaded.splits.readerComposition, state.splits.readerComposition);
  assert.deepEqual(loaded.splits.readerTop, findSplitDefinition('readerTop').sizes);
  assert.deepEqual(JSON.parse(dom.window.localStorage.getItem('my-ai-workspace:alpha-1.4:layout')), state);
});

test('readPersistedLayout migrates older named ratios into the current split map', t => {
  const {dom} = setupDom(t);
  dom.window.localStorage.setItem('my-ai-workspace:alpha-1.4:layout', JSON.stringify({mainSplit: 0.7, documentSplit: 0.4, envSplit: 0.25}));
  const state = readPersistedLayout();
  state.splits.workspace.forEach((value, index) => assert.ok(Math.abs(value - [0.28, 0.42, 0.3][index]) < 1e-9));
  assert.deepEqual(state.splits.environmentContent, [0.25, 0.75]);
  assert.deepEqual(state.splits.readerTop, findSplitDefinition('readerTop').sizes);
});

test('readPersistedLayout ignores unknown split ids and normalizes valid ratios', t => {
  const {dom} = setupDom(t);
  dom.window.localStorage.setItem('my-ai-workspace:alpha-1.4:layout', JSON.stringify({splits: {workspace: [0.8, 0.4, 0.2], unknown: [0.5, 0.5]}}));
  const state = readPersistedLayout();
  state.splits.workspace.forEach((value, index) => assert.ok(Math.abs(value - [4 / 7, 2 / 7, 1 / 7][index]) < 1e-9));
  assert.equal(Object.hasOwn(state.splits, 'unknown'), false);
});

test('readPersistedLayout safely returns null for malformed stored JSON', t => {
  const {dom} = setupDom(t);
  dom.window.localStorage.setItem('my-ai-workspace:alpha-1.4:layout', '{broken');
  assert.equal(readPersistedLayout(), null);
});

test('writePersistedLayout tolerates unavailable browser storage', t => {
  const {dom} = setupDom(t);
  Object.defineProperty(dom.window, 'localStorage', {configurable: true, get() { throw new Error('storage disabled'); }});
  assert.doesNotThrow(() => writePersistedLayout({splits: {workspace: [0.4, 0.3, 0.3]}}));
});

test('ResizeDivider supplies accessible bounds and independent keyboard movement', async t => {
  const {dom, root} = setupDom(t);
  let current = 0.5;
  const onValueChange = value => { current = value; };
  await act(() => root.render(React.createElement(ResizeDivider, {orientation: 'vertical', label: 'Aspect 与源码', min: 0.2, max: 0.8, value: current, onValueChange})));
  const separator = dom.window.document.querySelector('[role="separator"]');
  assert.equal(separator.getAttribute('aria-valuemin'), '20');
  assert.equal(separator.getAttribute('aria-valuemax'), '80');
  await act(() => separator.dispatchEvent(new dom.window.KeyboardEvent('keydown', {key: 'ArrowRight', bubbles: true})));
  assert.equal(current, 0.52);
  await act(() => separator.dispatchEvent(new dom.window.KeyboardEvent('keydown', {key: 'Home', bubbles: true})));
  assert.equal(current, 0.2);
});

test('ResizeDivider captures and releases a pointer around one drag lifecycle', async t => {
  const {dom, root} = setupDom(t);
  await act(() => root.render(React.createElement(ResizeDivider, {orientation: 'horizontal', label: '上层与阅读器', min: 0, max: 1, value: 0.5, onValueChange() {}})));
  const separator = dom.window.document.querySelector('[role="separator"]');
  let captured = false;
  separator.setPointerCapture = () => { captured = true; };
  separator.hasPointerCapture = () => captured;
  separator.releasePointerCapture = () => { captured = false; };
  const down = new dom.window.MouseEvent('pointerdown', {bubbles: true, cancelable: true});
  Object.defineProperty(down, 'pointerId', {value: 7});
  await act(() => separator.dispatchEvent(down));
  assert.equal(captured, true);
  const up = new dom.window.MouseEvent('pointerup', {bubbles: true});
  Object.defineProperty(up, 'pointerId', {value: 7});
  await act(() => separator.dispatchEvent(up));
  assert.equal(captured, false);
});

test('a workspace drag cascades into the next pane only after the adjacent donor reaches minimum', async t => {
  const {dom, root} = setupDom(t);
  dom.window.HTMLElement.prototype.getBoundingClientRect = () => ({left: 0, top: 0, right: 1000, bottom: 600, width: 1000, height: 600, x: 0, y: 0, toJSON() {}});
  await act(() => root.render(React.createElement(WorkspaceLayoutProvider, null,
    React.createElement(WorkspaceSplit, {id: 'workspace'}, ...['Environment', 'Aspect', 'Reader'].map(text => React.createElement('div', {key: text}, text))),
  )));
  const separator = dom.window.document.querySelector('[role="separator"]');
  separator.setPointerCapture = () => {};
  separator.hasPointerCapture = () => false;
  separator.releasePointerCapture = () => {};
  const down = new dom.window.MouseEvent('pointerdown', {bubbles: true, cancelable: true, clientX: 322.8, buttons: 1});
  Object.defineProperty(down, 'pointerId', {value: 1});
  await act(() => separator.dispatchEvent(down));
  const move = new dom.window.MouseEvent('pointermove', {bubbles: true, clientX: 508, buttons: 1});
  Object.defineProperty(move, 'pointerId', {value: 1});
  await act(() => separator.dispatchEvent(move));
  const columns = dom.window.document.querySelector('.workspace-split').style.gridTemplateColumns.match(/minmax\(0,([\d.]+)fr\)/g).map(track => Number(track.match(/([\d.]+)fr/)[1]));
  const panes = [columns[0], columns[1], columns[2]];
  assert.ok(Math.abs(panes[1] - 260 / 984) < 0.002, `adjacent pane should reach 260px minimum; got ${panes[1] * 984}px`);
  assert.ok(panes[2] < WORKBENCH_LAYOUT_TREE.sizes[2], 'only after pane two reaches its minimum should the next donor be compressed');
  assert.ok(Math.abs(panes[2] - 220 / 984) < 0.002, `the next pane should stop at 220px minimum; got ${panes[2] * 984}px`);
});
