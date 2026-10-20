import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ChangeBadge, describeFeatureChanges } from '../../../src/Documents/components/ChangeBadge.tsx';

test('describeFeatureChanges names only nonzero added and removed Feature counts', () => {
  assert.equal(describeFeatureChanges(2, 1), '新增 2 个 Feature、移除 1 个 Feature');
  assert.equal(describeFeatureChanges(2, 0), '新增 2 个 Feature');
  assert.equal(describeFeatureChanges(0, 1), '移除 1 个 Feature');
  assert.equal(describeFeatureChanges(0, 0), '');
});

test('ChangeBadge displays nonzero sides and disappears when both counts are zero', () => {
  const html = renderToStaticMarkup(React.createElement('div', null,
    React.createElement(ChangeBadge, { added: 2, removed: 0 }),
    React.createElement(ChangeBadge, { added: 0, removed: 3 }),
    React.createElement(ChangeBadge, { added: 0, removed: 0 }),
  ));
  assert.ok(html.includes('>+2</span>'));
  assert.ok(html.includes('>−3</span>'));
  assert.equal(html.split('distribution-navigation__changes').length - 1, 2);
  assert.ok(!html.includes('+0'));
  assert.ok(!html.includes('−0'));
});
