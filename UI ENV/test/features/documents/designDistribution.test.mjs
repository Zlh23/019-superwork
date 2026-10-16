import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  DesignDistribution,
  aspectDistributionGroups,
  environmentDistributionGroups,
  projectDistributionGroups,
  fileSuffix,
  computeItems,
  computeDistributionGeometry,
  resolveTabNavigation,
} from '../../../src/Documents/components/DomainDesignDistribution.tsx';

const existingPath1 = 'UI ENV/src/DomainA/components/A.tsx';
const existingPath2 = 'UI ENV/src/DomainB/components/B.py';
const existingPath3 = 'UI ENV/src/DomainA/components/C.txt';
const pendingPath = 'UI ENV/src/DomainA/components/Pending.tsx';

const documentA = {
  id: 'doc-a.md',
  title: '设计 A',
  path: '_UI-ENV/DomainA/doc-a.md',
  markdown: '',
  implementedInterfaces: [],
  implementationFiles: [pendingPath, existingPath1],
  implementationSkills: [],
  resolvedImplementationFiles: [existingPath1],
  resolvedImplementationFileStats: [{ path: existingPath1, lineCount: 100 }],
  sourceClaims: [
    { path: pendingPath, kind: 'file', status: 'pending', lineCount: null },
    { path: existingPath1, kind: 'file', status: 'existing', lineCount: 100 },
  ],
  sourceChanges: [],
};

const documentB = {
  id: 'doc-b.md',
  title: '设计 B',
  path: '_UI-ENV/DomainB/doc-b.md',
  markdown: '',
  implementedInterfaces: [],
  implementationFiles: [existingPath2, existingPath3],
  implementationSkills: [],
  resolvedImplementationFiles: [existingPath2, existingPath3],
  resolvedImplementationFileStats: [
    { path: existingPath2, lineCount: 50 },
    { path: existingPath3, lineCount: 10 },
  ],
  sourceClaims: [
    { path: existingPath2, kind: 'file', status: 'existing', lineCount: 50 },
    { path: existingPath3, kind: 'file', status: 'existing', lineCount: 10 },
  ],
  sourceChanges: [],
};

const domain = { name: 'Annotations', intro: '', interfaces: [], documents: [documentA, documentB] };

test('pending source claim remains visible separately from a real zero-line file', () => {
  const groups = aspectDistributionGroups(domain);
  assert.equal(groups[0].stats.length, 1);
  assert.equal(groups[0].stats[0].lineCount, 100);
  assert.deepEqual(groups[0].pendingPaths, [pendingPath]);
  const html = renderToStaticMarkup(
    React.createElement(DesignDistribution, { groups, activeId: documentA.id, onChange() {}, label: 'Aspect' })
  );
  assert.match(html, /pending · 1/);
  assert.match(html, /1 已存在 · 1 pending/);
  assert.match(html, /source-implementation-progress__pending/);
  assert.match(html, /100 行/);
});

test('an all-pending design has a dashed progress segment and stays navigable', () => {
  const allPending = {
    ...domain,
    documents: [
      {
        ...documentA,
        resolvedImplementationFiles: [],
        resolvedImplementationFileStats: [],
        sourceClaims: [documentA.sourceClaims[0]],
      },
    ],
  };
  const groups = aspectDistributionGroups(allPending);
  const html = renderToStaticMarkup(
    React.createElement(DesignDistribution, { groups, activeId: documentA.id, onChange() {}, label: 'Aspect' })
  );
  assert.match(html, /0 已存在 · 1 pending/);
  assert.match(html, /role="tab"/);
  assert.match(html, /source-implementation-progress__pending/);
  assert.doesNotMatch(html, /source-implementation-progress__existing/);
});

test('Domain and Environment aggregation carry pending plans without adding fake line counts', () => {
  const envGroups = environmentDistributionGroups([domain]);
  assert.deepEqual(envGroups[0].pendingPaths, [pendingPath]);
  const projectGroups = projectDistributionGroups([{ name: 'UI ENV', parts: { domains: [domain] } }]);
  assert.deepEqual(projectGroups[0].pendingPaths, [pendingPath]);
  assert.equal(projectGroups[0].stats.reduce((sum, row) => sum + row.lineCount, 0), 160);
});

test('path de-duplication removes duplicate resolved stats', () => {
  const duplicateDoc = {
    ...documentA,
    resolvedImplementationFileStats: [
      { path: existingPath1, lineCount: 100 },
      { path: existingPath1, lineCount: 100 },
    ],
  };
  const groups = aspectDistributionGroups({
    ...domain,
    documents: [duplicateDoc],
  });
  assert.equal(groups[0].stats.length, 1);
  const html = renderToStaticMarkup(
    React.createElement(DesignDistribution, { groups, activeId: documentA.id, onChange() {}, label: 'Aspect' })
  );
  assert.match(html, /100 行/);
  assert.doesNotMatch(html, /200 行/);
});

test('active item is highlighted with full opacity, others are dimmed', () => {
  const groups = aspectDistributionGroups(domain);
  const html = renderToStaticMarkup(
    React.createElement(DesignDistribution, { groups, activeId: documentA.id, onChange() {}, label: 'Aspect' })
  );
  assert.match(html, /opacity="1"/);
  assert.match(html, /opacity="0\.35"/);
});

test('suffix filter buttons are rendered for all file types', () => {
  const groups = aspectDistributionGroups(domain);
  const html = renderToStaticMarkup(
    React.createElement(DesignDistribution, { groups, activeId: documentA.id, onChange() {}, label: 'Aspect' })
  );
  assert.match(html, /aria-pressed="true"/);
  assert.match(html, />\.(tsx|py|txt)</);
});

test('tablist structure is correctly formed', () => {
  const groups = aspectDistributionGroups(domain);
  const html = renderToStaticMarkup(
    React.createElement(DesignDistribution, { groups, activeId: documentA.id, onChange() {}, label: 'Aspect' })
  );
  assert.match(html, /role="tablist"/);
  assert.match(html, /aria-orientation="horizontal"/);
});

test('SVG chart renders with correct viewBox and geometricPrecision', () => {
  const groups = aspectDistributionGroups(domain);
  const html = renderToStaticMarkup(
    React.createElement(DesignDistribution, { groups, activeId: documentA.id, onChange() {}, label: 'Aspect' })
  );
  assert.match(html, /viewBox="0 0 160 160"/);
  assert.match(html, /shape-rendering="geometricPrecision"/);
});

test('plan badge is shown for documents with pending source changes', () => {
  const docWithChanges = {
    ...documentA,
    sourceChanges: [
      {
        id: 'move-1',
        action: 'move',
        status: 'pending',
        path: 'old/path.tsx',
        target: 'new/path.tsx',
        targetDesign: 'doc-a.md',
        reason: 'refactor',
      },
    ],
  };
  const groups = aspectDistributionGroups({
    ...domain,
    documents: [docWithChanges],
  });
  const html = renderToStaticMarkup(
    React.createElement(DesignDistribution, { groups, activeId: docWithChanges.id, onChange() {}, label: 'Aspect' })
  );
  assert.match(html, /distribution-plan-badge/);
  assert.match(html, /包含待执行的源码变更/);
});

test('zero totals render empty circle, not fabricated proportions', () => {
  const emptyDomain = { name: 'Empty', intro: '', interfaces: [], documents: [] };
  const groups = aspectDistributionGroups(emptyDomain);
  const html = renderToStaticMarkup(
    React.createElement(DesignDistribution, { groups, activeId: 'none', onChange() {}, label: 'Aspect' })
  );
  assert.match(html, /暂无分布/);
});

test('environment and project level aggregation deduplicates paths', () => {
  const env1 = {
    name: 'UI ENV',
    parts: { domains: [{ name: 'A', documents: [documentA] }] },
  };
  const env2 = {
    name: 'Backend ENV',
    parts: { domains: [{ name: 'B', documents: [documentB] }] },
  };
  const projectGroups = projectDistributionGroups([env1, env2]);
  assert.equal(projectGroups[0].stats.length, 1);
  assert.equal(projectGroups[1].stats.length, 2);
});

// Pure helper tests (no SSR)

test('fileSuffix extracts lowercase extension or "无后缀"', () => {
  assert.equal(fileSuffix('path/to/File.TSX'), '.tsx');
  assert.equal(fileSuffix('README'), '无后缀');
  assert.equal(fileSuffix('dir/UPPER.CPP'), '.cpp');
});

test('computeItems filters line/file/pending counts by suffix selection', () => {
  const groups = aspectDistributionGroups(domain);
  const allSelected = new Set(['.tsx', '.py', '.txt']);
  const allItems = computeItems(groups, allSelected);
  assert.equal(allItems[0].lineCount, 100);
  assert.equal(allItems[0].fileCount, 1);
  assert.equal(allItems[0].pendingCount, 1);
  assert.equal(allItems[1].lineCount, 60);
  assert.equal(allItems[1].fileCount, 2);

  // Deselect .tsx -> docA loses its file and pending, docB unaffected
  const noTsx = new Set(['.py', '.txt']);
  const tsxFiltered = computeItems(groups, noTsx);
  assert.equal(tsxFiltered[0].lineCount, 0);
  assert.equal(tsxFiltered[0].fileCount, 0);
  assert.equal(tsxFiltered[0].pendingCount, 0);
  assert.equal(tsxFiltered[1].lineCount, 60);
  assert.equal(tsxFiltered[1].fileCount, 2);

  // Re-select .tsx restores original counts
  const restored = computeItems(groups, allSelected);
  assert.equal(restored[0].lineCount, 100);
  assert.equal(restored[0].fileCount, 1);
  assert.equal(restored[0].pendingCount, 1);
});

test('computeDistributionGeometry: line sector angles sum to 360 by line-count share', () => {
  const groups = aspectDistributionGroups(domain);
  const items = computeItems(groups, new Set(['.tsx', '.py', '.txt']));
  const arcs = computeDistributionGeometry(items);
  const sectorSum = arcs.reduce((sum, arc) => sum + arc.sectorSpan, 0);
  assert.ok(Math.abs(sectorSum - 360) < 0.001, `sector angles must sum to 360, got ${sectorSum}`);
  // Proportions: docA 100/160, docB 60/160
  assert.ok(Math.abs(arcs[0].sectorSpan - (100 / 160) * 360) < 0.001);
  assert.ok(Math.abs(arcs[1].sectorSpan - (60 / 160) * 360) < 0.001);
});

test('computeDistributionGeometry: outer arc spans follow file-count share without shortening', () => {
  const groups = aspectDistributionGroups(domain);
  const items = computeItems(groups, new Set(['.tsx', '.py', '.txt']));
  const arcs = computeDistributionGeometry(items);
  const spanSum = arcs.reduce((sum, arc) => sum + arc.span, 0);
  assert.ok(Math.abs(spanSum - 336) < 0.001, `arc spans must sum to 336, got ${spanSum}`);
  // Proportions: docA 1/3, docB 2/3
  assert.ok(Math.abs(arcs[0].span - (1 / 3) * 336) < 0.001);
  assert.ok(Math.abs(arcs[1].span - (2 / 3) * 336) < 0.001);
  // No span shortened (each > 0 when fileCount > 0)
  for (const arc of arcs) {
    if (arc.fileCount > 0) assert.ok(arc.span > 0);
  }
});

test('resolveTabNavigation maps directional keys to correct targets', () => {
  assert.equal(resolveTabNavigation('ArrowRight', 0, 3), 1);
  assert.equal(resolveTabNavigation('ArrowDown', 0, 3), 1);
  assert.equal(resolveTabNavigation('ArrowRight', 2, 3), 0);
  assert.equal(resolveTabNavigation('ArrowLeft', 1, 3), 0);
  assert.equal(resolveTabNavigation('ArrowUp', 0, 3), 2);
  assert.equal(resolveTabNavigation('Home', 2, 5), 0);
  assert.equal(resolveTabNavigation('End', 0, 5), 4);
  assert.equal(resolveTabNavigation('Enter', 1, 3), null);
  assert.equal(resolveTabNavigation('Escape', 0, 3), null);
});

test('distribution markup contains no test-status marker classes or text', () => {
  const groups = aspectDistributionGroups(domain);
  const html = renderToStaticMarkup(
    React.createElement(DesignDistribution, { groups, activeId: documentA.id, onChange() {}, label: 'Aspect' })
  );
  assert.doesNotMatch(html, /doc-tab-status/);
  assert.doesNotMatch(html, /is-passed/);
  assert.doesNotMatch(html, /is-failed/);
  assert.doesNotMatch(html, /is-pending[^-]/);
});