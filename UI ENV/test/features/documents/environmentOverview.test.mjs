import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createRoot } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import {
  EnvironmentIntro,
  EnvironmentIntroComparison,
} from '../../../src/Documents/components/OverviewSectionsView.tsx';
import { EnvironmentPanel } from '../../../src/Documents/components/EnvironmentPanel.tsx';
import { WorkspaceLayoutProvider } from '../../../src/Layout/workspace/WorkspaceLayout.tsx';

const phasedStartup = `## 开发
运行 npm run dev。

启动说明中保留完整的依赖和访问信息。`;

const overview = {
  description: 'Backend 的职责简介。',
  dependencies: '依赖 Node.js。',
  communication: '通过 HTTP 与 MCP 通信。',
  startup: phasedStartup,
};

function intro(activeTab) {
  return renderToStaticMarkup(React.createElement(EnvironmentIntro, {
    overview,
    environmentName: 'Backend ENV',
    activeTab,
    onActiveTabChange: () => {},
    floatingPreviewCount: 0,
    onOpenFloatingPreview: () => {},
    readOnly: true,
  }));
}

function installDom(t) {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'http://localhost/' });
  const saved = {
    window: globalThis.window, document: globalThis.document, HTMLElement: globalThis.HTMLElement, CustomEvent: globalThis.CustomEvent,
    ResizeObserver: globalThis.ResizeObserver, fetch: globalThis.fetch, act: globalThis.IS_REACT_ACT_ENVIRONMENT,
  };
  class ResizeObserverStub {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  globalThis.HTMLElement = dom.window.HTMLElement;
  globalThis.CustomEvent = dom.window.CustomEvent;
  globalThis.ResizeObserver = ResizeObserverStub;
  dom.window.ResizeObserver = ResizeObserverStub;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  globalThis.fetch = async () => Response.json({ status: 'stopped', managed: false, canStart: false, canStop: false });
  const root = createRoot(dom.window.document.getElementById('root'));
  const flush = () => new Promise(resolve => setTimeout(resolve, 0));
  t.after(async () => {
    await act(() => root.unmount());
    dom.window.close();
    Object.assign(globalThis, {
      window: saved.window, document: saved.document, HTMLElement: saved.HTMLElement, CustomEvent: saved.CustomEvent,
      ResizeObserver: saved.ResizeObserver, fetch: saved.fetch, IS_REACT_ACT_ENVIRONMENT: saved.act,
    });
  });
  return { dom, root, flush };
}

test('Environment 概览默认选择简介页签', () => {
  const html = intro(0);
  assert.match(html, /aria-label="Environment 简介"/);
  assert.match(html, /role="tab"[^>]*aria-label="简介"[^>]*aria-selected="true"/);
  assert.match(html, /Backend 的职责简介。/);
  assert.match(html, /aria-label="依赖"[^>]*aria-selected="false"/);
  assert.ok(html.includes('class="environment-intro__tab-panel" hidden=""'));
  assert.ok(html.includes('<p>依赖 Node.js。</p>'));
});

test('Environment 概览保留启动说明并使用启动页签', () => {
  for (const [index, visible] of [[1, '依赖 Node.js。'], [2, '通过 HTTP 与 MCP 通信。']]) {
    const html = intro(index);
    assert.match(html, new RegExp(`aria-label="${['简介', '依赖', '通信', '启动'][index]}"[^>]*aria-selected="true"`));
    assert.match(html, new RegExp(visible.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  }
  const development = intro(3);
  assert.match(development, /aria-label="Environment 启动说明"/);
  assert.match(development, /运行 npm run dev/);
  assert.match(development, /启动说明中保留完整的依赖和访问信息/);
  assert.doesNotMatch(development, /启动开发|停止开发|运行中|状态未知|端口/);
});

test('Environment 启动页只展示说明，不读取已登记启动命令', () => {
  const mainProps = {
    projectName: '010-my-alpha-workspace', currentVersionLabel: 'Alpha 1.20.000', overview,
    environmentName: 'Backend ENV', activeTab: 3, onActiveTabChange: () => {}, floatingPreviewCount: 0, onOpenFloatingPreview: () => {},
  };
  const development = renderToStaticMarkup(React.createElement(EnvironmentIntro, mainProps));
  assert.match(development, /aria-label="简介"/);
  assert.match(development, /aria-label="依赖"/);
  assert.match(development, /aria-label="通信"/);
  assert.match(development, /aria-label="启动"[^>]*aria-selected="true"/);
  assert.doesNotMatch(development, /role="tab"[^>]*aria-label="部署"/);
  assert.match(development, /aria-label="Environment 启动说明"/);
  const developmentDom = new JSDOM(development);
  const developmentText = developmentDom.window.document.querySelector('.environment-intro__tab-panel:not([hidden])')?.textContent || '';
  assert.match(developmentText, /运行 npm run dev/);
  assert.doesNotMatch(development, /启动开发|停止开发|environment-startup__light|role="status"|端口/);
  assert.doesNotMatch(development, /DEV 模式/);
  assert.doesNotMatch(development, /aria-label="Backend ENV 部署阶段"/);
  assert.equal(developmentDom.window.document.querySelectorAll('.environment-startup-card').length, 0);
});

test('切换到启动页签不轮询 Environment 状态或运行命令', async t => {
  const { dom, root, flush } = installDom(t);
  let fetchCount = 0;
  globalThis.fetch = async () => { fetchCount += 1; return Response.json({ status: 'running' }); };
  await act(async () => { root.render(React.createElement(EnvironmentIntro, {
    projectName: '010-my-alpha-workspace', currentVersionLabel: 'Alpha 1.20.000', overview,
    environmentName: 'Backend ENV', activeTab: 3, onActiveTabChange: () => {}, floatingPreviewCount: 0, onOpenFloatingPreview: () => {},
  })); await flush(); });
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 10)); });
  assert.equal(fetchCount, 0);
  assert.equal(dom.window.document.querySelector('[role="status"]'), null);
  assert.equal(dom.window.document.querySelector('[role="alert"]'), null);
  assert.equal([...dom.window.document.querySelectorAll('button')].some(button => /启动开发|停止开发/.test(button.textContent || '')), false);
});

test('版本比较只展示两版启动说明', () => {
  const previous = { description: 'old', dependencies: 'old deps', communication: 'old comm', startup: '## 开发\nold npm run dev' };
  const current = { description: 'new', dependencies: 'new deps', communication: 'new comm', startup: '## 开发\nnew npm run dev\n访问 http://localhost:9664' };
  const html = renderToStaticMarkup(React.createElement(EnvironmentIntroComparison, {
    currentOverview: current, previousOverview: previous, environmentName: 'Backend ENV', currentExists: true,
    activeTab: 3, onActiveTabChange: () => {}, currentVersionLabel: '当前版本', previousVersionLabel: '历史版本',
    floatingPreviewCount: 0, onOpenFloatingPreview: () => {},
  }));
  assert.match(html, /aria-label="启动"[^>]*aria-selected="true"/);
  assert.match(html, /new npm run dev/);
  assert.match(html, /old npm run dev/);
  // VersionedTextDetail markdown-ifies bare URLs into <a href>, so the raw "访问 http://..." span is split.
  assert.match(html, /访问/);
  assert.match(html, /localhost:9664/);
  assert.doesNotMatch(html, /开发命令|启动开发|停止开发|运行状态/);
});

test('Environment 面板展示当前简介与接口数量', () => {
  const environments = [{
    name: 'Backend ENV', file: 'env.json', overview,
    parts: { overview, domains: [{
      name: 'Gateway', intro: 'Domain 负责文档读取。', documents: [
        {
          aspect: 'MCP', path: 'Backend ENV.Gateway.MCP', markdown: 'MCP contract',
          reading: { featureGroups: [{ title: 'Interface', features: [
            { summary: 'read()', descriptionMarkdown: 'read interface' },
            { summary: 'write()', descriptionMarkdown: 'write interface' },
            { summary: 'future()', descriptionMarkdown: 'future interface', isFuture: true },
          ] }] },
        },
        {
          aspect: 'Domain', path: 'Backend ENV.Gateway.Domain', isDomainAspect: true, markdown: 'external',
          reading: { featureGroups: [{ title: '外部接口', features: [{ summary: 'GET /v1/items', title: '查询条目', descriptionMarkdown: '查询并返回条目。' }] }] },
        },
      ],
    }] },
  }];
  const panel = React.createElement(EnvironmentPanel, {
    environments,
    view: { activeName: 'Backend ENV', sectionId: 'Gateway', ifaceSig: '', designTab: '' },
    onDocsFocus: () => {},
    floatingPreviewCounts: {},
    onOpenFloatingPreview: () => {},
  });
  const html = renderToStaticMarkup(React.createElement(WorkspaceLayoutProvider, null, panel));
  assert.ok(html.includes('aria-label="Domain 简介"'));
  assert.ok(html.includes('Domain 负责文档读取。'));
  assert.ok(html.includes('aria-label="2 个 Interface"'));
  assert.ok(html.includes('aria-label="外部接口"'));
  assert.ok(html.includes('GET /v1/items'));
  assert.ok(html.includes('查询条目'));
});

test('依赖信息卡片分别保存展开状态', async t => {
  const { dom, root, flush } = installDom(t);
  await act(async () => {
    root.render(React.createElement(EnvironmentIntro, {
      overview: { ...overview, dependencies: '## 依赖甲\n甲详情。\n\n## 依赖乙\n乙详情。' },
      environmentName: 'Backend ENV', activeTab: 1, onActiveTabChange: () => {}, floatingPreviewCount: 0, onOpenFloatingPreview: () => {}, readOnly: true,
    }));
    await flush();
  });
  const toggles = [...dom.window.document.querySelectorAll('.workspace-info-card__toggle')];
  assert.ok(toggles.length >= 2);
  assert.equal(toggles[0].getAttribute('aria-expanded'), 'false');
  await act(async () => { toggles[0].click(); await flush(); });
  assert.equal(toggles[0].getAttribute('aria-expanded'), 'true');
  assert.equal(toggles[1].getAttribute('aria-expanded'), 'false');
  await act(async () => { toggles[1].click(); await flush(); });
  assert.equal(toggles[0].getAttribute('aria-expanded'), 'true');
  assert.equal(toggles[1].getAttribute('aria-expanded'), 'true');
});

test('Environment 面板切换简介和依赖页签', async t => {
  const { dom, root, flush } = installDom(t);
  const environments = [{
    name: 'Backend ENV',
    file: 'env.json',
    overview: { ...overview, description: '后端服务简介。', dependencies: '运行时依赖 Node.js。' },
    parts: { overview, domains: [] },
  }];
  const panel = React.createElement(EnvironmentPanel, {
    environments,
    view: { activeName: 'Backend ENV', sectionId: '', ifaceSig: '', designTab: '' },
    onDocsFocus: () => {},
    floatingPreviewCounts: {},
    onOpenFloatingPreview: () => {},
  });
  await act(async () => {
    root.render(React.createElement(WorkspaceLayoutProvider, null, panel));
    await flush();
  });
  const intro = dom.window.document.querySelector('[role="tab"][aria-label="简介"]');
  const dependencies = dom.window.document.querySelector('[role="tab"][aria-label="依赖"]');
  assert.equal(intro.getAttribute('aria-selected'), 'true');
  await act(async () => { dependencies.click(); await flush(); });
  assert.equal(intro.getAttribute('aria-selected'), 'false');
  assert.equal(dependencies.getAttribute('aria-selected'), 'true');
});
