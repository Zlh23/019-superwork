import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { useProjectWorkspace } from '../../../../Frontend/src/WorkspaceLayout/useProjectWorkspace.ts';

test('a late snapshot response cannot overwrite a newer project selection', async t => {
  const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost/' });
  const saved = { window: globalThis.window, document: globalThis.document, localStorage: globalThis.localStorage, fetch: globalThis.fetch, act: globalThis.IS_REACT_ACT_ENVIRONMENT };
  globalThis.window = dom.window; globalThis.document = dom.window.document; globalThis.localStorage = dom.window.localStorage; globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const requests = new Map();
  globalThis.fetch = url => new Promise(resolve => requests.set(new URL(url, 'http://localhost').searchParams.get('name'), resolve));
  let workspace;
  function Probe() { workspace = useProjectWorkspace([]); return null; }
  const root = createRoot(dom.window.document.getElementById('root'));
  t.after(async () => { await act(() => root.unmount()); dom.window.close(); Object.assign(globalThis, saved); });
  await act(() => root.render(React.createElement(Probe)));
  let older; let newer;
  await act(() => { older = workspace.requestProjectSnapshot('older'); newer = workspace.requestProjectSnapshot('newer'); });
  const payload = name => ({ project: { id: name, name, purposeMarkdown: '', startupInstructionsMarkdown: '', projectGraph: {} }, environments: [], rootErrors: [], rootWarnings: [] });
  await act(async () => { requests.get('newer')(Response.json(payload('newer'))); await newer; });
  await act(async () => { requests.get('older')(Response.json(payload('older'))); await older; });
  assert.equal(workspace.selected, 'newer');
  assert.equal(workspace.project.project.name, 'newer');
  assert.equal(workspace.loading, false);
});
