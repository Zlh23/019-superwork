import test from 'node:test';
import assert from 'node:assert/strict';
import { buildFeatureLineStats, featureOwnerKey } from '../../../src/Documents/components/DesignDescription.tsx';

const aspect = 'UI ENV.Layout.Workbench';
const owner = { kind: 'feature', aspect, groupTitle: '阅读区域', featureSummary: '按 Feature 展示源码行数' };

test('Feature source statistics count owned ranges and only owned diff lines', () => {
  const currentOwnership = {
    'src/workbench.tsx': { claims: [{ owner, ranges: [[3, 5], [9, 9]] }] },
  };
  const previousOwnership = {
    'src/workbench.tsx': { claims: [{ owner, ranges: [[3, 4], [8, 9]] }] },
  };
  const reading = { featureGroups: [{ title: owner.groupTitle, features: [{ summary: owner.featureSummary, descriptionMarkdown: '' }] }] };
  const stats = buildFeatureLineStats(reading, reading, true, aspect, currentOwnership, previousOwnership, [{
    path: 'src/workbench.tsx',
    patch: '@@ -2,5 +2,6 @@\n context\n-old line\n+new line\n+new owned line\n more context\n@@ -8,2 +9,2 @@\n-old owned line\n+new owned line',
  }]);
  const key = featureOwnerKey(owner.groupTitle, owner.featureSummary);
  assert.deepEqual(stats.current.get(key), { lineCount: 4, addedLines: 3, removedLines: 2 });
  assert.deepEqual(stats.previous.get(key), { lineCount: 4, addedLines: 0, removedLines: 2 });
  assert.equal(stats.maxLineCount, 4);
});
