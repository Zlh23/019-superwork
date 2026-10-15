import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { InterfaceExplanation } from '../../../src/Documents/components/InterfaceExplanation.tsx';

// Test fixture: Interface with steps and segmentation
const testIface = {
  sig: 'Backend ENV::Compiler::compile',
  declarationKind: 'interface',
  desc: 'Compile the project',
  pseudo: '',
  steps: [
    { kind: 'pseudo', text: 'Read source files', sourceFile: 'Backend ENV/src/Compiler/readSource.ts', stepId: 'step-1' },
    { kind: 'call', text: 'App.out.Diagnose(errors)', sourceFile: 'Backend ENV/src/Compiler/diagnose.ts', stepId: 'step-2' },
    { kind: 'pseudo', text: 'Emit compiled output', sourceFile: 'Backend ENV/src/Compiler/emit.ts', stepId: 'step-3' },
  ],
  segmentation: {
    ok: true,
    groups: [
      { start: 0, end: 0, stepIndexes: [0], anchorCallStepId: null },
      { start: 2, end: 2, stepIndexes: [2], anchorCallStepId: null },
    ],
    separators: [
      { stepIndex: 1, stepId: 'step-2' },
    ],
    errors: [],
  },
  phases: [],
};

test('InterfaceExplanation exposes stable stepId on each step element', () => {
  const html = renderToStaticMarkup(
    React.createElement(InterfaceExplanation, { iface: testIface, sourceFiles: [] })
  );
  // Each step must carry data-step-id from the backend projection
  assert.ok(html.includes('data-step-id="step-1"'), 'step 1 must have stepId');
  assert.ok(html.includes('data-step-id="step-2"'), 'step 2 must have stepId');
  assert.ok(html.includes('data-step-id="step-3"'), 'step 3 must have stepId');
});

test('InterfaceExplanation exposes sourceFile path on step elements', () => {
  const html = renderToStaticMarkup(
    React.createElement(InterfaceExplanation, { iface: testIface, sourceFiles: [] })
  );
  assert.ok(html.includes('data-source-file="Backend ENV/src/Compiler/readSource.ts"'));
  assert.ok(html.includes('data-source-file="Backend ENV/src/Compiler/diagnose.ts"'));
  assert.ok(html.includes('data-source-file="Backend ENV/src/Compiler/emit.ts"'));
});

test('InterfaceExplanation maps full canonical source paths to source numbers', () => {
  const sourceFiles = [
    'Backend ENV/src/Compiler/readSource.ts',
    'Backend ENV/src/Compiler/diagnose.ts',
    'Backend ENV/src/Compiler/emit.ts',
  ];
  const html = renderToStaticMarkup(
    React.createElement(InterfaceExplanation, { iface: testIface, sourceFiles })
  );
  // Badges should show the full path in title, number in content
  assert.match(html, /title="Backend ENV\/src\/Compiler\/readSource\.ts">1<\/span>/);
  assert.match(html, /title="Backend ENV\/src\/Compiler\/diagnose\.ts">2<\/span>/);
  assert.match(html, /title="Backend ENV\/src\/Compiler\/emit\.ts">3<\/span>/);
});

test('InterfaceExplanation resolves same-basename source files to different numbers', () => {
  const ifaceWithSameBasename = {
    ...testIface,
    steps: [
      { kind: 'pseudo', text: 'Step A', sourceFile: 'UI ENV/src/Documents/components/Panel.tsx', stepId: 'a' },
      { kind: 'pseudo', text: 'Step B', sourceFile: 'Backend ENV/src/Documents/components/Panel.tsx', stepId: 'b' },
    ],
    segmentation: {
      ok: true,
      groups: [{ start: 0, end: 1, stepIndexes: [0, 1], anchorCallStepId: null }],
      separators: [],
      errors: [],
    },
  };
  const sourceFiles = [
    'UI ENV/src/Documents/components/Panel.tsx',
    'Backend ENV/src/Documents/components/Panel.tsx',
  ];
  const html = renderToStaticMarkup(
    React.createElement(InterfaceExplanation, { iface: ifaceWithSameBasename, sourceFiles })
  );
  // Same basename "Panel.tsx" must map to different source numbers via full path
  assert.match(html, /title="UI ENV\/src\/Documents\/components\/Panel\.tsx">1<\/span>/);
  assert.match(html, /title="Backend ENV\/src\/Documents\/components\/Panel\.tsx">2<\/span>/);
});

test('InterfaceExplanation shows separator with its stepId and sourceFile', () => {
  const html = renderToStaticMarkup(
    React.createElement(InterfaceExplanation, { iface: testIface, sourceFiles: [] })
  );
  // Separator (call step) must have data-step-id and data-source-file
  assert.ok(html.includes('data-step-id="step-2"'));
  assert.ok(html.includes('data-source-file="Backend ENV/src/Compiler/diagnose.ts"'));
});

test('InterfaceExplanation preserves all source steps without truncation', () => {
  const html = renderToStaticMarkup(
    React.createElement(InterfaceExplanation, { iface: testIface, sourceFiles: [] })
  );
  assert.ok(html.includes('Read source files'));
  assert.ok(html.includes('App.out.Diagnose(errors)'));
  assert.ok(html.includes('Emit compiled output'));
});

test('InterfaceExplanation renders stepId-less legacy steps without identity', () => {
  const legacyIface = {
    ...testIface,
    steps: [
      { kind: 'pseudo', text: 'Legacy step', sourceFile: 'legacy.ts' },
    ],
    segmentation: {
      ok: true,
      groups: [{ start: 0, end: 0, stepIndexes: [0], anchorCallStepId: null }],
      separators: [],
      errors: [],
    },
  };
  const html = renderToStaticMarkup(
    React.createElement(InterfaceExplanation, { iface: legacyIface, sourceFiles: [] })
  );
  // No data-step-id attribute for legacy step
  assert.doesNotMatch(html, /data-step-id="[^"]+"/);
});