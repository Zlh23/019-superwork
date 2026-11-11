import assert from 'node:assert/strict';
import fs from 'node:fs';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { WorkspaceSplit, WorkspaceSplitProvider } from '../../src/shared/workspaceSplit.tsx';
import { superworkTest } from '../testKit.mjs';

const stylesheet = fs.readFileSync(new URL('../../src/WorkspaceLayout/layout.css', import.meta.url), 'utf8');

superworkTest({
  testId: 'test/layout/workbenchTabOverlay.test.mjs#右侧标签覆盖区透出分隔条并为简介留白',
  targetIds: ['workspace-layout'],
  requiresReview: false,
  expectedOutput: '标签按钮状态底色不透明且激活态与正文衔接；窄叠层透明，正文不透明；分隔条命中区与交互保持可用。',
}, import.meta.url, '右侧标签按钮使用不透明底色，叠层留空和正文背景符合要求', () => {
  assert.match(stylesheet, /--workbench-primary-tabs-width:\s*34px/);
  assert.match(stylesheet, /--workbench-primary-splitter-width:\s*8px/);
  assert.match(stylesheet, /\.workbench-right-workspace\s*\{[^}]*pointer-events:none/s,
    '负 margin 工作区的空白盒不能截获分隔条指针事件');
  assert.match(stylesheet, /\.workbench-right-workspace > \.workbench-global-toolbar-row\s*\{[^}]*pointer-events:auto/s,
    '项目工具栏仍可交互');
  assert.match(stylesheet, /\.workbench-split > \.resize-divider--vertical\s*\{[^}]*z-index:11/s,
    'workspaceShell 分隔条位于 z-index:10 的右工作区覆盖层之上，8px 命中带可拖动');
  assert.match(stylesheet, /\.workbench-card\.workbench-primary-pane\s*\{[^}]*background:transparent[^}]*pointer-events:none/s,
    '标签覆盖区透出下层分隔线并把空白区域的命中交给底层');
  assert.match(stylesheet, /\.workbench-primary-pane__content\s*\{[^}]*margin-left:var\(--workbench-primary-tabs-width\)[^}]*background:#14181e[^}]*pointer-events:auto/s,
    '正文避开标签栏且保持不透明底色');
  assert.match(stylesheet, /\.workbench-primary-pane__tabs\s*\{[^}]*left:calc\(0px - var\(--workbench-primary-splitter-width\)\)[^}]*pointer-events:none/s,
    '标签栏停在分隔条命中区旁边');
  const dom = new JSDOM('<!doctype html><div class="workbench-card workbench-primary-pane"><div class="workbench-primary-pane__tabs"><button class="workbench-primary-pane__tab">项目里程</button><button class="workbench-primary-pane__tab is-active">文档阅读器</button></div><div class="workbench-primary-pane__content">正文</div></div>');
  const style = dom.window.document.createElement('style');
  style.textContent = stylesheet;
  dom.window.document.head.append(style);
  const [inactiveTab, activeTab] = dom.window.document.querySelectorAll('.workbench-primary-pane__tab');
  assert.equal(dom.window.getComputedStyle(inactiveTab).backgroundColor, 'rgb(32, 40, 50)', '项目里程按钮绘制不透明底色');
  assert.equal(dom.window.getComputedStyle(activeTab).backgroundColor, 'rgb(20, 24, 30)', '文档阅读器激活态与阅读正文底色衔接');
  assert.equal(dom.window.getComputedStyle(dom.window.document.querySelector('.workbench-primary-pane')).backgroundColor, 'rgba(0, 0, 0, 0)', '标签以外的主 pane 窄叠层保持透明');
  assert.equal(dom.window.getComputedStyle(dom.window.document.querySelector('.workbench-primary-pane__tabs')).backgroundColor, 'rgba(0, 0, 0, 0)', '标签栏未占用按钮的空白叠层保持透明');
  assert.equal(dom.window.getComputedStyle(dom.window.document.querySelector('.workbench-primary-pane__content')).backgroundColor, 'rgb(20, 24, 30)', '阅读正文有不透明背景');
  const tabRules = [...style.sheet.cssRules].filter(rule => rule.selectorText?.startsWith('.workbench-primary-pane__tab'));
  const hoverRule = tabRules.find(rule => rule.selectorText === '.workbench-primary-pane__tab:hover');
  const focusRule = tabRules.find(rule => rule.selectorText === '.workbench-primary-pane__tab:focus-visible');
  assert.equal(hoverRule?.style.backgroundColor, 'rgb(41, 56, 71)', '悬停态保持不透明且与默认态区分');
  assert.equal(focusRule?.style.outline, '2px solid #9ab8d5', '键盘焦点使用清晰轮廓');
  dom.window.close();
  assert.match(stylesheet, /\.workbench-domain-column \.domain-design-content-split > \.domain-design-desc\s*\{[^}]*padding-right:calc\(var\(--long-copy-scroll-edge-padding\) \+ var\(--workbench-primary-tabs-width\) \+ var\(--workbench-primary-splitter-width\)\)/s,
    'Domain 简介按标签栏与相邻分隔条总宽度让位');
});

superworkTest({
  testId: 'test/layout/workbenchTabOverlay.test.mjs#工作台分隔条拖动更新 AX 值且标签仍可点击',
  targetIds: ['workspace-layout'],
  requiresReview: false,
  expectedOutput: '通过 WorkspaceSplit 的指针拖动事件更新 separator aria-valuenow，同时右侧标签按钮保持可操作。',
}, import.meta.url, '工作台分隔条拖动更新 splitter 值，标签仍能点击', async t => {
  const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost/' });
  const saved = {
    window: globalThis.window,
    document: globalThis.document,
    Element: globalThis.Element,
    HTMLElement: globalThis.HTMLElement,
    act: globalThis.IS_REACT_ACT_ENVIRONMENT,
  };
  const prototype = dom.window.HTMLElement.prototype;
  const originalRect = prototype.getBoundingClientRect;
  const originalSetCapture = prototype.setPointerCapture;
  const originalHasCapture = prototype.hasPointerCapture;
  const originalReleaseCapture = prototype.releasePointerCapture;
  prototype.getBoundingClientRect = () => ({ left: 0, top: 0, right: 1000, bottom: 600, width: 1000, height: 600, x: 0, y: 0, toJSON() {} });
  prototype.setPointerCapture = () => {};
  prototype.hasPointerCapture = () => false;
  prototype.releasePointerCapture = () => {};
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  globalThis.Element = dom.window.Element;
  globalThis.HTMLElement = dom.window.HTMLElement;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const root = createRoot(dom.window.document.getElementById('root'));
  let tabClicks = 0;
  const definition = {
    id: 'workspaceShell', axis: 'horizontal', sizes: [.5, .5], minSizes: [0, 0], cascade: false,
    labels: ['Domain 内容', '项目里程'], children: [{ region: 'domain' }, { region: 'right' }],
  };
  const readPersistedLayout = () => null;
  const writePersistedLayout = () => {};
  t.after(async () => {
    await act(() => root.unmount());
    dom.window.close();
    prototype.getBoundingClientRect = originalRect;
    if (originalSetCapture) prototype.setPointerCapture = originalSetCapture;
    else delete prototype.setPointerCapture;
    if (originalHasCapture) prototype.hasPointerCapture = originalHasCapture;
    else delete prototype.hasPointerCapture;
    if (originalReleaseCapture) prototype.releasePointerCapture = originalReleaseCapture;
    else delete prototype.releasePointerCapture;
    globalThis.window = saved.window;
    globalThis.document = saved.document;
    globalThis.Element = saved.Element;
    globalThis.HTMLElement = saved.HTMLElement;
    globalThis.IS_REACT_ACT_ENVIRONMENT = saved.act;
  });
  const workbench = React.createElement(WorkspaceSplit, { id: 'workspaceShell' },
    React.createElement('div', { 'aria-label': 'Domain 内容' }),
    React.createElement('div', { className: 'workbench-right-workspace' },
      React.createElement('section', { className: 'workbench-primary-pane' },
        React.createElement('div', { className: 'workbench-primary-pane__tabs' },
          React.createElement('button', { type: 'button', className: 'workbench-primary-pane__tab', onClick: () => { tabClicks += 1; } }, '项目里程')),
        React.createElement('div', { className: 'workbench-primary-pane__content' }, '正文'))));
  const tree = React.createElement(WorkspaceSplitProvider, { definitions: definition, readPersistedLayout, writePersistedLayout }, workbench);
  await act(() => root.render(tree));
  const divider = dom.window.document.querySelector('[role="separator"]');
  const pointer = (name, clientX) => {
    const event = new dom.window.Event(name, { bubbles: true });
    Object.defineProperties(event, { pointerId: { value: 7 }, clientX: { value: clientX }, clientY: { value: 100 } });
    return event;
  };
  assert.equal(divider.getAttribute('aria-valuenow'), '50');
  await act(() => divider.dispatchEvent(pointer('pointerdown', 500)));
  await act(() => divider.dispatchEvent(pointer('pointermove', 600)));
  assert.equal(divider.getAttribute('aria-valuenow'), '60', '拖动应更新可供 AX 读取的 splitter 百分比');
  const tab = dom.window.document.querySelector('.workbench-primary-pane__tab');
  await act(() => tab.click());
  assert.equal(tabClicks, 1, '调整命中层级不能让标签失去点击能力');
});
