import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { useContextController } from '../../../src/Context/useContextController.ts';
import { writePersistedFocus } from '../../../src/Context/persistContext.ts';

const makeProject = name => ({
  version: 'Alpha 1.10.000', projectVersionLabel: 'Alpha 1.10.000', name, path: '', errors: [], warnings: [],
  diagnosticsByTarget: { main: { ok: true, errors: [], warnings: [] }, demo: { ok: true, errors: [], warnings: [] } },
  projectDoc: { path: '', markdown: '', headText: '' },
  demoDoc: { path: '', markdown: '', headText: '' },
  environments: [{
    name: 'UI ENV', scope: 'main', file: '', markdown: '',
    parts: { intro: '', composition: '', domains: [
      { name: 'Layout', intro: '', documents: [] },
      {
        name: 'Context', intro: '',
        documents: [{
          aspect: 'Context', path: 'UI ENV.Context.Context', markdown: '',
          reading: {featureGroups:[{title:'Interface',features:[{summary:'interface startWorkspace()',descriptionMarkdown:''}]}]}
        }]
      }
    ] }
  }]
});

async function mountController(t, projects) {
  const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost/' });
  const saved = {
    window: globalThis.window, document: globalThis.document,
    localStorage: globalThis.localStorage, fetch: globalThis.fetch,
    act: globalThis.IS_REACT_ACT_ENVIRONMENT
  };
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  globalThis.localStorage = dom.window.localStorage;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;

  const inFlightRequests = new Map();
  globalThis.fetch = url => new Promise(resolve => {
    inFlightRequests.set(new URL(url, 'http://localhost').searchParams.get('name'), resolve);
  });
  let controller;
  function Probe() {
    controller = useContextController(projects);
    return null;
  }
  const root = createRoot(dom.window.document.getElementById('root'));
  await act(() => root.render(React.createElement(Probe)));
  t.after(async () => {
    await act(() => root.unmount());
    dom.window.close();
    globalThis.window = saved.window;
    globalThis.document = saved.document;
    globalThis.localStorage = saved.localStorage;
    globalThis.fetch = saved.fetch;
    globalThis.IS_REACT_ACT_ENVIRONMENT = saved.act;
  });
  return { get controller() { return controller; }, inFlightRequests };
}

test('project switch clears Focus while loading, ignores the prior response, then selects the first valid location', async t => {
  const harness = await mountController(t, ['first', 'second']);
  let first, second;
  await act(() => { first = harness.controller.requestProjectSnapshot('first'); });
  await act(async () => {
    harness.inFlightRequests.get('first')(Response.json(makeProject('first')));
    await first;
  });
  await act(() => harness.controller.setDocsFocus({
    envName: 'UI ENV', domain: 'Context', internalFile: '__document__:UI ENV.Context.Context',
    interface: 'interface startWorkspace()'
  }));
  assert.equal(harness.controller.focus.domain, 'Context');

  await act(() => { second = harness.controller.requestProjectSnapshot('second'); });
  assert.equal(harness.controller.focus, null);
  assert.equal(harness.controller.project, null);
  await act(async () => {
    harness.inFlightRequests.get('second')(Response.json(makeProject('second')));
    await second;
  });
  await act(async () => {
    harness.inFlightRequests.get('first')(Response.json(makeProject('first')));
    await first;
  });
  assert.equal(harness.controller.selected, 'second');
  assert.equal(harness.controller.project.name, 'second');
  assert.equal(harness.controller.focus.envName, 'UI ENV');
  assert.equal(harness.controller.focus.domain, 'Layout');
  assert.equal(harness.controller.focus.internalFile, undefined);
  assert.equal(harness.controller.focus.interface, undefined);
});

test('stale saved children are cleared when restoring a parent selection', async t => {
  const harness = await mountController(t, ['restored']);
  writePersistedFocus('restored', 'main', {
    envName: 'UI ENV', domain: 'Removed Domain',
    internalFile: '__document__:UI ENV.Context.Context', interface: 'interface startWorkspace()', rev: 8
  });
  let request;
  await act(() => { request = harness.controller.requestProjectSnapshot('restored'); });
  await act(async () => {
    harness.inFlightRequests.get('restored')(Response.json(makeProject('restored')));
    await request;
  });
  assert.equal(harness.controller.focus.envName, 'UI ENV');
  assert.equal(harness.controller.focus.domain, 'Layout');
  assert.equal(harness.controller.focus.internalFile, undefined);
  assert.equal(harness.controller.focus.interface, undefined);
  assert.equal(harness.controller.documentView.sectionId, 'Layout');
});

test('retry after a read failure restores this project’s persisted Focus', async t => {
  const harness = await mountController(t, ['retry']);
  writePersistedFocus('retry', 'main', {
    envName: 'UI ENV', domain: 'Context',
    internalFile: '__document__:UI ENV.Context.Context', interface: 'interface startWorkspace()', rev: 3
  });
  let request;
  await act(() => { request = harness.controller.requestProjectSnapshot('retry'); });
  await act(async () => {
    harness.inFlightRequests.get('retry')(Response.json({ error: 'offline' }, { status: 503 }));
    await request;
  });
  assert.equal(harness.controller.error, 'offline');
  assert.equal(harness.controller.focus, null);

  await act(() => { request = harness.controller.requestProjectSnapshot('retry'); });
  await act(async () => {
    harness.inFlightRequests.get('retry')(Response.json(makeProject('retry')));
    await request;
  });
  assert.equal(harness.controller.focus.domain, 'Context');
  assert.equal(harness.controller.focus.internalFile, '__document__:UI ENV.Context.Context');
});
