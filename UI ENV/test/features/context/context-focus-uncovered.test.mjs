import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { useContextController } from '../../../src/Context/useContextController.ts';
import { readPersistedFocus } from '../../../src/Context/persistContext.ts';
import { resolveDocumentNavigation } from '../../../src/Context/documentNavigation.ts';
import { useContextFocus } from '../../../src/Context/useContextFocus.ts';
import { readFeatureFocus, writeFeatureFocus, getFeatureId } from '../../../src/Context/featureFocus.ts';
import { focusToken } from '../../../src/Context/focusToken.ts';

function makeDualViewProject(name) {
  return {
    version: 'Alpha 1.10.000',
    projectVersionLabel: 'Alpha 1.10.000',
    name,
    path: '',
    errors: [],
    warnings: [],
    diagnosticsByTarget: { main: { ok: true, errors: [], warnings: [] }, demo: { ok: true, errors: [], warnings: [] } },
    projectDoc: { path: '', markdown: '', headText: '' },
    demoDoc: { path: '', markdown: '', headText: '' },
    environments: [
      {
        name: 'UI ENV',
        scope: 'main',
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
            { name: 'Layout', intro: '', documents: [] },
          ],
        },
      },
      {
        name: 'Demo ENV',
        scope: 'demo',
        file: '',
        markdown: '',
        parts: {
          intro: '',
          composition: '',
          domains: [
            {
              name: 'DemoDomain',
              intro: '',
              documents: [{
                aspect: 'DemoAspect',
                path: 'Demo ENV.DemoDomain.DemoAspect',
                markdown: '',
                reading: {
                  featureGroups: [{
                    title: 'Interface',
                    features: [{ summary: 'demoOnly()', descriptionMarkdown: '' }],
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

test('Main and Demo Focus stay isolated per project and survive view switches', async t => {
  const harness = await mountController(t, ['isolated']);
  await loadProject(harness, 'isolated', makeDualViewProject('isolated'));
  await act(() => harness.controller.setDocsFocus({
    envName: 'UI ENV',
    domain: 'Context',
    internalFile: '__document__:UI ENV.Context.Focus',
    interface: 'secondInterface()',
  }));
  assert.equal(harness.controller.focus.interface, 'secondInterface()');
  assert.equal(harness.controller.workbenchView, 'main');
  assert.equal(new URL(harness.dom.window.location.href).searchParams.get('view'), null);

  await act(() => harness.controller.setWorkbenchView('demo'));
  assert.equal(harness.controller.workbenchView, 'demo');
  assert.equal(new URL(harness.dom.window.location.href).searchParams.get('view'), 'demo');
  assert.equal(harness.controller.focus.envName, 'Demo ENV');
  assert.equal(harness.controller.focus.domain, 'DemoDomain');
  assert.equal(harness.controller.focus.interface, 'demoOnly()');
  assert.notEqual(readPersistedFocus('isolated', 'main')?.interface, readPersistedFocus('isolated', 'demo')?.interface);

  await act(() => harness.controller.setDocsFocus({
    envName: 'Demo ENV',
    domain: 'DemoDomain',
    internalFile: '__document__:Demo ENV.DemoDomain.DemoAspect',
    interface: 'demoOnly()',
  }));
  await act(() => harness.controller.setWorkbenchView('main'));
  assert.equal(harness.controller.workbenchView, 'main');
  assert.equal(new URL(harness.dom.window.location.href).searchParams.get('view'), null);
  assert.equal(harness.controller.focus.envName, 'UI ENV');
  assert.equal(harness.controller.focus.domain, 'Context');
  assert.equal(harness.controller.focus.interface, 'secondInterface()');
  assert.equal(readPersistedFocus('isolated', 'demo')?.envName, 'Demo ENV');
});

test('compact focus and source tokens round-trip interface and file selection without exposing names', async t => {
  const harness = await mountController(t, ['share']);
  await loadProject(harness, 'share', makeDualViewProject('share'));
  await act(() => harness.controller.setDocsFocus({
    envName: 'UI ENV',
    domain: 'Context',
    internalFile: '__document__:UI ENV.Context.Focus',
    interface: 'secondInterface()',
  }));
  const sharedUrl = new URL(harness.dom.window.location.href);
  const focusId = sharedUrl.searchParams.get('focus');
  assert.match(focusId, /^f[a-f0-9]{16}$/);
  assert.equal(sharedUrl.searchParams.has('focusEnv'), false);
  assert.equal(sharedUrl.searchParams.has('focusDomain'), false);
  assert.equal(sharedUrl.searchParams.has('focusAspect'), false);
  assert.equal(sharedUrl.searchParams.has('focusInterface'), false);
  assert.equal(sharedUrl.search.includes('secondInterface'), false);
  assert.equal(sharedUrl.search.includes('UI ENV.Context.Focus'), false);

  const sourcePath = 'UI ENV/src/Context/focusToken.ts';
  const sourceId = focusToken('s', sourcePath);
  assert.match(sourceId, /^s[a-f0-9]{16}$/);
  assert.equal(focusToken('s', sourcePath), sourceId);
  assert.notEqual(focusToken('s', sourcePath), focusToken('s', 'UI ENV/src/Context/featureFocus.ts'));
  assert.notEqual(sourceId, focusId);

  harness.dom.window.history.replaceState(null, '', `/?project=share&focus=${focusId}`);
  harness.dom.window.localStorage.clear();
  await loadProject(harness, 'share', makeDualViewProject('share'));
  assert.equal(harness.controller.focus.envName, 'UI ENV');
  assert.equal(harness.controller.focus.domain, 'Context');
  assert.equal(harness.controller.focus.internalFile, '__document__:UI ENV.Context.Focus');
  assert.equal(harness.controller.focus.interface, 'secondInterface()');
  const restoredSource = ['UI ENV/src/Context/focusToken.ts', 'other.ts']
    .find(path => focusToken('s', path) === sourceId);
  assert.equal(restoredSource, sourcePath);
});

test('selecting an Aspect without an interface defaults to its first Interface Feature', async t => {
  const harness = await mountController(t, ['default-iface']);
  await loadProject(harness, 'default-iface', makeDualViewProject('default-iface'));
  await act(() => harness.controller.setDocsFocus({
    envName: 'UI ENV',
    domain: 'Context',
    internalFile: '__document__:UI ENV.Context.Focus',
  }));
  assert.equal(harness.controller.focus.interface, 'firstInterface()');
  assert.equal(harness.controller.documentView.ifaceSig, 'firstInterface()');

  await act(() => harness.controller.setDocsFocus({
    envName: 'UI ENV',
    domain: 'Context',
    internalFile: '__document__:UI ENV.Context.Focus',
    interface: 'missingInterface()',
  }));
  assert.equal(harness.controller.focus.interface, 'firstInterface()');
});

test('FocusInput carries env and optional domain, aspect, and interface into Focus updates', async t => {
  const harness = await mountController(t, ['focus-input']);
  await loadProject(harness, 'focus-input', makeDualViewProject('focus-input'));
  const input = {
    envName: 'UI ENV',
    domain: 'Context',
    internalFile: '__document__:UI ENV.Context.Focus',
    interface: 'secondInterface()',
  };
  await act(() => harness.controller.setDocsFocus(input));
  assert.equal(harness.controller.focus.envName, input.envName);
  assert.equal(harness.controller.focus.domain, input.domain);
  assert.equal(harness.controller.focus.internalFile, input.internalFile);
  assert.equal(harness.controller.focus.interface, input.interface);
  assert.equal('rev' in input, false);
});

test('WorkspaceFocus adds a revision counter on top of FocusInput fields', async t => {
  const harness = await mountController(t, ['workspace-focus']);
  await loadProject(harness, 'workspace-focus', makeDualViewProject('workspace-focus'));
  await act(() => harness.controller.setDocsFocus({
    envName: 'UI ENV',
    domain: 'Context',
    internalFile: '__document__:UI ENV.Context.Focus',
    interface: 'firstInterface()',
  }));
  const first = harness.controller.focus;
  assert.equal(typeof first.rev, 'number');
  assert.equal(first.envName, 'UI ENV');
  await act(() => harness.controller.setDocsFocus({
    envName: 'UI ENV',
    domain: 'Context',
    internalFile: '__document__:UI ENV.Context.Focus',
    interface: 'secondInterface()',
  }));
  assert.equal(harness.controller.focus.rev, first.rev + 1);
  assert.equal(harness.controller.focus.interface, 'secondInterface()');
});

test('DocumentNavigation exposes activeName, sectionId, ifaceSig, and designTab strings', () => {
  const environments = makeDualViewProject('nav').environments.filter(item => item.scope === 'main');
  const navigation = resolveDocumentNavigation(environments, {
    envName: 'UI ENV',
    domain: 'Context',
    internalFile: '__document__:UI ENV.Context.Focus',
    interface: 'secondInterface()',
    rev: 2,
  });
  assert.deepEqual(Object.keys(navigation).sort(), ['activeName', 'designTab', 'ifaceSig', 'sectionId']);
  assert.equal(navigation.activeName, 'UI ENV');
  assert.equal(navigation.sectionId, 'Context');
  assert.equal(navigation.ifaceSig, 'secondInterface()');
  assert.equal(navigation.designTab, '__document__:UI ENV.Context.Focus');
  for (const key of Object.keys(navigation)) assert.equal(typeof navigation[key], 'string');
});

test('useContextFocus reapplies mute markers when matching nodes are added later', async t => {
  const dom = new JSDOM('<div id="mount"></div>', { url: 'http://localhost/' });
  const saved = {
    window: globalThis.window,
    document: globalThis.document,
    MutationObserver: globalThis.MutationObserver,
    act: globalThis.IS_REACT_ACT_ENVIRONMENT,
  };
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  globalThis.MutationObserver = dom.window.MutationObserver;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const mount = dom.window.document.getElementById('mount');
  const root = createRoot(mount);
  function Probe() {
    const ref = useRef(null);
    useContextFocus(ref, {
      envName: 'UI ENV',
      domain: 'Context',
      interface: 'firstInterface()',
      rev: 1,
    });
    return React.createElement('section', { ref },
      React.createElement('button', {
        'data-env': 'UI ENV',
        'data-domain': 'Context',
        'data-interface': 'firstInterface()',
      }),
    );
  }
  t.after(async () => {
    await act(() => root.unmount());
    dom.window.close();
    globalThis.window = saved.window;
    globalThis.document = saved.document;
    globalThis.MutationObserver = saved.MutationObserver;
    globalThis.IS_REACT_ACT_ENVIRONMENT = saved.act;
  });
  await act(() => root.render(React.createElement(Probe)));
  const section = mount.querySelector('section');
  const late = dom.window.document.createElement('button');
  late.setAttribute('data-env', 'Backend ENV');
  late.setAttribute('data-domain', 'Context');
  late.setAttribute('data-interface', 'firstInterface()');
  await act(() => { section.appendChild(late); });
  assert.equal(late.getAttribute('data-focus-muted'), '1');
  assert.equal(section.querySelector('[data-env="UI ENV"]').hasAttribute('data-focus-muted'), false);
});

test('readFeatureFocus keeps only the last valid featureId from the search string', () => {
  const first = getFeatureId('alpha feature');
  const second = getFeatureId('beta feature');
  assert.deepEqual(readFeatureFocus(`?featureId=${first}&featureId=not-valid&featureId=${second}`), [second]);
  assert.deepEqual(readFeatureFocus('?featureId=bad&featureId=also-bad'), []);
  assert.deepEqual(readFeatureFocus(''), []);
});

test('writeFeatureFocus writes at most one featureId and clears the parameter when empty', () => {
  const url = new URL('http://localhost/?project=sample&featureId=old');
  const first = getFeatureId('alpha feature');
  const second = getFeatureId('beta feature');
  writeFeatureFocus(url, [first, second]);
  assert.equal(url.searchParams.get('featureId'), second);
  assert.equal(url.searchParams.getAll('featureId').length, 1);
  assert.equal(url.searchParams.get('project'), 'sample');
  writeFeatureFocus(url, []);
  assert.equal(url.searchParams.has('featureId'), false);
  assert.equal(url.searchParams.get('project'), 'sample');
});

test('focusToken prefixes a stable hex digest for interface or source values', () => {
  const iface = 'only-in-history(signature: string)';
  const path = 'UI ENV/src/Context/model.ts';
  assert.equal(focusToken('i', iface), focusToken('i', iface));
  assert.match(focusToken('i', iface), /^i[a-f0-9]{16}$/);
  assert.match(focusToken('s', path), /^s[a-f0-9]{16}$/);
  assert.notEqual(focusToken('i', iface), focusToken('s', iface));
  assert.notEqual(focusToken('i', iface), focusToken('i', `${iface} `));
});

test('useContextFocus updates matching nodes and clears mute markers when Focus is removed', async t => {
  const dom = new JSDOM('<div id="mount"></div>', { url: 'http://localhost/' });
  const saved = {
    window: globalThis.window,
    document: globalThis.document,
    MutationObserver: globalThis.MutationObserver,
    act: globalThis.IS_REACT_ACT_ENVIRONMENT,
  };
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  globalThis.MutationObserver = dom.window.MutationObserver;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const mount = dom.window.document.getElementById('mount');
  const root = createRoot(mount);
  const ref = React.createRef();
  const focusA = { envName: 'UI ENV', domain: 'Context', interface: 'firstInterface()', rev: 1 };
  const focusB = { envName: 'UI ENV', domain: 'Context', interface: 'secondInterface()', rev: 2 };
  const render = () => React.createElement('section', { ref },
    React.createElement('button', { 'data-env': 'UI ENV', 'data-domain': 'Context', 'data-interface': 'firstInterface()' }),
    React.createElement('button', { 'data-env': 'UI ENV', 'data-domain': 'Context', 'data-interface': 'secondInterface()' }),
  );
  function Probe({ focus }) {
    useContextFocus(ref, focus);
    return render();
  }
  t.after(async () => {
    await act(() => root.unmount());
    dom.window.close();
    globalThis.window = saved.window;
    globalThis.document = saved.document;
    globalThis.MutationObserver = saved.MutationObserver;
    globalThis.IS_REACT_ACT_ENVIRONMENT = saved.act;
  });

  await act(() => root.render(React.createElement(Probe, { focus: focusA })));
  const first = mount.querySelector('[data-interface="firstInterface()"]');
  const second = mount.querySelector('[data-interface="secondInterface()"]');
  assert.equal(first.hasAttribute('data-focus-muted'), false);
  assert.equal(second.getAttribute('data-focus-muted'), '1');

  await act(() => root.render(React.createElement(Probe, { focus: focusB })));
  assert.equal(first.getAttribute('data-focus-muted'), '1');
  assert.equal(second.hasAttribute('data-focus-muted'), false);

  await act(() => root.render(React.createElement(Probe, { focus: null })));
  assert.equal(first.hasAttribute('data-focus-muted'), false);
  assert.equal(second.hasAttribute('data-focus-muted'), false);
});
