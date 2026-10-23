import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act, useState } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createRoot } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import {
  EnvironmentIntro,
  EnvironmentIntroComparison,
  extractStartupPhaseSection,
  isDocumentedNonRuntimeEnvironment,
  missingRuntimeConfigurationReason,
  missingRuntimeConfigurationWarning,
  startupPhaseEmptyMessage,
  startupPhaseMissingMessage,
} from '../../../src/Documents/components/OverviewSectionsView.tsx';
import { EnvironmentPanel } from '../../../src/Documents/components/EnvironmentPanel.tsx';
import { WorkspaceLayoutProvider } from '../../../src/Layout/workspace/WorkspaceLayout.tsx';
import { publishWorkbenchConsoleSnapshot } from '../../../src/shared/environmentRuntime.ts';

const phasedStartup = `## 构建
构建说明正文。

## 安装
安装说明正文。

## 启动
运行 npm run dev。`;

const overview = {
  description: 'Backend 的职责简介。',
  dependencies: '依赖 Node.js。',
  communication: '通过 HTTP 与 MCP 通信。',
  startup: phasedStartup,
};

function intro(activeTab, startupPhase = '启动') {
  return renderToStaticMarkup(React.createElement(EnvironmentIntro, {
    overview,
    environmentName: 'Backend ENV',
    activeTab,
    onActiveTabChange: () => {},
    startupPhase,
    onStartupPhaseChange: () => {},
    floatingPreviewCount: 0,
    onOpenFloatingPreview: () => {},
    readOnly: true,
  }));
}

function installDom(t) {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'http://localhost/' });
  const saved = {
    window: globalThis.window, document: globalThis.document, HTMLElement: globalThis.HTMLElement, CustomEvent: globalThis.CustomEvent,
    fetch: globalThis.fetch, act: globalThis.IS_REACT_ACT_ENVIRONMENT,
  };
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  globalThis.HTMLElement = dom.window.HTMLElement;
  globalThis.CustomEvent = dom.window.CustomEvent;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  globalThis.fetch = async () => Response.json({ status: 'stopped', managed: false, canStart: false, canStop: false });
  const root = createRoot(dom.window.document.getElementById('root'));
  const flush = () => new Promise(resolve => setTimeout(resolve, 0));
  t.after(async () => {
    await act(() => root.unmount());
    dom.window.close();
    Object.assign(globalThis, { window: saved.window, document: saved.document, HTMLElement: saved.HTMLElement, CustomEvent: saved.CustomEvent, fetch: saved.fetch, IS_REACT_ACT_ENVIRONMENT: saved.act });
  });
  return { dom, root, flush };
}

test('Environment overview starts on its introduction tab', () => {
  const html = intro(0);
  assert.match(html, /aria-label="Environment 简介"/);
  assert.match(html, /role="tab"[^>]*aria-label="简介"[^>]*aria-selected="true"/);
  assert.match(html, /Backend 的职责简介。/);
  assert.match(html, /aria-label="依赖"[^>]*aria-selected="false"/);
  assert.ok(html.includes('class="environment-intro__tab-panel" hidden=""'));
  assert.ok(html.includes('<p>依赖 Node.js。</p>'));
});

test('Environment overview tabs read dependencies and communication separately and show all deployment stages', () => {
  for (const [index, visible] of [[1, '依赖 Node.js。'], [2, '通过 HTTP 与 MCP 通信。']]) {
    const html = intro(index, '启动');
    assert.match(html, new RegExp(`aria-label="${['简介', '依赖', '通信', '部署'][index]}"[^>]*aria-selected="true"`));
    assert.match(html, new RegExp(visible.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  }
  const deployment = intro(4, '启动');
  assert.match(deployment, /aria-label="Backend ENV 部署阶段"/);
  assert.match(deployment, /构建说明正文/);
  assert.match(deployment, /安装说明正文/);
  assert.match(deployment, /运行 npm run dev/);
  assert.doesNotMatch(deployment, /aria-label="启动阶段"/);
});

test('Main Environment 当前仅提供开发页签并展示开发启动控制', () => {
  const mainProps = {
    projectName: '010-my-alpha-workspace', target: 'main', currentVersionLabel: 'Alpha 1.10.000', overview,
    environmentName: 'Backend ENV', activeTab: 3, onActiveTabChange: () => {}, startupPhase: '启动',
    onStartupPhaseChange: () => {}, floatingPreviewCount: 0, onOpenFloatingPreview: () => {},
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

test('Main development controls invoke only the registered devStart command mode', async t => {
  const { dom, root, flush } = installDom(t);
  let request = null;
  dom.window.addEventListener('alpha-workbench-console-request', event => { request = event.detail; });
  await act(async () => { root.render(React.createElement(EnvironmentIntro, {
    projectName: '010-my-alpha-workspace', target: 'main', currentVersionLabel: 'Alpha 1.10.000', overview,
    environmentName: 'Backend ENV', activeTab: 3, onActiveTabChange: () => {}, startupPhase: '启动',
    onStartupPhaseChange: () => {}, floatingPreviewCount: 0, onOpenFloatingPreview: () => {},
    execution: { devStart: { script: 'cd "$ALPHA_WORKSPACE_ENVIRONMENT_DIR" && npm run dev', scriptHash: 'd'.repeat(64) } },
  })); await flush(); });
  const startDevelopment = [...dom.window.document.querySelectorAll('button')].find(button => button.textContent === '启动开发');
  assert.ok(startDevelopment && !startDevelopment.disabled);
  await act(async () => { startDevelopment.click(); });
  assert.deepEqual(request, { environmentName: 'Backend ENV', stage: 'start', action: 'run', jobId: undefined, mode: 'dev', scriptHash: 'd'.repeat(64) });
});

test('extractStartupPhaseSection returns only the exact first matching phase body', () => {
  assert.deepEqual(extractStartupPhaseSection(phasedStartup, '构建'), { status: 'present', body: '构建说明正文。' });
  assert.deepEqual(extractStartupPhaseSection(phasedStartup, '安装'), { status: 'present', body: '安装说明正文。' });
  assert.deepEqual(extractStartupPhaseSection(phasedStartup, '启动'), { status: 'present', body: '运行 npm run dev。' });
});

test('extractStartupPhaseSection handles missing empty duplicate and misspelled headings', () => {
  assert.equal(extractStartupPhaseSection('', '构建').status, 'missing');
  assert.equal(extractStartupPhaseSection('## 构建\n\n## 安装\nx\n## 启动\ny', '构建').status, 'empty');
  assert.equal(extractStartupPhaseSection('## 构建步骤\nbody\n## 安装\na\n## 启动\nb', '构建').status, 'missing');
  const duplicate = '## 构建\nfirst\n## 构建\nsecond\n## 安装\ni\n## 启动\ns';
  assert.deepEqual(extractStartupPhaseSection(duplicate, '构建'), { status: 'present', body: 'first' });
});

test('deployment cards show their own stage guidance and missing-stage messages', () => {
  const emptyBuild = `## 构建\n\n## 安装\n安装正文\n## 启动\n启动正文`;
  const htmlBuild = renderToStaticMarkup(React.createElement(EnvironmentIntro, {
    overview: { ...overview, startup: emptyBuild },
    environmentName: 'Backend ENV',
    activeTab: 4,
    onActiveTabChange: () => {},
    startupPhase: '构建',
    onStartupPhaseChange: () => {},
    floatingPreviewCount: 0,
    onOpenFloatingPreview: () => {},
    readOnly: true,
  }));
  assert.match(htmlBuild, new RegExp(startupPhaseEmptyMessage()));
  assert.match(htmlBuild, /安装正文/);
  assert.match(htmlBuild, /启动正文/);

  const htmlMissing = intro(3, '构建');
  // phasedStartup has 构建, switch to a markdown without it
  const htmlNoBuild = renderToStaticMarkup(React.createElement(EnvironmentIntro, {
    overview: { ...overview, startup: '## 安装\ni\n## 启动\ns' },
    environmentName: 'Backend ENV',
    activeTab: 4,
    onActiveTabChange: () => {},
    startupPhase: '构建',
    onStartupPhaseChange: () => {},
    floatingPreviewCount: 0,
    onOpenFloatingPreview: () => {},
    readOnly: true,
  }));
  assert.match(htmlNoBuild, new RegExp(startupPhaseMissingMessage('构建').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.match(htmlNoBuild, /<p>i<\/p>/);
  assert.match(htmlMissing, /构建说明正文/);
});

test('deployment stage cards keep separate content while primary tabs change', async t => {
  const { dom, root, flush } = installDom(t);
  function Harness() {
    const [activeTab, setActiveTab] = useState(4);
    const [startupPhase, setStartupPhase] = useState('安装');
    return React.createElement(EnvironmentIntro, {
      overview,
      environmentName: 'Backend ENV',
      activeTab,
      onActiveTabChange: setActiveTab,
      startupPhase,
      onStartupPhaseChange: setStartupPhase,
      floatingPreviewCount: 0,
      onOpenFloatingPreview: () => {},
      readOnly: true,
    });
  }
  await act(async () => { root.render(React.createElement(Harness)); await flush(); });
  assert.match(dom.window.document.body.innerHTML, /安装说明正文/);
  const introTab = [...dom.window.document.querySelectorAll('[role="tab"]')].find(tab => tab.getAttribute('aria-label') === '简介');
  await act(async () => { introTab.click(); await flush(); });
  const deploymentTab = [...dom.window.document.querySelectorAll('[role="tab"]')].find(tab => tab.getAttribute('aria-label') === '部署');
  await act(async () => { deploymentTab.click(); await flush(); });
  assert.equal(dom.window.document.querySelectorAll('.environment-startup-card').length, 3);
  assert.match(dom.window.document.body.innerHTML, /安装说明正文/);
});

test('deployment stage cards remain available when the Environment selection changes', async t => {
  const { dom, root, flush } = installDom(t);
  function PanelHarness({ envName }) {
    const [startupPhase, setStartupPhase] = useState('构建');
    const [activeTab, setActiveTab] = useState(4);
    const envOverview = envName === 'Backend ENV' ? overview : {
      description: 'UI',
      dependencies: 'deps',
      communication: 'comm',
      startup: '## 构建\nUI构建\n## 安装\nUI安装\n## 启动\nUI启动',
    };
    return React.createElement(EnvironmentIntro, {
      key: envName,
      overview: envOverview,
      environmentName: envName,
      activeTab,
      onActiveTabChange: setActiveTab,
      startupPhase,
      onStartupPhaseChange: setStartupPhase,
      floatingPreviewCount: 0,
      onOpenFloatingPreview: () => {},
      readOnly: true,
    });
  }
  await act(async () => { root.render(React.createElement(PanelHarness, { envName: 'Backend ENV' })); await flush(); });
  assert.match(dom.window.document.body.innerHTML, /构建说明正文/);
  await act(async () => { root.render(React.createElement(PanelHarness, { envName: 'UI ENV' })); await flush(); });
  assert.equal(dom.window.document.querySelectorAll('.environment-startup-card').length, 3);
  assert.match(dom.window.document.body.innerHTML, /UI构建/);
  assert.doesNotMatch(dom.window.document.body.innerHTML, /构建说明正文/);
});

test('comparison mode compares only the selected startup phase bodies', () => {
  const previous = {
    description: 'old',
    dependencies: 'old deps',
    communication: 'old comm',
    startup: `## 构建\nold build\n## 安装\nold install\n## 启动\nold start`,
  };
  const current = {
    description: 'new',
    dependencies: 'new deps',
    communication: 'new comm',
    startup: `## 构建\nnew build\n## 安装\nold install\n## 启动\nnew start`,
  };
  const html = renderToStaticMarkup(React.createElement(EnvironmentIntroComparison, {
    currentOverview: current,
    previousOverview: previous,
    environmentName: 'Backend ENV',
    currentExists: true,
    activeTab: 3,
    onActiveTabChange: () => {},
    startupPhase: '构建',
    onStartupPhaseChange: () => {},
    currentVersionLabel: '当前版本',
    previousVersionLabel: '历史版本',
    floatingPreviewCount: 0,
    onOpenFloatingPreview: () => {},
  }));
  assert.match(html, /aria-label="启动阶段"/);
  assert.match(html, /new build/);
  assert.match(html, /old build/);
  assert.doesNotMatch(html, /new start/);
  assert.doesNotMatch(html, /old start/);
  assert.doesNotMatch(html, /old install/);
});

test('runtime status and execution controls stay in the startup card', async t => {
  const { dom, root, flush } = installDom(t);
  function Harness() {
    const [startupPhase, setStartupPhase] = useState('构建');
    return React.createElement(EnvironmentIntro, {
      overview,
      environmentName: 'Backend ENV',
      activeTab: 4,
      onActiveTabChange: () => {},
      startupPhase,
      onStartupPhaseChange: setStartupPhase,
      floatingPreviewCount: 0,
      onOpenFloatingPreview: () => {},
    });
  }
  await act(async () => { root.render(React.createElement(Harness)); await flush(); });
  assert.ok(dom.window.document.querySelector('.environment-startup__status-row'));
  assert.match(dom.window.document.body.innerHTML, /运行 npm run dev/);
});

test('EnvironmentPanel renders the focused Environment and Domain introduction with its Interface count', () => {
  const environments = [{
    name: 'Backend ENV', scope: 'main', file: 'env.json', overview,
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

const agentNonRuntimeStartup = `## 构建
N/A — Agent Environment 不是可构建/可运行的服务；目录下无 package.json 与构建脚本，仅存放 Skill 文档。

## 安装
N/A — 无独立运行时依赖安装步骤；Skills 随仓库检出即可被宿主 Agent 读取。

## 启动
N/A — 不运行独立进程，无监听端口、无前台服务可启停。

Skills 由宿主 Agent 按角色加载。`;

/** Chinese「不适用」must match without relying on a JS word-boundary after CJK. */
const agentNonRuntimeStartupZh = `## 构建
不适用 — Agent Environment 不是可构建产物；目录下无 package.json 与构建脚本，仅存放 Skill 文档。

## 安装
本阶段不适用。无独立运行时依赖安装步骤；Skills 随仓库检出即可被宿主 Agent 读取。

## 启动
不适用及原因：无可启停进程，不运行独立进程，无监听端口。

Skills 由宿主 Agent 按角色加载。`;

const manualRunnableStartup = `## 构建
在 Color Palette Lab 执行 npm run build。

## 安装
首次依赖安装：npm ci

## 启动
正常启动命令：npm run dev（vite），端口 9675。`;

test('isDocumentedNonRuntimeEnvironment accepts Agent-style N/A phases with no independent process', () => {
  assert.equal(isDocumentedNonRuntimeEnvironment(agentNonRuntimeStartup), true);
  assert.equal(isDocumentedNonRuntimeEnvironment(agentNonRuntimeStartupZh), true);
  assert.equal(isDocumentedNonRuntimeEnvironment(phasedStartup), false);
  assert.equal(isDocumentedNonRuntimeEnvironment(manualRunnableStartup), false);
  assert.equal(isDocumentedNonRuntimeEnvironment('## 构建\nN/A\n## 安装\nN/A\n## 启动\nN/A — 仅文档'), false);
});

test('missingRuntimeConfigurationWarning skips documented non-runtime Environments and keeps runnable gaps', () => {
  assert.equal(missingRuntimeConfigurationWarning('Agent', agentNonRuntimeStartup), null);
  assert.equal(missingRuntimeConfigurationWarning('Agent', agentNonRuntimeStartupZh), null);
  assert.equal(missingRuntimeConfigurationWarning('UI ENV', phasedStartup), null);
  assert.match(missingRuntimeConfigurationWarning('Unregistered Manual ENV', manualRunnableStartup) || '', /未登记工作台运行配置/);
  assert.match(missingRuntimeConfigurationReason(agentNonRuntimeStartup), /不运行独立进程/);
  assert.match(missingRuntimeConfigurationReason(agentNonRuntimeStartupZh), /不运行独立进程/);
  assert.match(missingRuntimeConfigurationReason(manualRunnableStartup), /尚未登记启动命令/);
});

test('non-runtime Environment startup UI does not raise missing-config alert styling', () => {
  const html = renderToStaticMarkup(React.createElement(EnvironmentIntro, {
    overview: { ...overview, startup: agentNonRuntimeStartup },
    environmentName: 'Agent',
    activeTab: 3,
    onActiveTabChange: () => {},
    startupPhase: '启动',
    onStartupPhaseChange: () => {},
    floatingPreviewCount: 0,
    onOpenFloatingPreview: () => {},
    readOnly: false,
  }));
  assert.match(html, /不运行独立进程/);
  assert.doesNotMatch(html, /environment-startup__reason is-warning/);
  assert.doesNotMatch(html, /role="alert"/);
  assert.match(html, /状态未知/);
});

test('runnable Environment without runtime registration keeps missing-config warning alert', () => {
  const html = renderToStaticMarkup(React.createElement(EnvironmentIntro, {
    overview: { ...overview, startup: manualRunnableStartup },
    target: 'main',
    environmentName: 'Unregistered Manual ENV',
    activeTab: 4,
    onActiveTabChange: () => {},
    startupPhase: '启动',
    onStartupPhaseChange: () => {},
    floatingPreviewCount: 0,
    onOpenFloatingPreview: () => {},
    readOnly: false,
  }));
  assert.match(html, /environment-startup__reason is-warning/);
  assert.match(html, /role="alert"/);
  assert.match(html, /未登记工作台运行配置/);
});

test('Environment without runtime registration hydrates status as unknown rather than checking', () => {
  const html = renderToStaticMarkup(React.createElement(EnvironmentIntro, {
    overview: { ...overview, startup: agentNonRuntimeStartup },
    environmentName: 'Agent',
    activeTab: 3,
    onActiveTabChange: () => {},
    startupPhase: '启动',
    onStartupPhaseChange: () => {},
    floatingPreviewCount: 0,
    onOpenFloatingPreview: () => {},
  }));
  assert.match(html, /状态未知/);
  assert.doesNotMatch(html, /检查中/);
});

test('dependency information cards keep independent expanded mapping in memory', async t => {
  const { dom, root, flush } = installDom(t);
  await act(async () => {
    root.render(React.createElement(EnvironmentIntro, {
      overview: { ...overview, dependencies: '## 依赖甲\n甲详情。\n\n## 依赖乙\n乙详情。' },
      environmentName: 'Backend ENV', activeTab: 1, onActiveTabChange: () => {}, startupPhase: '启动',
      onStartupPhaseChange: () => {}, floatingPreviewCount: 0, onOpenFloatingPreview: () => {}, readOnly: true,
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

test('deployment DEV mode selection stays in the current Environment view memory', async t => {
  const { dom, root, flush } = installDom(t);
  globalThis.fetch = async input => {
    const url = new URL(String(input), 'http://localhost/');
    if (url.pathname === '/api/environment-execution') {
      return Response.json({
        buildVersion: { status: 'current', actualVersion: 'Alpha 1.10.000', expectedVersion: 'Alpha 1.10.000', message: '构建版本匹配' },
        installation: { installed: true, installedVersion: 'Alpha 1.10.000', message: '已安装' },
      });
    }
    return Response.json({ status: 'stopped', managed: false, canStart: true, canStop: false });
  };
  await act(async () => {
    root.render(React.createElement(EnvironmentIntro, {
      projectName: 'sample', target: 'demo', currentVersionLabel: 'Alpha 1.10.000', overview,
      environmentName: 'Backend ENV', activeTab: 3, onActiveTabChange: () => {}, startupPhase: '启动',
      onStartupPhaseChange: () => {}, floatingPreviewCount: 0, onOpenFloatingPreview: () => {},
      execution: {
        build: { script: 'npm run build', scriptHash: 'a'.repeat(64) },
        install: { script: 'npm ci', scriptHash: 'b'.repeat(64) },
        start: { script: 'npm start', scriptHash: 'c'.repeat(64) },
        devStart: { script: 'npm run dev', scriptHash: 'd'.repeat(64) },
        versionCheck: { script: 'node version.mjs', scriptHash: 'e'.repeat(64) },
        installDirectory: '.',
      },
    }));
    await flush(); await flush();
  });
  const toggle = dom.window.document.querySelector('.environment-startup__dev-toggle input[type="checkbox"]');
  assert.ok(toggle);
  assert.equal(toggle.checked, false);
  await act(async () => { toggle.click(); await flush(); });
  assert.equal(toggle.checked, true);
  assert.match(dom.window.document.body.textContent, /开发服务器|DEV 模式/);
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
      projectName: '010-my-alpha-workspace', target: 'main', currentVersionLabel: 'Alpha 1.10.000', overview,
      environmentName: 'Backend ENV', activeTab: 3, onActiveTabChange: () => {}, startupPhase: '启动',
      onStartupPhaseChange: () => {}, floatingPreviewCount: 0, onOpenFloatingPreview: () => {},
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
