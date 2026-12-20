import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  DesignDistribution,
} from '../../../../Frontend/src/ProjectExplorer/components/DomainDesignDistribution.tsx';
import {
  environmentDistributionGroups,
  projectDistributionGroups,
  computeItems,
  computeDistributionGeometry,
  resolveTabNavigation,
} from '../../../../Frontend/src/ProjectExplorer/domainDistributionModel.ts';

const existingPath1 = 'UI ENV/src/DomainA/components/A.tsx';
const existingPath2 = 'UI ENV/src/DomainB/components/B.py';
const existingPath3 = 'UI ENV/src/DomainA/components/C.txt';

const domainA = { name: 'Annotations', intro: '', sourceInventory: [{ path: existingPath1, lineCount: 100 }] };
const domainB = { name: 'Other', intro: '', sourceInventory: [
  { path: existingPath2, lineCount: 50 },
  { path: existingPath3, lineCount: 10 },
] };
const domains = [domainA, domainB];
const groups = environmentDistributionGroups(domains);

test('real zero-line file still counts as an existing file', () => {
  const zeroLineDomain = { ...domainA, sourceInventory: [{ path: existingPath1, lineCount: 0 }] };
  const zeroLineGroups = environmentDistributionGroups([zeroLineDomain]);
  assert.equal(zeroLineGroups[0].stats.length, 1);
  assert.equal(zeroLineGroups[0].stats[0].lineCount, 0);
  const html = renderToStaticMarkup(
    React.createElement(DesignDistribution, { groups: zeroLineGroups, activeId: zeroLineDomain.name, onChange() {}, label: 'Environment' })
  );
  assert.match(html, /1 文件/);
  assert.match(html, /0 行/);
});

test('Domain source inventory aggregates actual files into Environment and Project totals', () => {
  const projectGroups = projectDistributionGroups([{ name: 'UI ENV', domains }]);
  assert.equal(groups[0].stats.length, 1);
  assert.equal(projectGroups[0].stats.length, 3);
  assert.equal(projectGroups[0].stats.reduce((sum, row) => sum + row.lineCount, 0), 160);
});

test('path de-duplication removes duplicate Domain inventory entries', () => {
  const duplicateDomain = { ...domainA, sourceInventory: [domainA.sourceInventory[0], domainA.sourceInventory[0]] };
  const duplicateGroups = environmentDistributionGroups([duplicateDomain]);
  assert.equal(duplicateGroups[0].stats.length, 1);
  const html = renderToStaticMarkup(
    React.createElement(DesignDistribution, { groups: duplicateGroups, activeId: duplicateDomain.name, onChange() {}, label: 'Environment' })
  );
  assert.match(html, /100 行/);
  assert.doesNotMatch(html, /200 行/);
});

test('active item is highlighted with full opacity, others are dimmed', () => {
  const html = renderToStaticMarkup(
    React.createElement(DesignDistribution, { groups, activeId: domainA.name, onChange() {}, label: 'Environment' })
  );
  assert.match(html, /opacity="1"/);
  assert.match(html, /opacity="0\.35"/);
});

test('file suffix filtering controls are not rendered', () => {
  const html = renderToStaticMarkup(
    React.createElement(DesignDistribution, { groups, activeId: domainA.name, onChange() {}, label: 'Environment' })
  );
  assert.doesNotMatch(html, /按源码后缀筛选/);
  assert.doesNotMatch(html, /按源码后缀筛选|文件后缀筛选/);
  assert.match(html, /aria-selected=/);
  assert.match(html, /100 行 · 1 文件/);
  assert.match(html, /160 行 · 3 文件/);
});

test('tablist structure is correctly formed', () => {
  const html = renderToStaticMarkup(
    React.createElement(DesignDistribution, { groups, activeId: domainA.name, onChange() {}, label: 'Environment' })
  );
  assert.match(html, /role="tablist"/);
  assert.match(html, /aria-orientation="horizontal"/);
});

test('Domain and Environment status tabs both display numbered badges', () => {
  const failingDomain = { ...groups[0], testIndicator: { state: 'failed', count: 3, failed: 3, untested: 2 } };
  const domainHtml = renderToStaticMarkup(
    React.createElement(DesignDistribution, { groups: [failingDomain], activeId: failingDomain.id, onChange() {}, label: 'Domain' })
  );
  assert.match(domainHtml, /aria-label="Annotations，3 项测试失败"/);
  assert.match(domainHtml, /class="test-status-badge is-failed distribution-navigation__test-indicator"[^>]*data-count="3">3<\/span>/);

  const failingEnvironment = { ...failingDomain, title: 'UI Environment' };
  const environmentHtml = renderToStaticMarkup(
    React.createElement(DesignDistribution, { groups: [failingEnvironment], activeId: failingEnvironment.id, onChange() {}, label: 'Environment' })
  );
  assert.match(environmentHtml, /aria-label="UI Environment，3 项测试失败"/);
  assert.match(environmentHtml, /class="test-status-badge is-failed distribution-navigation__test-indicator"[^>]*data-count="3">3<\/span>/);
});

test('SVG chart renders with correct viewBox and geometricPrecision', () => {
  const html = renderToStaticMarkup(
    React.createElement(DesignDistribution, { groups, activeId: domainA.name, onChange() {}, label: 'Environment' })
  );
  assert.match(html, /viewBox="0 0 160 160"/);
  assert.match(html, /shape-rendering="geometricPrecision"/);
});

test('zero totals render an empty circle, not fabricated proportions', () => {
  const groups = environmentDistributionGroups([{ name: 'Empty', sourceInventory: [], data: [], features: [], interfaces: [] }]);
  const html = renderToStaticMarkup(
    React.createElement(DesignDistribution, { groups, activeId: 'none', onChange() {}, label: 'Aspect' })
  );
  assert.match(html, /<circle cx="80" cy="80" r="38"/);
  assert.doesNotMatch(html, /<path d="M 80/);
});

test('environment and project level aggregation deduplicates paths', () => {
  const env1 = {
    name: 'UI ENV',
    domains: [domainA, { ...domainB, sourceInventory: [{ path: existingPath1, lineCount: 5 }] }],
  };
  const env2 = {
    name: 'Backend ENV',
    domains: [domainB],
  };
  const projectGroups = projectDistributionGroups([env1, env2]);
  const uiGroup = projectGroups.find(group => group.id === 'UI ENV');
  assert.equal(uiGroup.stats.length, 1);
  assert.equal(uiGroup.stats[0].lineCount, 105);
});

// Pure helper tests (no SSR)

test('computeItems counts all files and lines without filtering', () => {
  const allItems = computeItems(groups);
  assert.equal(allItems[0].lineCount, 100);
  assert.equal(allItems[0].fileCount, 1);
  assert.equal(allItems[1].lineCount, 60);
  assert.equal(allItems[1].fileCount, 2);
});

test('computeDistributionGeometry: line sector angles sum to 360 by line-count share', () => {
  const items = computeItems(groups);
  const arcs = computeDistributionGeometry(items);
  const sectorSum = arcs.reduce((sum, arc) => sum + arc.sectorSpan, 0);
  assert.ok(Math.abs(sectorSum - 360) < 0.001, `sector angles must sum to 360, got ${sectorSum}`);
  assert.equal(arcs.length, 2);
  assert.ok(Math.abs(arcs[0].sectorSpan - (100 / 160) * 360) < 0.001);
  assert.ok(Math.abs(arcs[1].sectorSpan - (60 / 160) * 360) < 0.001);
});

test('computeDistributionGeometry: outer arc spans follow file-count share without shortening', () => {
  const items = computeItems(groups);
  const arcs = computeDistributionGeometry(items);
  const spanSum = arcs.reduce((sum, arc) => sum + arc.span, 0);
  assert.ok(Math.abs(spanSum - 336) < 0.001, `arc spans must sum to 336, got ${spanSum}`);
  assert.ok(Math.abs(arcs[0].span - (1 / 3) * 336) < 0.001);
  assert.ok(Math.abs(arcs[1].span - (2 / 3) * 336) < 0.001);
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
