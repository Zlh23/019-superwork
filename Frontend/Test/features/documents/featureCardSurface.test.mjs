import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { JSDOM } from 'jsdom';
import { DesignDescription } from '../../../../Frontend/src/ProjectExplorer/components/DesignDescription.tsx';

const uiRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../');

test('Feature cards keep a transparent outer surface and theme the title with the Domain accent', () => {
  const html = renderToStaticMarkup(React.createElement(DesignDescription, {
    entities: [{ id: 'reader-behavior', title: 'Reader behavior', sections: [{ title: 'Details', contentMarkdown: 'Details' }] }],
    entityKind: 'feature', collectionTitle: 'Feature',
  }));
  const css = fs.readFileSync(path.join(uiRoot, '../Frontend/src/ProjectExplorer/documents.css'), 'utf8');
  const dom = new JSDOM(`<html><head><style>${css}</style></head><body>${html}</body></html>`);
  const card = dom.window.document.querySelector('.feature-card');
  const title = card.querySelector('.feature-card__title');
  assert.equal(dom.window.getComputedStyle(card).backgroundColor, 'rgba(0, 0, 0, 0)');
  const titleRule = css.match(/\.feature-card__title\s*\{([^}]*)\}/)?.[1] || '';
  assert.ok(title);
  assert.match(titleRule, /background:\s*color-mix\(in srgb, var\(--domain-accent/);
  assert.match(titleRule, /border-left:\s*3px solid var\(--domain-accent/);
});

test('Feature test status badge remains a small red dot without a visible count', () => {
  const html = renderToStaticMarkup(React.createElement(DesignDescription, {
    entities: [{ id: 'reader-behavior', title: 'Reader behavior', sections: [{ title: 'Details', contentMarkdown: 'Details' }] }],
    entityKind: 'feature', collectionTitle: 'Feature',
    testIndicators: new Map([['reader-behavior', { state: 'failed', count: 2, failed: 2, untested: 1 }]]),
  }));
  const css = fs.readFileSync(path.join(uiRoot, '../Frontend/src/ProjectExplorer/documents.css'), 'utf8');
  const dom = new JSDOM(`<html><head><style>${css}</style></head><body>${html}</body></html>`);
  const badge = dom.window.document.querySelector('.feature-card__test-indicator');
  assert.equal(badge.textContent, '');
  assert.equal(badge.getAttribute('aria-label'), '2 项测试失败');
  assert.match(badge.className, /is-failed/);
  assert.equal(dom.window.getComputedStyle(badge).width, '7px');
  assert.equal(dom.window.getComputedStyle(badge).height, '7px');
  assert.match(css, /\.test-status-badge\s*\{[^}]*color:\s*#fff/s);
  assert.match(css, /\.feature-card__title\.has-test-indicator\s*\{[^}]*padding-right:\s*28px/s);
});

test('Prototype marker stays at lower left beside the independent upper-right test status', () => {
  const html = renderToStaticMarkup(React.createElement(DesignDescription, {
    entities: [{ id: 'reader-behavior', title: 'Reader behavior', prototype: '## Verify it', sections: [] }],
    entityKind: 'feature', collectionTitle: 'Feature',
    testIndicators: new Map([['reader-behavior', { state: 'failed', count: 1, failed: 1, untested: 0 }]]),
  }));
  const dom = new JSDOM(html);
  assert.equal(dom.window.document.querySelector('.feature-card__prototype-marker')?.getAttribute('aria-label'), '有原型说明');
  assert.ok(dom.window.document.querySelector('.feature-card__test-indicator.is-failed'));
  assert.match(fs.readFileSync(path.join(uiRoot, '../Frontend/src/ProjectExplorer/documents.css'), 'utf8'), /\.feature-card__prototype-marker\s*\{[^}]*bottom:[^}]*left:/u);
});
