import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MarkdownView } from '../../../../Frontend/src/ProjectExplorer/components/MarkdownView.tsx';
import { highlightSource, languageForPath } from '../../../../Frontend/src/ProjectExplorer/components/CodeHighlight.tsx';

test('MarkdownView renders headings, lists and GitHub-style tables as document structure', () => {
  const html = renderToStaticMarkup(React.createElement(MarkdownView, {
    markdown: '# Overview\n\n- one\n- two\n\n| name | value |\n| --- | --- |\n| alpha | 1 |',
  }));
  assert.match(html, /<h1>Overview<\/h1>/);
  assert.match(html, /<ul>/);
  assert.match(html, /<li>one<\/li>/);
  assert.match(html, /class="md-table-wrap"/);
  assert.match(html, /<td>alpha<\/td>/);
});

test('source highlighting selects a language from the file suffix and preserves logical lines', async () => {
  assert.equal(languageForPath('Backend ENV/src/Rules/validate.ts'), 'typescript');
  assert.equal(languageForPath('Backend ENV/src/Rules/validate.cjs'), 'javascript');
  const lines = await highlightSource('const value = 1;\nreturn value;', 'validate.ts');
  assert.equal(lines.length, 2);
  assert.equal(lines.map(line => line.map(token => token.text).join('')).join('\n'), 'const value = 1;\nreturn value;');
  assert.ok(lines.flat().some(token => token.color), 'known source suffixes receive syntax colors');
});

test('unknown source suffix falls back to uncolored text without changing line count', async () => {
  const lines = await highlightSource('alpha\nbeta', 'notes.unknown');
  assert.equal(lines.length, 2);
  assert.deepEqual(lines.map(line => line.map(token => token.text).join('')), ['alpha', 'beta']);
  assert.ok(lines.flat().every(token => token.color === undefined));
});

test('highlightSource returns line token arrays for a source document', async () => {
  const lines = await highlightSource('export const answer = 42;', 'answer.ts');
  assert.equal(lines.length, 1);
  assert.equal(lines[0].map(token => token.text).join(''), 'export const answer = 42;');
  assert.ok(lines[0].some(token => token.color));
});
