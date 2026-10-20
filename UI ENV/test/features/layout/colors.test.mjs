import test from 'node:test';
import assert from 'node:assert/strict';
import { ASPECT_COLORS } from '../../../src/Layout/components/DomainDesignDistribution.tsx';
import { colorsForDomains, colorsForAspects } from '../../../src/shared/domainColors.ts';
import { displayEnvName } from '../../../src/shared/environmentDisplay.ts';

test('ASPECT_COLORS provides the twelve-color aspect palette', () => {
  assert.equal(ASPECT_COLORS.length, 12);
  assert.equal(new Set(ASPECT_COLORS).size, 12);
});

test('domain colors follow stable first-seen order and stay unique within the Kelly palette', () => {
  const colors = colorsForDomains(['Gateway', 'FileRules', 'Gateway', 'Workspace']);
  assert.deepEqual(Object.keys(colors), ['Gateway', 'FileRules', 'Workspace']);
  assert.equal(new Set(Object.values(colors)).size, 3);
  assert.deepEqual(colors, colorsForDomains(['Gateway', 'FileRules', 'Workspace']));
});

test('aspect colors follow stable local order and reuse the twelve-color palette', () => {
  const colors = colorsForAspects(['Reader', 'Context', 'Reader']);
  assert.deepEqual(colors, { Reader: 'var(--color-aspect-1)', Context: 'var(--color-aspect-2)' });
  assert.deepEqual(colorsForAspects(['Reader', 'Context']), colors);
});

test('environment display names remove only the trailing environment suffix', () => {
  assert.equal(displayEnvName('Backend ENV'), 'Backend');
  assert.equal(displayEnvName('Diagram Demo Environment'), 'Diagram Demo');
  assert.equal(displayEnvName('Agent'), 'Agent');
});
