import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { useContextController } from '../../../src/Context/useContextController.ts';
import { readPersistedFocus, writePersistedFocus } from '../../../src/Context/persistContext.ts';

function makeProject(name) {
  return {
    version: 'Alpha 1.24.000',
    projectVersionLabel: 'Alpha 1.24.000',
    name,
    path: '',
    errors: [],
    warnings: [],
    projectDoc: { path: '', markdown: '', headText: '' },
    environments: [
      {
        name: 'UI ENV',

        file: '',
        markdown: '',
        parts: {
          intro: '',
          composition: '',
          domains: [
            {
              name: 'Context',
              intro: '',
              documents: [{
                aspect: 'Focus',
                path: 'UI ENV.Context.Focus',
                markdown: '',
                reading: {
                  featureGroups: [{
                    title: 'Interface',
                    features: [
                      { summary: 'firstInterface()', descriptionMarkdown: '' },
                      { summary: 'secondInterface()', descriptionMarkdown: '' },
                    ],
                  }],
                },
              }],
            },
          ],
        },
      },
      {
        name: 'Other ENV',

        file: '',
        markdown: '',
        parts: {
          intro: '',
          composition: '',
          domains: [
            {
              name: 'OtherDomain',
              intro: '',
              documents: [{
                aspect: 'OtherAspect',
                path: 'Other ENV.OtherDomain.OtherAspect',
                markdown: '',
                reading: {
                  featureGroups: [{
                    title: 'Interface',
                    features: [{ summary: 'otherOnly()', descriptionMarkdown: '' }],
                  }],
                },
              }],
            },
          ],
        },
      },
    ],
  };
}

async function mountController(t, projects, url = 'http://localhost/') {
  const dom = new JSDOM('<div id="root"></div>', { url });
  const saved = {
    window: globalThis.window,
    document: globalThis.document,
    localStorage: globalThis.localStorage,
    fetch: globalThis.fetch,
    act: globalThis.IS_REACT_ACT_ENVIRONMENT,
  };
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  globalThis.localStorage = dom.window.localStorage;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const inFlightRequests = new Map();
  globalThis.fetch = requestUrl => new Promise(resolve => {
    inFlightRequests.set(new URL(requestUrl, 'http://localhost').searchParams.get('name'), resolve);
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
  return { get controller() { return controller; }, inFlightRequests, dom };
}

async function loadProject(harness, name, payload) {
  let request;
  await act(() => { request = harness.controller.requestProjectSnapshot(name); });
  await act(async () => {
    harness.inFlightRequests.get(name)(Response.json(payload));
    await request;
  });
}

test('URL project parameter restores selected and drives snapshot read', async t => {
  const harness = await mountController(t, ['alpha', 'beta'], 'http://localhost/?project=alpha');
  assert.equal(harness.controller.selected, 'alpha');
  assert.equal(harness.controller.loading, true);
  assert.equal(harness.controller.project, null);
  await act(async () => {
    harness.inFlightRequests.get('alpha')(Response.json(makeProject('alpha')));
  });
  assert.equal(harness.controller.selected, 'alpha');
  assert.equal(harness.controller.project.name, 'alpha');
  assert.equal(new URL(harness.dom.window.location.href).searchParams.get('project'), 'alpha');
  assert.equal(harness.controller.loading, false);
});

test('snapshot request lifecycle exposes loading project and error without persistence', async t => {
  const harness = await mountController(t, ['lifecycle']);
  assert.equal(harness.controller.loading, false);
  assert.equal(harness.controller.project, null);
  assert.equal(harness.controller.error, '');
  let request;
  await act(() => { request = harness.controller.requestProjectSnapshot('lifecycle'); });
  assert.equal(harness.controller.loading, true);
  assert.equal(harness.controller.project, null);
  assert.equal(harness.controller.error, '');
  await act(async () => {
    harness.inFlightRequests.get('lifecycle')(Response.json({ error: 'offline' }, { status: 500 }));
    await request;
  });
  assert.equal(harness.controller.loading, false);
  assert.equal(harness.controller.project, null);
  assert.equal(harness.controller.error, 'offline');
  assert.equal(harness.controller.focus, null);
  await act(() => { request = harness.controller.requestProjectSnapshot('lifecycle'); });
  assert.equal(harness.controller.loading, true);
  assert.equal(harness.controller.error, '');
  await act(async () => {
    harness.inFlightRequests.get('lifecycle')(Response.json(makeProject('lifecycle')));
    await request;
  });
  assert.equal(harness.controller.loading, false);
  assert.equal(harness.controller.project.name, 'lifecycle');
  assert.equal(harness.controller.error, '');
});

test('snapshot load clears obsolete view URL parameter', async t => {
  const harness = await mountController(t, ['views'], 'http://localhost/?project=views&view=obsolete');
  await act(async () => {
    harness.inFlightRequests.get('views')(Response.json(makeProject('views')));
  });
  assert.equal(new URL(harness.dom.window.location.href).searchParams.get('view'), null);
  assert.equal(harness.controller.project.name, 'views');
});

test('workspace reading position restores from URL focus token over localStorage', async t => {
  const harness = await mountController(t, ['focus-state']);
  await loadProject(harness, 'focus-state', makeProject('focus-state'));
  await act(() => harness.controller.setDocsFocus({
    envName: 'UI ENV',
    domain: 'Context',
    internalFile: '__document__:UI ENV.Context.Focus',
    interface: 'secondInterface()',
  }));
  const focusId = new URL(harness.dom.window.location.href).searchParams.get('focus');
  assert.match(focusId, /^f[a-f0-9]{16}$/);
  assert.equal(harness.controller.focus.interface, 'secondInterface()');
  assert.equal(readPersistedFocus('focus-state')?.interface, 'secondInterface()');

  writePersistedFocus('focus-state', {
    envName: 'UI ENV',
    domain: 'Context',
    internalFile: '__document__:UI ENV.Context.Focus',
    interface: 'firstInterface()',
    rev: 0,
  });
  harness.dom.window.history.replaceState(null, '', `/?project=focus-state&focus=${focusId}`);
  await loadProject(harness, 'focus-state', makeProject('focus-state'));
  assert.equal(harness.controller.focus.interface, 'secondInterface()');
  assert.equal(new URL(harness.dom.window.location.href).searchParams.get('focus'), focusId);
});

test('Focus prefers the current storage key and migrates the old key once', async t => {
  const harness = await mountController(t, ['focus-migration']);
  const oldKey = 'my-ai-workspace:alpha-1.4_main:focus-migration';
  const currentKey = 'my-ai-workspace:alpha-1.4:focus-migration';
  const oldFocus = { envName: 'Old ENV', domain: 'OldDomain' };
  const currentFocus = { envName: 'Current ENV', domain: 'CurrentDomain' };

  harness.dom.window.localStorage.setItem(oldKey, JSON.stringify(oldFocus));
  harness.dom.window.localStorage.setItem(currentKey, JSON.stringify(currentFocus));
  assert.equal(readPersistedFocus('focus-migration')?.envName, 'Current ENV');
  assert.equal(harness.dom.window.localStorage.getItem(oldKey), null);

  harness.dom.window.localStorage.removeItem(currentKey);
  harness.dom.window.localStorage.setItem(oldKey, JSON.stringify(oldFocus));
  assert.equal(readPersistedFocus('focus-migration')?.envName, 'Old ENV');
  assert.equal(JSON.parse(harness.dom.window.localStorage.getItem(currentKey)).envName, 'Old ENV');
  assert.equal(harness.dom.window.localStorage.getItem(oldKey), null);
});

test('项目上下文控制器公开项目快照、阅读位置和重试操作', async t => {
  const harness = await mountController(t, ['contract']);
  const controller = harness.controller;
  assert.equal(controller.selected, '');
  assert.equal(controller.loading, false);
  assert.equal(controller.project, null);
  assert.equal(controller.error, '');
  assert.equal(controller.focus, null);
  assert.equal(typeof controller.documentView, 'object');
  assert.equal(typeof controller.setDocsFocus, 'function');
  assert.equal(typeof controller.requestProjectSnapshot, 'function');
});
