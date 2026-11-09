import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { useDocumentFocus } from '../../../../Frontend/src/WorkspaceLayout/navigation/useDocumentFocus.ts';
import { readPersistedFocus } from '../../../../Frontend/src/WorkspaceLayout/navigation/persistFocus.ts';

const environments = [{ name: 'Core', domains: [
  { name: 'ProjectExplorer', interfaces: [{ id: 'read-project' }] },
  { name: 'WorkspaceLayout', interfaces: [{ id: 'set-focus' }] },
] }];

async function mount(t, projectKey = 'alpha', envs = environments, ready = true, url = 'http://localhost/?project=alpha') {
  const dom = new JSDOM('<div id="root"></div>', { url });
  const saved = { window: globalThis.window, document: globalThis.document, localStorage: globalThis.localStorage, act: globalThis.IS_REACT_ACT_ENVIRONMENT };
  globalThis.window = dom.window; globalThis.document = dom.window.document; globalThis.localStorage = dom.window.localStorage; globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  let controller;
  function Probe(props) { controller = useDocumentFocus(props.projectKey, props.environments, props.ready); return null; }
  const root = createRoot(dom.window.document.getElementById('root'));
  await act(() => root.render(React.createElement(Probe, { projectKey, environments: envs, ready })));
  t.after(async () => { await act(() => root.unmount()); dom.window.close(); Object.assign(globalThis, saved); });
  return { dom, root, Probe, get controller() { return controller; } };
}

test('focus restores from URL first, then updates project-scoped persistence and URL', async t => {
  const harness = await mount(t, 'alpha', environments, true, 'http://localhost/?project=alpha&focus=f0000000000000000');
  // Invalid tokens fall back to the first valid Environment/Domain focus.
  assert.deepEqual(harness.controller.focus, { envName: 'Core', domain: 'ProjectExplorer', interface: undefined, rev: 0 });
  await act(() => harness.controller.setDocsFocus({ envName: 'Core', domain: 'WorkspaceLayout', interface: 'set-focus' }));
  assert.equal(harness.controller.focus.interface, 'set-focus');
  assert.equal(readPersistedFocus('alpha')?.interface, 'set-focus');
  assert.match(new URL(harness.dom.window.location.href).searchParams.get('focus'), /^f[a-f0-9]{16}$/);
});

test('snapshot refresh drops a removed interface while keeping the existing parent focus', async t => {
  const harness = await mount(t, 'beta', environments, true, 'http://localhost/?project=beta');
  await act(() => harness.controller.setDocsFocus({ envName: 'Core', domain: 'WorkspaceLayout', interface: 'set-focus' }));
  assert.equal(harness.controller.focus.domain, 'WorkspaceLayout');
  await act(() => harness.root.render(React.createElement(harness.Probe, { projectKey: 'beta', environments: [{ name: 'Core', domains: [{ name: 'WorkspaceLayout', interfaces: [] }] }], ready: true })));
  assert.equal(harness.controller.focus.domain, 'WorkspaceLayout');
  assert.equal(harness.controller.focus.interface, undefined);
});

test('changing projects clears focus while loading and restores the new project focus after data arrives', async t => {
  const harness = await mount(t, 'alpha');
  globalThis.localStorage.setItem('superwork:focus:v1:beta', JSON.stringify({ envName: 'Core', domain: 'WorkspaceLayout', interface: 'set-focus', rev: 2 }));
  await act(() => harness.root.render(React.createElement(harness.Probe, { projectKey: 'beta', environments: [], ready: false })));
  assert.equal(harness.controller.focus, null);
  await act(() => harness.root.render(React.createElement(harness.Probe, { projectKey: 'beta', environments, ready: true })));
  assert.equal(harness.controller.focus.domain, 'WorkspaceLayout');
  assert.equal(harness.controller.focus.interface, 'set-focus');
});
