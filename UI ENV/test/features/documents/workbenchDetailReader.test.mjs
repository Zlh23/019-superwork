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
const compareTag = 'alpha-1.8.000';
const history = {
  agentRules: ['历史 Feature 应按当前测试归属规则人工复核。'],
  entries: [{ version: 'Alpha 1.8', tag: compareTag, title: '测试归属', changes: ['Feature 可关联测试用例。'], agentGuidance: ['补齐测试映射。'] }],
};
const aspectSignature = 'aspect(project: string, action: string, target?: string, path?: string, signature?: string, featureGroups?: FeatureGroup[]): AspectResult';
const aspectMarkdownCurrent = `# ${aspectSignature}\n\n## 输入\n- \`project\` — string，必填，项目目录名\n- \`action\` — string，list/read/search/create/update/delete\n- \`target\` — string，可选，默认 main\n- \`path\` — string，可选；list 用 Environment.Domain，其余用 Environment.Domain.Aspect\n- \`signature\` — string，search 时必填的完整 Interface 签名\n- \`featureGroups\` — FeatureGroup[]，可选\n\n## 输出\nAspectResult（含操作结果与最新 state）\n\n## 描述\n列出、读取、搜索、创建、更新或删除 Aspect 及其 Feature Group/Feature；接口位于固定 Interface Feature Group。`;
const aspectMarkdownPrevious = `# ${aspectSignature}\n\n## 输入\n- \`project\` — string，旧版参数说明\n\n## 输出\n旧版 AspectResult\n\n## 描述\n旧版 Aspect 管理说明。`;

function snapshot(options = {}) {
  const historical = !!options.historical;
  const catalog = !!options.catalog;
  const environments = [{
      name: 'UI ENV', overview: { description: '前端用途。', dependencies: '', communication: '', startup: '' },
      parts: { intro: '前端用途。', domains: [{
        name: 'Documents', intro: '文档阅读。', documents: [{
          aspect: 'Details', path: 'UI ENV.Documents.Details', markdown: '', resolvedImplementationFiles: [],
          reading: { featureGroups: [
            { title: 'State', features: [{ id: 'd8a4e47b-3a0c-4d8e-9b9b-4bf879d9f001', summary: '当前阅读器状态由普通 Feature 详情展示。', descriptionMarkdown: '读取器保留清晰的状态说明。\n\n## 状态定义\n- 状态名：readerMode\n- 状态类型：details | source | tests\n- 初始值：details\n- 持久化方式：URL 参数 reader\n- 写入方：阅读器标签按钮\n- 读取方：工作台阅读器\n- 生命周期：挂载时恢复，切换时更新。' }] },
            { title: 'Feature 阅读', features: [{ id: 'd8a4e47b-3a0c-4d8e-9b9b-4bf879d9f002', summary: '阅读器选择 Feature', descriptionMarkdown: '这里是完整的 Feature 详情正文。' }] },
            { title: 'Interface', features: [{ id: 'd8a4e47b-3a0c-4d8e-9b9b-4bf879d9f003', summary: 'readProject(name: string): ProjectSnapshot', title: '读取项目快照', descriptionMarkdown: '## 输入\n项目名\n\n## 输出\n项目快照\n\n## 描述\n读取项目快照的完整 Interface 说明。' }] },
          ] },
        }], externalInterfaces: [{
          id: 'd8a4e47b-3a0c-4d8e-9b9b-4bf879d9f004', summary: aspectSignature,
          title: '管理 Aspect',
          descriptionMarkdown: historical ? aspectMarkdownPrevious : aspectMarkdownCurrent,
        }],
      }] },
    }];
  if (catalog) {
    for (const environment of environments) {
      for (const domain of environment.parts.domains) {
        domain.intro = '';
        domain.documents = domain.documents.map(document => ({
          ...document,
          markdown: '',
          reading: { featureGroups: document.reading.featureGroups.map(group => ({
            title: group.title,
            features: group.features.map(feature => ({ ...feature, descriptionMarkdown: '' })),
          })) },
        }));
        domain.externalInterfaces = domain.externalInterfaces.map(feature => ({ ...feature, descriptionMarkdown: '' }));
      }
    }
  }
  return {
    version: 'Alpha 1.24.000', projectVersionLabel: historical ? 'Alpha 1.8.000' : 'Alpha 1.24.000', name: '010-my-alpha-workspace',
    summaryMarkdown: 'Workspace 项目对外简介。', versionHistory: history,
    errors: [], warnings: [], sourceOwnership: {}, testOwnership: catalog ? {} : {
      'UI ENV/test/reader.test.mjs': { sha256: 'a'.repeat(64), claims: [{
        owner: { kind: 'feature', aspect: 'UI ENV.Documents.Details', groupTitle: 'Feature 阅读', featureId: 'd8a4e47b-3a0c-4d8e-9b9b-4bf879d9f002' },
        tests: [{ name: 'selected feature stays focused', ranges: [[1, 2]], scenario: '普通 Feature 的测试可见', input: 'feature', expectedOutput: '详情和测试匹配所选 Feature', evidence: '测试认领绑定持久 Feature ID。' }],
      }] },
    },
    ...(historical ? { tag: compareTag } : {}),
    projectDoc: { path: 'README', markdown: 'Workspace 项目对外简介。', headText: 'Workspace 项目对外简介。' },
    environments,
  };
}

async function mountWorkbench(t, options = {}) {
  const withComparison = !!options.withComparison;
  const initialReader = options.initialReader ? `&reader=${options.initialReader}` : '';
  const dom = new JSDOM('<!doctype html><html><head></head><body><div id="root"></div></body></html>', { url: `http://localhost/?project=${projectName}${initialReader}` });
  const eventSources = [];
  class TestEventSource {
    constructor(url) { this.url = String(url); this.listeners = new Map(); eventSources.push(this); }
    addEventListener(type, listener) { this.listeners.set(type, [...(this.listeners.get(type) || []), listener]); }
    close() {}
    emit(type, data) { for (const listener of this.listeners.get(type) || []) listener({ data: JSON.stringify(data) }); }
  }
  const saved = {
    window: globalThis.window, document: globalThis.document, localStorage: globalThis.localStorage,
    fetch: globalThis.fetch, Element: globalThis.Element, HTMLElement: globalThis.HTMLElement,
    MutationObserver: globalThis.MutationObserver, ResizeObserver: globalThis.ResizeObserver,
    Event: globalThis.Event, CustomEvent: globalThis.CustomEvent,
    EventSource: globalThis.EventSource,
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
  globalThis.EventSource = TestEventSource;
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
  globalThis.fetch = async input => {
    const url = new URL(String(input), 'http://localhost/');
    if (url.pathname === '/api/project') return Response.json(snapshot({ catalog: url.searchParams.get('view') === 'catalog' }));
    if (url.pathname === '/api/project/tags') return Response.json({ tags: withComparison ? [compareTag] : [] });
    if (url.pathname === '/api/project/compare') return Response.json(snapshot({ historical: true }));
    return Response.json({ tags: [] });
  };
  const root = createRoot(dom.window.document.getElementById('root'));
  const flush = () => new Promise(resolve => setTimeout(resolve, 0));
  t.after(async () => {
    await act(() => root.unmount());
    dom.window.close();
    Object.assign(globalThis, {
      window: saved.window, document: saved.document, localStorage: saved.localStorage, fetch: saved.fetch,
      Element: saved.Element, HTMLElement: saved.HTMLElement, MutationObserver: saved.MutationObserver,
      Event: saved.Event, CustomEvent: saved.CustomEvent,
      EventSource: saved.EventSource,
      ResizeObserver: saved.ResizeObserver, getComputedStyle: saved.getComputedStyle,
      requestAnimationFrame: saved.requestAnimationFrame, cancelAnimationFrame: saved.cancelAnimationFrame,
      IS_REACT_ACT_ENVIRONMENT: saved.act,
    });
  });
  await act(async () => { root.render(React.createElement(DocumentWorkbench, { initialProjects: [projectName] })); await flush(); });
  await act(async () => { await flush(); });
  if (withComparison) {
    const selector = dom.window.document.querySelector('.version-comparison-tag-select select');
    assert.ok(selector, '历史版本选择器应出现');
    await act(async () => { selector.value = compareTag; selector.dispatchEvent(new dom.window.Event('change', { bubbles: true })); await flush(); });
    await act(async () => { await flush(); await flush(); });
  }
  return { dom, flush, eventSources };
}

test('selecting a Feature or Interface displays its complete details in the reader', async t => {
  const { dom, flush } = await mountWorkbench(t);
  const card = [...dom.window.document.querySelectorAll('.feature-card')].find(item => item.textContent.includes('阅读器选择 Feature'));
  assert.ok(card);
  await act(async () => { card.querySelector('.feature-card__title').click(); await flush(); });
  assert.ok(dom.window.document.querySelector('.workbench-reading-panel').textContent.includes('这里是完整的 Feature 详情正文。'));
  await act(async () => { dom.window.document.querySelector('#workbench-reading-tab-tests').click(); await flush(); });
  const tests = dom.window.document.querySelector('.workbench-reading-panel');
  assert.ok(tests.textContent.includes('普通 Feature 的测试可见'), '测试页应按所选 Feature ID 过滤认领');
  assert.ok(tests.textContent.includes('详情和测试匹配所选 Feature'));
  assert.equal(card.querySelector('.feature-card__body'), null);
  const interfaceCard = dom.window.document.querySelector('.interface-feature-pane .feature-card__title');
  await act(async () => { interfaceCard.click(); await flush(); });
  await act(async () => { dom.window.document.querySelector('#workbench-reading-tab-details').click(); await flush(); });
  const reader = dom.window.document.querySelector('.workbench-reading-panel');
  assert.ok(reader.textContent.includes('readProject(name: string): ProjectSnapshot'));
  assert.ok(reader.textContent.includes('读取项目快照的完整 Interface 说明。'));
  assert.ok(reader.textContent.includes('项目快照'));
  assert.ok(reader.querySelector('[aria-label="输出"]'));
});

test('selecting an external interface focuses the shared Interface details reader', async t => {
  const { dom, flush } = await mountWorkbench(t);
  const externalSection = dom.window.document.querySelector('.domain-external-interfaces');
  assert.ok(externalSection, 'Domain 外部接口组应可见');
  const card = [...externalSection.querySelectorAll('.feature-card')].find(item => item.textContent.includes('管理 Aspect'));
  assert.ok(card);
  const cardText = card.textContent || '';
  assert.match(cardText, /管理 Aspect/);
  assert.ok(card.querySelector('.interface-feature__method')?.textContent === 'aspect', '列表次级注记应为方法名 aspect');
  assert.doesNotMatch(cardText, /输入|输出|项目目录名|AspectResult|列出、读取、搜索/);
  assert.doesNotMatch(cardText, /featureGroups\?: FeatureGroup\[\]/);
  await act(async () => { card.querySelector('.feature-card__title').click(); await flush(); });
  assert.equal(card.getAttribute('data-selected'), 'true');
  assert.equal(card.getAttribute('data-focused'), 'true');
  const reader = dom.window.document.querySelector('.workbench-reading-panel');
  assert.ok(reader);
  const details = reader.querySelector('.interface-feature-details');
  assert.ok(details);
  assert.equal(details.querySelector('h2')?.textContent, '管理 Aspect');
  assert.match(details.querySelector('.interface-feature-details__signature')?.textContent || '', /aspect\(project: string, action: string/);
  const input = reader.querySelector('[aria-label="输入"]');
  const output = reader.querySelector('[aria-label="输出"]');
  const description = reader.querySelector('[aria-label="描述"]');
  assert.ok(input?.textContent.includes('项目目录名'), `输入区应有具体参数说明，实际：${input?.textContent}`);
  assert.ok(output?.textContent.includes('AspectResult'), `输出区应有返回类型，实际：${output?.textContent}`);
  assert.ok(description?.textContent.includes('列出、读取、搜索'), `描述区应有行为说明，实际：${description?.textContent}`);
  assert.doesNotMatch(input?.textContent || '', /（空）/);
  assert.doesNotMatch(output?.textContent || '', /（空）/);
  assert.doesNotMatch(description?.textContent || '', /（空）/);
  const sections = reader.querySelector('.interface-feature-details__sections');
  assert.ok(sections);
  assert.ok(Number.parseFloat(dom.window.getComputedStyle(sections).minHeight) > 0, '输入/输出/描述分区须保留可见最小高度，避免长签名挤没内容');
});

test('version comparison keeps Interface section bodies visible for changed 管理 Aspect details', async t => {
  const { dom, flush } = await mountWorkbench(t, { withComparison: true });
  const externalSection = dom.window.document.querySelector('.domain-external-interfaces');
  assert.ok(externalSection);
  const card = [...externalSection.querySelectorAll('.feature-card')].find(item => item.textContent.includes('管理 Aspect'));
  assert.ok(card);
  await act(async () => { card.querySelector('.feature-card__title').click(); await flush(); });
  const reader = dom.window.document.querySelector('.workbench-reading-panel');
  const details = reader.querySelector('.interface-feature-details');
  assert.ok(details);
  assert.equal(details.querySelectorAll('.versioned-detail--text-diff').length, 3, '三区内容有差异时应各自进入 VersionedTextDetail');
  const input = reader.querySelector('[aria-label="输入"]');
  const output = reader.querySelector('[aria-label="输出"]');
  const description = reader.querySelector('[aria-label="描述"]');
  assert.ok(input?.textContent.includes('项目目录名'), `输入区应有当前正文，实际：${input?.textContent}`);
  assert.ok(input?.textContent.includes('旧版参数说明'), '输入区应同时保留历史正文');
  assert.ok(output?.textContent.includes('AspectResult'), `输出区应有当前正文，实际：${output?.textContent}`);
  assert.ok(description?.textContent.includes('列出、读取、搜索'), `描述区应有当前正文，实际：${description?.textContent}`);
  for (const section of [input, output, description]) {
    const content = section.querySelector('.versioned-detail__content');
    assert.ok(content, '差异分区须渲染 versioned-detail 正文容器');
    const style = dom.window.getComputedStyle(content);
    assert.equal(style.flexGrow, '0', '分区内 diff 正文不得 flex:1 塌成 0 高度，否则只剩三个 section header');
    assert.equal(style.minHeight, 'auto');
    assert.equal(style.overflow, 'visible');
  }
});

test('Workbench reader renders the full selected Feature description', async t => {
  const { dom, flush } = await mountWorkbench(t);
  const title = [...dom.window.document.querySelectorAll('.feature-card__title')].find(item => item.textContent.includes('阅读器选择 Feature'));
  await act(async () => { title.click(); await flush(); });
  assert.equal(dom.window.document.querySelector('#workbench-reading-tab-details').getAttribute('aria-selected'), 'true');
  assert.ok(dom.window.document.querySelector('.workbench-reading-panel').textContent.includes('这里是完整的 Feature 详情正文。'));
});

test('selecting a Feature switches from the persisted tests tab to its details', async t => {
  const { dom, flush } = await mountWorkbench(t, { initialReader: 'tests' });
  assert.equal(dom.window.document.querySelector('#workbench-reading-tab-tests').getAttribute('aria-selected'), 'true');
  const title = [...dom.window.document.querySelectorAll('.feature-card__title')].find(item => item.textContent.includes('阅读器选择 Feature'));
  assert.ok(title);
  await act(async () => { title.click(); await flush(); });
  assert.equal(dom.window.document.querySelector('#workbench-reading-tab-details').getAttribute('aria-selected'), 'true');
  assert.equal(new URL(dom.window.location.href).searchParams.get('reader'), 'details');
  assert.ok(dom.window.document.querySelector('.workbench-reading-panel').textContent.includes('这里是完整的 Feature 详情正文。'));
});

test('project events use the directory identifier when the snapshot name is display text', async t => {
  const { dom, eventSources, flush } = await mountWorkbench(t);
  assert.equal(eventSources.length, 1, '应为已选择项目建立实时事件连接');
  assert.equal(new URL(eventSources[0].url, 'http://localhost').searchParams.get('name'), projectName);
  const feature = [...dom.window.document.querySelectorAll('.feature-card__title')].find(item => item.textContent.includes('阅读器选择 Feature'));
  assert.ok(feature);
  await act(async () => { feature.click(); await flush(); });
  await act(async () => {
    eventSources[0].emit('snapshot', { project: projectName, paths: ['.Alpha_Workspace/project.json'] });
    await new Promise(resolve => setTimeout(resolve, 160));
    await flush();
  });
  assert.ok(dom.window.document.querySelector('.workbench-reading-panel').textContent.includes('这里是完整的 Feature 详情正文。'), '目录快照事件刷新后所选 Feature 详情仍应保留');
});

test('State group Features render their ordinary Markdown details in the reader', async t => {
  const { dom, flush } = await mountWorkbench(t);
  const title = [...dom.window.document.querySelectorAll('.feature-card__title')].find(item => item.textContent.includes('当前阅读器状态由普通 Feature 详情展示。'));
  assert.ok(title);
  await act(async () => { title.click(); await flush(); });
  assert.equal(dom.window.document.querySelector('[data-state-feature-details]'), null);
  assert.match(dom.window.document.querySelector('.workbench-reading-panel')?.textContent || '', /状态定义/);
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
