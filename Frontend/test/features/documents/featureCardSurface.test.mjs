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
