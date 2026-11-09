import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveDocumentNavigation } from '../../../../Frontend/src/WorkspaceLayout/navigation/documentNavigation.ts';

const environments = [
  { name: 'Core', domains: [
    { name: 'ProjectExplorer', interfaces: [{ id: 'read-project' }] },
    { name: 'WorkspaceLayout', interfaces: [{ id: 'set-focus' }] },
  ] },
  { name: 'Agent', domains: [
    { name: 'MainAgent', interfaces: [] },
    { name: 'ProjectAgent', interfaces: [] },
  ] },
];

test('document navigation projects the current Environment, Domain, and valid Interface', () => {
  assert.deepEqual(resolveDocumentNavigation(environments, { envName: 'Core', domain: 'WorkspaceLayout', interface: 'set-focus', rev: 3 }), {
    activeName: 'Core', sectionId: 'WorkspaceLayout', interfaceId: 'set-focus',
  });
});

test('missing children fall back to the first valid location without retaining stale Interface IDs', () => {
  assert.deepEqual(resolveDocumentNavigation(environments, { envName: 'Core', domain: 'Removed', interface: 'old', rev: 1 }), {
    activeName: 'Core', sectionId: 'ProjectExplorer', interfaceId: '',
  });
  assert.deepEqual(resolveDocumentNavigation([], null), { activeName: '', sectionId: '', interfaceId: '' });
});
