import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { useProjectWorkspace } from '../../../src/ProjectData/useProjectWorkspace.ts';

const projectPayload = name => ({
  project: { id: name, name, descriptionMarkdown: `About ${name}`, startupInstructionsMarkdown: '', projectGraph: { domains: [] } },
  environments: [], rootErrors: [], rootWarnings: [],
});

async function mount(t, url = 'http://localhost/', initialProjects = [{ id: 'alpha', name: 'Alpha' }], strict = false) {
  const dom = new JSDOM('<div id="root"></div>', { url });
  const saved = { window: globalThis.window, document: globalThis.document, localStorage: globalThis.localStorage, fetch: globalThis.fetch, EventSource: globalThis.EventSource, act: globalThis.IS_REACT_ACT_ENVIRONMENT };
  globalThis.window = dom.window; globalThis.document = dom.window.document; globalThis.localStorage = dom.window.localStorage; globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const requests = [];
  globalThis.fetch = async url => {
    const target = new URL(url, 'http://localhost');
    requests.push(target);
    if (target.pathname === '/api/projects') return Response.json({ projects: initialProjects });
    return Response.json(projectPayload(target.searchParams.get('name')));
  };
  const sources = [];
  globalThis.EventSource = class {
    constructor(url) { this.url = url; this.listeners = new Map(); sources.push(this); }
    addEventListener(type, listener) { this.listeners.set(type, listener); }
    close() { this.closed = true; }
    emit(type, value) { this.listeners.get(type)?.({ data: JSON.stringify(value) }); }
  };
  let workspace;
  function Probe() { workspace = useProjectWorkspace(initialProjects); return null; }
  const root = createRoot(dom.window.document.getElementById('root'));
  await act(() => root.render(strict
    ? React.createElement(React.StrictMode, null, React.createElement(Probe))
    : React.createElement(Probe)));
  t.after(async () => { await act(() => root.unmount()); dom.window.close(); Object.assign(globalThis, saved); });
  return { dom, requests, sources, get workspace() { return workspace; } };
}

test('project URL selects and loads the matching complete snapshot', async t => {
  const harness = await mount(t, 'http://localhost/?project=alpha');
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
  assert.equal(harness.workspace.selected, 'alpha');
  assert.equal(harness.workspace.project.project.name, 'alpha');
  assert.equal(harness.workspace.project.environments.length, 0);
  assert.equal(harness.workspace.loading, false);
  assert.equal(harness.requests[0].pathname, '/api/project');
});

test('SSE ready and initial snapshot do not trigger a duplicate project request', async t => {
  const harness = await mount(t, 'http://localhost/?project=alpha');
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
  await act(async () => {
    harness.sources.at(-1).emit('ready', { type: 'ready', project: 'alpha' });
    harness.sources.at(-1).emit('snapshot', { type: 'snapshot', project: 'alpha', areas: ['workspace', 'roadmap', 'tests'] });
    await new Promise(resolve => setTimeout(resolve, 150));
  });
  assert.equal(harness.requests.filter(request => request.pathname === '/api/project').length, 1);
});

test('Strict Mode effect replay still loads the project selected by the URL', async t => {
  const harness = await mount(t, 'http://localhost/?project=alpha', undefined, true);
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
  assert.equal(harness.workspace.selected, 'alpha');
  assert.equal(harness.workspace.project?.project.name, 'alpha');
  assert.equal(harness.workspace.loading, false);
  assert.equal(harness.requests.filter(request => request.pathname === '/api/project').length, 2);
});

test('project selection invalidates a previous in-flight response and updates the URL', async t => {
  const harness = await mount(t);
  const pending = new Map();
  globalThis.fetch = url => new Promise(resolve => pending.set(new URL(url, 'http://localhost').searchParams.get('name'), resolve));
  let first; let second;
  await act(() => { first = harness.workspace.requestProjectSnapshot('alpha'); second = harness.workspace.requestProjectSnapshot('beta'); });
  await act(async () => { pending.get('beta')(Response.json(projectPayload('beta'))); await second; });
  await act(async () => { pending.get('alpha')(Response.json(projectPayload('alpha'))); await first; });
  assert.equal(harness.workspace.selected, 'beta');
  assert.equal(harness.workspace.project.project.name, 'beta');
  assert.equal(new URL(harness.dom.window.location.href).searchParams.get('project'), 'beta');
});

test('project change events reload the selected snapshot and increment the source revision', async t => {
  const harness = await mount(t, 'http://localhost/?project=alpha');
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
  const before = harness.workspace.liveRevision;
  await act(async () => {
    harness.sources.at(-1).emit('change', { type: 'change', project: 'alpha', areas: ['workspace'] });
    await new Promise(resolve => setTimeout(resolve, 150));
  });
  assert.equal(harness.workspace.liveRevision, before + 1);
  assert.equal(harness.requests.filter(request => request.pathname === '/api/project').length, 2);
});

test('switching projects cancels a pending refresh event from the previous project', async t => {
  const harness = await mount(t, 'http://localhost/?project=alpha', [
    { id: 'alpha', name: 'Alpha' },
    { id: 'beta', name: 'Beta' },
  ]);
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
  const before = harness.workspace.liveRevision;
  await act(async () => {
    harness.sources.at(-1).emit('change', { type: 'change', project: 'alpha', areas: ['workspace'] });
    await harness.workspace.requestProjectSnapshot('beta');
    await new Promise(resolve => setTimeout(resolve, 150));
  });
  assert.equal(harness.workspace.selected, 'beta');
  assert.equal(harness.workspace.project.project.name, 'beta');
  assert.equal(harness.workspace.liveRevision, before);
  assert.equal(harness.requests.filter(request => request.pathname === '/api/project').length, 2);
});
