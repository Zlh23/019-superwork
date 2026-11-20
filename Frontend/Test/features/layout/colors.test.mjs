import test from 'node:test';
import assert from 'node:assert/strict';
import { DISTRIBUTION_PALETTE, colorsForDomains } from '../../../../Frontend/src/ProjectExplorer/domainColors.ts';
import { displayEnvName } from '../../../../Frontend/src/ProjectExplorer/environmentDisplay.ts';

test('the domain distribution palette contains twelve unique colors', () => {
  assert.equal(DISTRIBUTION_PALETTE.length, 12);
  assert.equal(new Set(DISTRIBUTION_PALETTE).size, 12);
});

test('domain colors follow stable first-seen order and stay unique within the Kelly palette', () => {
  const colors = colorsForDomains(['Gateway', 'FileRules', 'Gateway', 'Workspace']);
  assert.deepEqual(Object.keys(colors), ['Gateway', 'FileRules', 'Workspace']);
  assert.equal(new Set(Object.values(colors)).size, 3);
  assert.deepEqual(colors, colorsForDomains(['Gateway', 'FileRules', 'Workspace']));
});

test('environment display names remove only the trailing environment suffix', () => {
  assert.equal(displayEnvName('Backend ENV'), 'Backend');
  assert.equal(displayEnvName('Agent'), 'Agent');
});
