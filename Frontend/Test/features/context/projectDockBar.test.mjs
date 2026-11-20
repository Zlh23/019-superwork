import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ProjectDockBar } from '../../../../Frontend/src/ProjectExplorer/components/ProjectDockBar.tsx';

test('ProjectDockBar exposes project choices and the selected project', () => {
  const html = renderToStaticMarkup(React.createElement(ProjectDockBar, {
    projects: [{ id: 'alpha', name: 'Alpha' }, { id: 'beta', name: 'Beta' }],
    selected: 'beta',
    loading: false,
    onSelect: () => {},
  }));
  assert.match(html, /aria-label="选择项目"/);
  assert.match(html, /aria-haspopup="listbox"/);
  assert.match(html, /<span>Beta<\/span>/);
  assert.doesNotMatch(html, /<option/);
});

test('ProjectDockBar exposes loading and list failures without hiding project choices', () => {
  const html = renderToStaticMarkup(React.createElement(ProjectDockBar, {
    projects: [{ id: 'alpha', name: 'Alpha' }],
    selected: '',
    loading: true,
    listError: '读取项目失败',
    onSelect: () => {},
  }));
  assert.match(html, /aria-busy="true"/);
  assert.match(html, /role="status"/);
  assert.match(html, /role="alert"/);
  assert.match(html, /读取项目失败/);
  assert.match(html, /aria-haspopup="listbox"/);
  assert.match(html, /<span>选择项目<\/span>/);
});
