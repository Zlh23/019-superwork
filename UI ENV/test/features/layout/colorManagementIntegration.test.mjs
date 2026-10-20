import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { JSDOM } from 'jsdom';
import { AspectPanel } from '../../../src/Documents/components/EnvironmentPanel.tsx';
import { WorkspaceLayoutProvider } from '../../../src/Layout/workspace/WorkspaceLayout.tsx';

test('Aspect panels use the shared Domain and local Aspect color assignments', () => {
  const environment = {
    name: 'UI ENV', scope: 'main', overview: { description: 'UI', dependencies: '', communication: '', startup: '' },
    parts: { domains: [{ name: 'Documents', intro: 'Reading', documents: [{
      aspect: 'Sources', path: 'UI ENV.Documents.Sources', markdown: '', resolvedImplementationFiles: [],
      reading: { featureGroups: [{ title: 'Behavior', features: [{ summary: 'Render source', descriptionMarkdown: 'Source reader.' }] }] },
    }] }] },
  };
  const markup = renderToStaticMarkup(React.createElement(WorkspaceLayoutProvider, null, React.createElement(AspectPanel, {
    environments: [environment], view: { activeName: 'UI ENV', sectionId: 'Documents', ifaceSig: '', designTab: '' },
    onDocsFocus: () => {},
  })));
  const document = new JSDOM(`<main>${markup}</main>`).window.document;
  assert.match(document.querySelector('.domain-content-slot').getAttribute('style'), /--domain-accent:var\(--color-domain-1\)/);
  assert.match(document.querySelector('.domain-content-body').getAttribute('style'), /--aspect-accent:var\(--color-aspect-1\)/);
  assert.ok(document.querySelector('.design-topic'));
});
