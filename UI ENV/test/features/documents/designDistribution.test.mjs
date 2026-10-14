import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DesignDistribution, domainDistributionGroups, environmentDistributionGroups, projectDistributionGroups } from '../../../src/Documents/components/DomainDesignDistribution.tsx';

const pendingPath = 'UI ENV/src/Annotations/components/AnnotationWorkspace.tsx';
const existingPath = 'UI ENV/src/Annotations/empty.ts';
const document = {
  id: 'annotation-workflow.md', title: '批注工作流', path: '_UI-ENV/Annotations/annotation-workflow.md', markdown: '',
  implementedInterfaces: [], implementationFiles: [pendingPath, existingPath], implementationSkills: [],
  resolvedImplementationFiles: [existingPath], resolvedImplementationFileStats: [{path: existingPath, lineCount: 0}],
  sourceClaims: [{path: pendingPath, kind: 'file', status: 'pending', lineCount: null}, {path: existingPath, kind: 'file', status: 'existing', lineCount: 0}],
  sourceChanges: [{id: 'move', action: 'move', status: 'pending', path: 'UI ENV/src/Review/components/AnnotationWorkspace.tsx', target: pendingPath, targetDesign: '_docs/_UI-ENV/Annotations/annotation-workflow.md', reason: '迁移'}],
};
const domain = {name: 'Annotations', intro: '', interfaces: [], documents: [document]};

test('pending source claim remains visible separately from a real zero-line file', () => {
  const groups = domainDistributionGroups(domain);
  assert.equal(groups[0].stats.length, 1);
  assert.equal(groups[0].stats[0].lineCount, 0);
  assert.deepEqual(groups[0].pendingPaths, [pendingPath]);
  const html = renderToStaticMarkup(React.createElement(DesignDistribution, {groups, activeId: document.id, onChange() {}, label:'内部设计'}));
  assert.match(html, /pending · 1/);
  assert.match(html, /1 已存在 · 1 pending/);
  assert.match(html, /source-implementation-progress__pending/);
  assert.match(html, /该设计包含待执行的源码变更/);
  assert.match(html, /0 行/);
});

test('an all-pending design has a dashed progress segment and stays navigable', () => {
  const allPending = {...domain, documents:[{...document, resolvedImplementationFiles:[], resolvedImplementationFileStats:[], sourceClaims:[document.sourceClaims[0]]}]};
  const groups = domainDistributionGroups(allPending);
  const html = renderToStaticMarkup(React.createElement(DesignDistribution, {groups, activeId:document.id, onChange() {}, label:'内部设计'}));
  assert.match(html, /0 已存在 · 1 pending/);
  assert.match(html, /role="tab"/);
  assert.match(html, /source-implementation-progress__pending/);
  assert.doesNotMatch(html, /source-implementation-progress__existing/);
});

test('Domain and Environment aggregation carry pending plans without adding fake line counts', () => {
  const envGroups = environmentDistributionGroups([domain]);
  assert.deepEqual(envGroups[0].pendingPaths, [pendingPath]);
  assert.equal(envGroups[0].changes[0].action, 'move');
  const projectGroups = projectDistributionGroups([{name:'UI ENV',parts:{domains:[domain]}}]);
  assert.deepEqual(projectGroups[0].pendingPaths, [pendingPath]);
  assert.equal(projectGroups[0].stats.reduce((sum, row) => sum + row.lineCount, 0), 0);
});
