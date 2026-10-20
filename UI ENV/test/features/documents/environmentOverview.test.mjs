import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { EnvironmentIntro } from '../../../src/Documents/components/OverviewSectionsView.tsx';
import { EnvironmentPanel } from '../../../src/Documents/components/EnvironmentPanel.tsx';
import { WorkspaceLayoutProvider } from '../../../src/Layout/workspace/WorkspaceLayout.tsx';

const overview = {
  description: 'Backend 的职责简介。',
  dependencies: '依赖 Node.js。',
  communication: '通过 HTTP 与 MCP 通信。',
  startup: '运行 npm run dev。',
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

test('Environment overview starts on its introduction tab', () => {
  const html = intro(0);
  assert.match(html, /aria-label="Environment 简介"/);
  assert.match(html, /role="tab"[^>]*aria-label="简介"[^>]*aria-selected="true"/);
  assert.match(html, /Backend 的职责简介。/);
  assert.match(html, /aria-label="依赖"[^>]*aria-selected="false"/);
  assert.ok(html.includes('class="environment-intro__tab-panel" hidden=""'));
  assert.ok(html.includes('<p>依赖 Node.js。</p>'));
});

test('Environment overview tabs read dependencies, communication and startup independently', () => {
  for (const [index, visible] of [[1, '依赖 Node.js。'], [2, '通过 HTTP 与 MCP 通信。'], [3, '运行 npm run dev。']]) {
    const html = intro(index);
    assert.match(html, new RegExp(`aria-label="${['简介', '依赖', '通信', '启动'][index]}"[^>]*aria-selected="true"`));
    assert.match(html, new RegExp(visible.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    const other = [overview.description, overview.dependencies, overview.communication, overview.startup].filter(value => value !== visible);
    for (const text of other) assert.match(html, new RegExp(`hidden[^>]*>[\\s\\S]*?${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
  }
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
