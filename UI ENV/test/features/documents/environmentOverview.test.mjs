import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createRoot } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import {
  EnvironmentIntro,
  EnvironmentIntroComparison,
  isDocumentedNonRuntimeEnvironment,
  missingRuntimeConfigurationReason,
  missingRuntimeConfigurationWarning,
} from '../../../src/Documents/components/OverviewSectionsView.tsx';
import { EnvironmentPanel } from '../../../src/Documents/components/EnvironmentPanel.tsx';
import { WorkspaceLayoutProvider } from '../../../src/Layout/workspace/WorkspaceLayout.tsx';
import { publishWorkbenchConsoleSnapshot } from '../../../src/shared/environmentRuntime.ts';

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

test('Environment 概览只展示开发流程并保留完整启动说明', () => {
  for (const [index, visible] of [[1, '依赖 Node.js。'], [2, '通过 HTTP 与 MCP 通信。']]) {
    const html = intro(index);
    assert.match(html, new RegExp(`aria-label="${['简介', '依赖', '通信', '开发'][index]}"[^>]*aria-selected="true"`));
    assert.match(html, new RegExp(visible.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  }
  const development = intro(3);
  assert.match(development, /aria-label="Backend ENV 开发阶段"/);
  assert.match(development, /运行 npm run dev/);
  assert.match(development, /启动说明中保留完整的依赖和访问信息/);
  assert.doesNotMatch(development, /aria-label="部署"|构建说明正文|安装说明正文/);
});

test('概览仅展示开发页签并提供开发启动控制', () => {
  const mainProps = {
    projectName: '010-my-alpha-workspace', currentVersionLabel: 'Alpha 1.11.000', overview,
    environmentName: 'Backend ENV', activeTab: 3, onActiveTabChange: () => {}, floatingPreviewCount: 0, onOpenFloatingPreview: () => {},
    execution: {
      devStart: { script: 'cd "$ALPHA_WORKSPACE_ENVIRONMENT_DIR" && npm run dev', scriptHash: 'd'.repeat(64) },
    },
  };
  const development = renderToStaticMarkup(React.createElement(EnvironmentIntro, mainProps));
  assert.match(development, /aria-label="简介"/);
  assert.match(development, /aria-label="依赖"/);
  assert.match(development, /aria-label="通信"/);
  assert.match(development, /aria-label="开发，[^"]+"[^>]*aria-selected="true"/);
  assert.doesNotMatch(development, /role="tab"[^>]*aria-label="部署"/);
  assert.match(development, /aria-label="Backend ENV 开发阶段"/);
  const developmentDom = new JSDOM(development);
  const developmentText = developmentDom.window.document.querySelector('.environment-intro__tab-panel:not([hidden])')?.textContent || '';
  assert.match(developmentText, /cd \"\$ALPHA_WORKSPACE_ENVIRONMENT_DIR\" && npm run dev/);
  assert.match(development, /启动开发/);
  assert.doesNotMatch(development, /DEV 模式/);
  assert.doesNotMatch(development, /aria-label="Backend ENV 部署阶段"/);
  assert.equal(developmentDom.window.document.querySelectorAll('.environment-startup-card').length, 0);
  assert.doesNotMatch(developmentText, /npm run build/);
  assert.doesNotMatch(developmentText, /npm ci/);
  assert.doesNotMatch(developmentText, /npm start/);
});

test('开发启动控件只调用已登记的开发命令', async t => {
  const { dom, root, flush } = installDom(t);
  let request = null;
  dom.window.addEventListener('alpha-workbench-console-request', event => { request = event.detail; });
  await act(async () => { root.render(React.createElement(EnvironmentIntro, {
    projectName: '010-my-alpha-workspace', currentVersionLabel: 'Alpha 1.11.000', overview,
    environmentName: 'Backend ENV', activeTab: 3, onActiveTabChange: () => {}, floatingPreviewCount: 0, onOpenFloatingPreview: () => {},
    execution: { devStart: { script: 'cd "$ALPHA_WORKSPACE_ENVIRONMENT_DIR" && npm run dev', scriptHash: 'd'.repeat(64) } },
  })); await flush(); });
  const startDevelopment = [...dom.window.document.querySelectorAll('button')].find(button => button.textContent === '启动开发');
  assert.ok(startDevelopment && !startDevelopment.disabled);
  await act(async () => { startDevelopment.click(); });
  assert.deepEqual(request, { environmentName: 'Backend ENV', stage: 'start', action: 'run', jobId: undefined, mode: 'dev', scriptHash: 'd'.repeat(64) });
});

test('版本比较保留开发命令与完整启动说明', () => {
  const previous = { description: 'old', dependencies: 'old deps', communication: 'old comm', startup: '## 开发\nold npm run dev' };
  const current = { description: 'new', dependencies: 'new deps', communication: 'new comm', startup: '## 开发\nnew npm run dev\n访问 http://localhost:9664' };
  const html = renderToStaticMarkup(React.createElement(EnvironmentIntroComparison, {
    currentOverview: current, previousOverview: previous, environmentName: 'Backend ENV', currentExists: true,
    activeTab: 3, onActiveTabChange: () => {}, currentVersionLabel: '当前版本', previousVersionLabel: '历史版本',
    floatingPreviewCount: 0, onOpenFloatingPreview: () => {},
  }));
  assert.match(html, /aria-label="开发"[^>]*aria-selected="true"/);
  assert.match(html, /new npm run dev/);
  assert.match(html, /old npm run dev/);
  // VersionedTextDetail markdown-ifies bare URLs into <a href>, so the raw "访问 http://..." span is split.
  assert.match(html, /访问/);
  assert.match(html, /localhost:9664/);
  assert.doesNotMatch(html, /部署|构建|安装/);
});

test('运行状态与开发启动控件显示在开发页签', async t => {
  const { dom, root, flush } = installDom(t);
  function Harness() {
    return React.createElement(EnvironmentIntro, {
      overview,
      environmentName: 'Backend ENV',
      activeTab: 3,
      onActiveTabChange: () => {},
      floatingPreviewCount: 0,
      onOpenFloatingPreview: () => {},
    });
  }
  await act(async () => { root.render(React.createElement(Harness)); await flush(); });
  assert.ok(dom.window.document.querySelector('.environment-startup__status-row'));
  assert.match(dom.window.document.body.innerHTML, /运行 npm run dev/);
});

test('Environment 面板展示当前简介与接口数量', () => {
  const environments = [{
    name: 'Backend ENV', file: 'env.json', overview,
    parts: { overview, domains: [{
      name: 'Gateway', intro: 'Domain 负责文档读取。', documents: [{
        aspect: 'MCP', path: 'Backend ENV.Gateway.MCP', markdown: 'MCP contract',
        reading: { featureGroups: [{ title: 'Interface', features: [
          { summary: 'read()', descriptionMarkdown: 'read interface' },
          { summary: 'write()', descriptionMarkdown: 'write interface' },
          { summary: 'future()', descriptionMarkdown: 'future interface', isFuture: true },
        ] }] },
      }],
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
});

const agentNonRuntimeStartup = `N/A — Agent Environment 不运行独立进程，无监听端口、无前台服务可启停。

Skills 由宿主 Agent 按角色加载。`;

/** Chinese「不适用」must match without relying on a JS word-boundary after CJK. */
const agentNonRuntimeStartupZh = `不适用 — 无可启停进程，不运行独立进程，无监听端口。

Skills 由宿主 Agent 按角色加载。`;

const manualRunnableStartup = `## 开发启动
在 UI ENV 执行 npm run dev（vite），端口 9675。`;

test('无独立进程的 Environment 可用不适用说明', () => {
  assert.equal(isDocumentedNonRuntimeEnvironment(agentNonRuntimeStartup), true);
  assert.equal(isDocumentedNonRuntimeEnvironment(agentNonRuntimeStartupZh), true);
  assert.equal(isDocumentedNonRuntimeEnvironment(phasedStartup), false);
  assert.equal(isDocumentedNonRuntimeEnvironment(manualRunnableStartup), false);
  assert.equal(isDocumentedNonRuntimeEnvironment('N/A — 仅文档，没有独立进程。'), false);
});

test('运行配置警告跳过不适用环境并报告可运行环境缺项', () => {
  assert.equal(missingRuntimeConfigurationWarning('Agent', agentNonRuntimeStartup), null);
  assert.equal(missingRuntimeConfigurationWarning('Agent', agentNonRuntimeStartupZh), null);
  assert.equal(missingRuntimeConfigurationWarning('UI ENV', phasedStartup), null);
  assert.match(missingRuntimeConfigurationWarning('Unregistered Manual ENV', manualRunnableStartup) || '', /未登记工作台运行配置/);
  assert.match(missingRuntimeConfigurationReason(agentNonRuntimeStartup), /不运行独立进程/);
  assert.match(missingRuntimeConfigurationReason(agentNonRuntimeStartupZh), /不运行独立进程/);
  assert.match(missingRuntimeConfigurationReason(manualRunnableStartup), /尚未登记启动命令/);
});

test('无运行进程的 Environment 不显示运行配置警告', () => {
  const html = renderToStaticMarkup(React.createElement(EnvironmentIntro, {
    overview: { ...overview, startup: agentNonRuntimeStartup },
    environmentName: 'Agent',
    activeTab: 3,
    onActiveTabChange: () => {},
    floatingPreviewCount: 0,
    onOpenFloatingPreview: () => {},
    readOnly: false,
  }));
  assert.match(html, /不运行独立进程/);
  assert.doesNotMatch(html, /environment-startup__reason is-warning/);
  assert.doesNotMatch(html, /role="alert"/);
  assert.match(html, /状态未知/);
});

test('可运行环境未登记运行配置时显示警告', () => {
  const html = renderToStaticMarkup(React.createElement(EnvironmentIntro, {
    overview: { ...overview, startup: manualRunnableStartup },
    environmentName: 'Unregistered Manual ENV',
    activeTab: 3,
    onActiveTabChange: () => {},
    floatingPreviewCount: 0,
    onOpenFloatingPreview: () => {},
    readOnly: false,
  }));
  assert.match(html, /environment-startup__reason is-warning/);
  assert.match(html, /role="alert"/);
  assert.match(html, /未登记工作台运行配置/);
});

test('未登记运行配置时显示未知状态而非检查中', () => {
  const html = renderToStaticMarkup(React.createElement(EnvironmentIntro, {
    overview: { ...overview, startup: agentNonRuntimeStartup },
    environmentName: 'Agent',
    activeTab: 3,
    onActiveTabChange: () => {},
    floatingPreviewCount: 0,
    onOpenFloatingPreview: () => {},
  }));
  assert.match(html, /状态未知/);
  assert.doesNotMatch(html, /检查中/);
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

test('Environment 开发服务运行状态与只读执行输出按请求结果更新', async t => {
  const { dom, root, flush } = installDom(t);
  globalThis.fetch = async input => {
    const url = new URL(String(input), 'http://localhost/');
    if (url.pathname === '/api/environment-runtime') {
      return Response.json({ status: 'running', managed: true, canStart: false, canStop: true });
    }
    return Response.json({ status: 'stopped', managed: false, canStart: false, canStop: false });
  };
  await act(async () => {
    root.render(React.createElement(EnvironmentIntro, {
      projectName: '010-my-alpha-workspace', currentVersionLabel: 'Alpha 1.11.000', overview,
      environmentName: 'Backend ENV', activeTab: 3, onActiveTabChange: () => {}, floatingPreviewCount: 0, onOpenFloatingPreview: () => {},
      execution: {
        devStart: { script: 'npm run dev', scriptHash: 'd'.repeat(64) },
      },
    }));
    await flush(); await flush();
  });
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 5)); });
  assert.equal(dom.window.document.querySelector('[role="status"][aria-live="polite"]')?.textContent, '运行中');
  assert.ok(dom.window.document.querySelector('.environment-intro-tabs .environment-startup__light.is-running'));
  assert.match(dom.window.document.body.textContent, /开发服务正在运行/);
  assert.doesNotMatch(dom.window.document.body.textContent, /构建版本匹配|已安装当前版本|DEV 模式/);
  assert.equal(dom.window.document.querySelectorAll('.environment-startup-card').length, 0);
  await act(async () => {
    publishWorkbenchConsoleSnapshot({ environmentName: 'Backend ENV', job: null, error: '只读执行输出错误样例' });
    await flush();
  });
  const consoleError = dom.window.document.querySelector('.environment-startup__execution-error');
  assert.ok(consoleError);
  assert.equal(consoleError.getAttribute('role'), 'alert');
  assert.equal(consoleError.textContent, '只读执行输出错误样例');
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
