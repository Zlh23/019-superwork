import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { SourceDiff } from '../../../src/Documents/components/SourceDiff.tsx';
import { focusToken } from '../../../src/Context/focusToken.ts';

const path = 'UI ENV/src/Documents/reader.ts';
const aspect = 'UI ENV.Documents.Sources';
const owner = { kind: 'feature', aspect, groupTitle: '源码阅读', featureSummary: '选中 Feature 或接口会定位并框选其源码段。' };
const patch = [
  '--- a/UI ENV/src/Documents/reader.ts',
  '+++ b/UI ENV/src/Documents/reader.ts',
  '@@ -1,2 +1,2 @@',
  ' const before = 0;',
  '-const oldValue = 1;',
  '+const newValue = 2;',
].join('\n');

function renderSource({ selectedOwner = owner, targetSourceLine = 2, ranges = [[2, 2]], hashMatches = false, changedRanges, segmentHashesKnown } = {}) {
  return renderToStaticMarkup(React.createElement(SourceDiff, {
    view: 'selected',
    project: 'sample',
    tag: 'alpha-1.8.000',
    aspect,
    aspectPath: aspect,
    selectedFileId: focusToken('s', path),
    currentSourceFiles: [path],
    previousSourceFiles: [path],
    currentFileStats: [{ path, lineCount: 2, ranges, hashMatches, ...(changedRanges ? { changedRanges } : {}), ...(segmentHashesKnown !== undefined ? { segmentHashesKnown } : {}) }],
    previousFileStats: [{ path, lineCount: 2, ranges }],
    sourceClaims: [{ owner, ranges }],
    selectedOwner,
    targetSourceLine,
    aspectDisplay: { [aspect]: { domain: 'Documents', aspect: 'Sources', color: '#12ab34', aspectColor: '#9876ab' } },
    state: {
      files: [{ path, status: 'modified', patch, addedLines: 1, removedLines: 1, lineCount: 2 }],
      aspectStatus: 'modified', addedLines: 1, removedLines: 1, error: '', loading: false,
    },
  }));
}

test('source ownership ranges use inclusive endpoints and stale hashes are visible', () => {
  const html = renderSource({ ranges: [[2, 2]], hashMatches: false });
  assert.ok(html.includes('data-source-line="2"'));
  assert.ok(html.includes('source-diff-line__ownership is-claimed is-stale'));
  assert.ok(html.includes('data-source-line="1"'));
  assert.equal(html.split('source-diff-line__ownership is-claimed').length - 1, 2);
  assert.equal(html.split('source-diff-line__ownership is-claimed is-stale').length - 1, 1);
});

test('segment hash drift marks only the changed source range stale', () => {
  const html = renderSource({ ranges: [[1, 2]], hashMatches: false, changedRanges: [[2, 2]], segmentHashesKnown: true });
  const lineOne = html.match(/<span class="source-diff-line[^>]*"[^>]*data-source-line="1"[\s\S]*?<\/span>/)?.[0] || '';
  assert.ok(lineOne.includes('source-diff-line__ownership is-claimed'));
  assert.ok(!lineOne.includes('is-stale'));
  assert.equal(html.split('source-diff-line__ownership is-claimed is-stale').length - 1, 1);
});

test('source rows receive separate Domain and Aspect colors from their Feature owner', () => {
  const html = renderSource();
  assert.ok(html.includes('--domain-accent:#12ab34'));
  assert.ok(html.includes('--aspect-accent:#9876ab'));
  assert.ok(html.includes('source-diff-line__ownership-domain'));
  assert.ok(html.includes('source-diff-line__ownership-aspect'));
});

test('selected Feature ownership marks and targets its associated source range', () => {
  const html = renderSource({ selectedOwner: owner, targetSourceLine: 2, ranges: [[2, 2]], hashMatches: true });
  assert.ok(html.includes('source-diff-line is-added is-interface-target is-owner-selected is-owner-range-start is-owner-range-end'));
});
