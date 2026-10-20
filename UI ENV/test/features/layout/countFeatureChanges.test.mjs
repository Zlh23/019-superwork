import test from 'node:test';
import assert from 'node:assert/strict';
import { countFeatureChanges } from '../../../src/Layout/versionComparison.ts';

const document = (path, title, summaries) => ({
  aspect: path.split('.').at(-1),
  path,
  markdown: '',
  reading: { featureGroups: [{ title, features: summaries.map(summary => ({ summary, descriptionMarkdown: '' })) }] },
});

test('countFeatureChanges counts added and removed Features by their Aspect and group identity', () => {
  const previous = [document('UI ENV.Layout.Workbench', '功能', ['keep', 'remove'])];
  const current = [document('UI ENV.Layout.Workbench', '功能', ['keep', 'add'])];
  assert.deepEqual(countFeatureChanges(current, previous), { added: 1, removed: 1, modified: 0 });
  assert.deepEqual(countFeatureChanges([document('UI ENV.Layout.Other', '功能', ['keep'])], previous), { added: 1, removed: 2, modified: 0 });
});
