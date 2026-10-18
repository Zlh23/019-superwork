import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { useContextFocus } from '../../../src/Context/useContextFocus.ts';

test('interface Focus dims non-matching full signatures, including whitespace-sensitive overloads', async t => {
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
    useContextFocus(ref, { envName: 'UI ENV', domain: 'API', interface: 'read(value: "a  b")' });
    return React.createElement('section', { ref },
      React.createElement('button', { 'data-env': 'UI ENV', 'data-domain': 'API', 'data-interface': 'read(value: "a b")' }),
      React.createElement('button', { 'data-env': 'UI ENV', 'data-domain': 'API', 'data-interface': 'read(value: "a  b")' }),
      React.createElement('button', { 'data-env': 'Backend ENV', 'data-domain': 'API', 'data-interface': 'read(value: "a  b")' }),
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
  const interfaces = mount.querySelectorAll('[data-interface]');
  assert.equal(interfaces[0].getAttribute('data-focus-muted'), '1');
  assert.equal(interfaces[1].hasAttribute('data-focus-muted'), false);
  assert.equal(interfaces[2].getAttribute('data-focus-muted'), '1');
});
