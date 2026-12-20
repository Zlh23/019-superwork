import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { FeaturePrototypePanel } from '../../../src/ProjectExplorer/components/FeaturePrototypePanel.tsx';

test('Dedicated prototype panel renders instructions and directory presence', () => {
  const html = renderToStaticMarkup(React.createElement(FeaturePrototypePanel, { feature: {
    id: 'reader', title: 'Reader', prototype: '## Run\nCheck the low-level reader.',
    prototypeDirectory: '.prototype/ui/reader', prototypeDirectoryExists: false, sections: [],
  } }));
  assert.match(html, /原型制作说明/u);
  assert.match(html, /Check the low-level reader\./u);
  assert.match(html, /\.prototype\/ui\/reader/u);
  assert.match(html, /尚未创建/u);
});
