import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { DocumentWorkbench } from '../../../src/Layout/components/DocumentWorkbench.tsx';

const uiRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../');
const projectName = '010-my-alpha-workspace';
const history = {
  agentRules: ['历史 Feature 应按当前测试归属规则人工复核。'],
  entries: [{ version: 'Alpha 1.8', tag: 'alpha-1.8.000', title: '测试归属', changes: ['Feature 可关联测试用例。'], agentGuidance: ['补齐测试映射。'] }],
};

function snapshot() {
  return {
    version: 'Alpha 1.12.000', projectVersionLabel: 'Alpha 1.12.000', name: projectName,
    summaryMarkdown: 'Workspace 项目对外简介。', versionHistory: history,
    errors: [], warnings: [], sourceOwnership: {}, testOwnership: {},
    projectDoc: { path: 'README', markdown: 'Workspace 项目对外简介。', headText: 'Workspace 项目对外简介。' },
    environments: [{
      name: 'UI ENV', overview: { description: '前端用途。', dependencies: '', communication: '', startup: '' },
      parts: { intro: '前端用途。', domains: [{
        name: 'Documents', intro: '文档阅读。', documents: [{
          aspect: 'Details', path: 'UI ENV.Documents.Details', markdown: '', resolvedImplementationFiles: [],
          reading: { featureGroups: [
            { title: 'State', features: [{ summary: '当前阅读器状态由 JSON 字段展示。', descriptionMarkdown: '读取器保留清晰的状态说明。', state: { name: 'readerMode', type: 'details | source | tests', initialValue: 'details', persistence: 'URL 参数 reader', writers: '阅读器标签按钮', readers: '工作台阅读器', lifecycle: '挂载时恢复，切换时更新。' } }] },
            { title: 'Feature 阅读', features: [{ summary: '阅读器选择 Feature', descriptionMarkdown: '这里是完整的 Feature 详情正文。' }] },
            { title: 'Interface', features: [{ summary: 'readProject(name: string): ProjectSnapshot', title: '读取项目快照', descriptionMarkdown: '## 输入\n项目名\n\n## 输出\n项目快照\n\n## 描述\n读取项目快照的完整 Interface 说明。' }] },
          ] },
        }],
      }] },
    }],
  };
}

async function mountWorkbench(t) {
  const dom = new JSDOM('<!doctype html><html><head></head><body><div id="root"></div></body></html>', { url: `http://localhost/?project=${projectName}` });
  const saved = {
    window: globalThis.window, document: globalThis.document, localStorage: globalThis.localStorage,
    fetch: globalThis.fetch, Element: globalThis.Element, HTMLElement: globalThis.HTMLElement,
    MutationObserver: globalThis.MutationObserver, ResizeObserver: globalThis.ResizeObserver,
    Event: globalThis.Event, CustomEvent: globalThis.CustomEvent,
    getComputedStyle: globalThis.getComputedStyle, requestAnimationFrame: globalThis.requestAnimationFrame,
    cancelAnimationFrame: globalThis.cancelAnimationFrame, act: globalThis.IS_REACT_ACT_ENVIRONMENT,
  };
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  globalThis.localStorage = dom.window.localStorage;
  globalThis.Element = dom.window.Element;
  globalThis.HTMLElement = dom.window.HTMLElement;
  globalThis.Event = dom.window.Event;
  globalThis.CustomEvent = dom.window.CustomEvent;
  dom.window.HTMLElement.prototype.getBoundingClientRect = function () {
    const classes = this.classList;
    const rects = [
      ['workbench-split', 0, 0, 1200, 800], ['env-domains-slot', 0, 80, 300, 360],
      ['workbench-middle', 300, 80, 500, 720], ['workspace-split__header-row', 300, 40, 900, 40],
      ['workbench-interface-selector', 800, 80, 400, 40], ['workbench-source-tree', 800, 120, 400, 160],
    ];
    const match = rects.find(([className]) => classes?.contains(className));
    if (!match) return { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0, toJSON() {} };
    const [, left, top, width, height] = match;
    return { left, top, right: left + width, bottom: top + height, width, height, x: left, y: top, toJSON() {} };
  };
  globalThis.MutationObserver = dom.window.MutationObserver;
  globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  globalThis.getComputedStyle = dom.window.getComputedStyle.bind(dom.window);
  globalThis.requestAnimationFrame = callback => setTimeout(() => callback(0), 0);
  globalThis.cancelAnimationFrame = clearTimeout;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const styles = ['Layout/layout.css', 'Documents/documents.css'].map(file => fs.readFileSync(path.join(uiRoot, 'src', file), 'utf8')).join('\n');
  const style = dom.window.document.createElement('style');
  style.textContent = styles;
  dom.window.document.head.append(style);
  globalThis.fetch = async input => new URL(String(input), 'http://localhost/').pathname === '/api/project'
    ? Response.json(snapshot())
    : Response.json({ tags: [] });
  const root = createRoot(dom.window.document.getElementById('root'));
  const flush = () => new Promise(resolve => setTimeout(resolve, 0));
  t.after(async () => {
    await act(() => root.unmount());
    dom.window.close();
    Object.assign(globalThis, {
      window: saved.window, document: saved.document, localStorage: saved.localStorage, fetch: saved.fetch,
      Element: saved.Element, HTMLElement: saved.HTMLElement, MutationObserver: saved.MutationObserver,
      Event: saved.Event, CustomEvent: saved.CustomEvent,
      ResizeObserver: saved.ResizeObserver, getComputedStyle: saved.getComputedStyle,
      requestAnimationFrame: saved.requestAnimationFrame, cancelAnimationFrame: saved.cancelAnimationFrame,
      IS_REACT_ACT_ENVIRONMENT: saved.act,
    });
  });
  await act(async () => { root.render(React.createElement(DocumentWorkbench, { initialProjects: [projectName] })); await flush(); });
  await act(async () => { await flush(); });
  return { dom, flush };
}

test('selecting a Feature or Interface displays its complete details in the reader', async t => {
  const { dom, flush } = await mountWorkbench(t);
  const card = [...dom.window.document.querySelectorAll('.feature-card')].find(item => item.textContent.includes('阅读器选择 Feature'));
  assert.ok(card);
  await act(async () => { card.querySelector('.feature-card__title').click(); await flush(); });
  assert.ok(dom.window.document.querySelector('.workbench-reading-panel').textContent.includes('这里是完整的 Feature 详情正文。'));
  assert.equal(card.querySelector('.feature-card__body'), null);
  const interfaceCard = dom.window.document.querySelector('.interface-feature-pane .feature-card__title');
  await act(async () => { interfaceCard.click(); await flush(); });
  const reader = dom.window.document.querySelector('.workbench-reading-panel');
  assert.ok(reader.textContent.includes('readProject(name: string): ProjectSnapshot'));
  assert.ok(reader.textContent.includes('读取项目快照的完整 Interface 说明。'));
  assert.ok(reader.textContent.includes('项目快照'));
  assert.ok(reader.querySelector('[aria-label="输出"]'));
});

test('Workbench reader renders the full selected Feature description', async t => {
  const { dom, flush } = await mountWorkbench(t);
  const title = [...dom.window.document.querySelectorAll('.feature-card__title')].find(item => item.textContent.includes('阅读器选择 Feature'));
  await act(async () => { title.click(); await flush(); });
  assert.equal(dom.window.document.querySelector('#workbench-reading-tab-details').getAttribute('aria-selected'), 'true');
  assert.ok(dom.window.document.querySelector('.workbench-reading-panel').textContent.includes('这里是完整的 Feature 详情正文。'));
});

test('State Feature renders its structured state fields in a distinct reader panel', async t => {
  const { dom, flush } = await mountWorkbench(t);
  const title = dom.window.document.querySelector('.state-feature-pane .feature-card__title');
  assert.ok(title);
  await act(async () => { title.click(); await flush(); });
  const details = dom.window.document.querySelector('[data-state-feature-details="true"]');
  assert.ok(details);
  assert.equal(details.querySelectorAll('[data-state-field]').length, 1);
  assert.ok(details.textContent.includes('状态名'));
  assert.ok(details.textContent.includes('readerMode'));
  assert.ok(details.textContent.includes('details | source | tests'));
  assert.ok(details.textContent.includes('details'));
  const fieldButtons = [...details.querySelectorAll('.state-feature-details__field-button')];
  assert.ok(fieldButtons.some(button => button.textContent.includes('写入方')));
  assert.ok(fieldButtons.some(button => button.textContent.includes('生命周期')));
  const writers = fieldButtons.find(button => button.textContent.includes('写入方'));
  await act(async () => { writers.click(); await flush(); });
  assert.ok(details.textContent.includes('阅读器标签按钮'));
  const lifecycle = fieldButtons.find(button => button.textContent.includes('生命周期'));
  await act(async () => { lifecycle.click(); await flush(); });
  assert.ok(details.textContent.includes('挂载时恢复，切换时更新。'));
});

test('project details open the structured version history stored in the snapshot', async t => {
  const { dom, flush } = await mountWorkbench(t);
  const projectDetails = dom.window.document.querySelector('[aria-label="项目详情"]');
  assert.ok(projectDetails);
  const button = projectDetails.querySelector('.workbench-version-history-button');
  assert.ok(button, projectDetails.outerHTML);
  await act(async () => { button.click(); await flush(); });
  const dialog = dom.window.document.querySelector('[role="dialog"]');
  assert.ok(dialog);
  assert.ok(dialog.textContent.includes('alpha-1.8.000'));
  assert.ok(dialog.textContent.includes('Feature 可关联测试用例。'));
});

test('project introduction is rendered beneath the Environment toolbar', async t => {
  const { dom } = await mountWorkbench(t);
  const left = dom.window.document.querySelector('.workbench-left');
  const toolbar = left.querySelector('[aria-label="Environment 项目工具栏"]');
  const summary = left.querySelector('[aria-label="项目详情"]');
  assert.ok(toolbar);
  assert.ok(summary);
  assert.ok(toolbar.compareDocumentPosition(summary) & dom.window.Node.DOCUMENT_POSITION_FOLLOWING);
  assert.ok(summary.textContent.includes('Workspace 项目对外简介。'));
});

test('Environment, Domain and Feature reading regions keep independent vertical scrolling', async t => {
  const { dom, flush } = await mountWorkbench(t);
  const card = [...dom.window.document.querySelectorAll('.feature-card')].find(item => item.textContent.includes('阅读器选择 Feature'));
  await act(async () => { card.querySelector('.feature-card__title').click(); await flush(); });
  const styles = dom.window.getComputedStyle;
  assert.equal(styles(dom.window.document.querySelector('.env-overview-scroll')).overflow, 'auto');
  assert.equal(styles(dom.window.document.querySelector('.env-domain-scroll')).overflow, 'auto');
  assert.equal(styles(dom.window.document.querySelector('.workbench-reading-details')).overflow, 'auto');
});

test('Domain, Aspect and source tree share one continuous polygon frame', async t => {
  const { dom } = await mountWorkbench(t);
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 10)); });
  const frame = dom.window.document.querySelector('svg.domain-aspect-frame polygon');
  assert.ok(frame);
  assert.ok(frame.getAttribute('points').split(' ').length >= 8);
});
