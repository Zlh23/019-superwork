import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { JSDOM } from 'jsdom';
import { DomainPanel } from '../../../src/ProjectExplorer/components/EnvironmentPanel.tsx';
import { WorkspaceLayoutProvider } from '../../../src/WorkspaceLayout/workspace/WorkspaceLayout.tsx';

test('Domain panel aggregates feature groups under the selected Domain color', () => {
  const environment = {
    name: 'UI ENV', overview: { description: 'UI', dependencies: '', communication: '', startup: '' },
    parts: { domains: [{ name: 'Documents', intro: 'Reading', documents: [{
      aspect: 'Sources', path: 'UI ENV.Documents.Sources', markdown: '',
      reading: { featureGroups: [{ title: 'Behavior', features: [{ summary: 'Render source', descriptionMarkdown: 'Source reader.' }] }] },
    }] }] },
  };
  const markup = renderToStaticMarkup(React.createElement(WorkspaceLayoutProvider, null, React.createElement(DomainPanel, {
    environments: [environment], view: { activeName: 'UI ENV', sectionId: 'Documents', ifaceSig: '', designTab: '' },
    onDocsFocus: () => {},
  })));
  const document = new JSDOM(`<main>${markup}</main>`).window.document;
  assert.match(document.querySelector('.domain-content-slot').getAttribute('style'), /--domain-accent:var\(--color-domain-1\)/);
  assert.match(document.querySelector('.domain-content-body').getAttribute('style'), /--domain-accent:var\(--color-domain-1\)/);
  assert.equal(document.querySelector('[data-entity-type="Domain"]')?.getAttribute('data-domain'),'Documents');
  assert.ok(document.querySelector('.design-topic'));
});
