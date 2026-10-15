import assert from 'node:assert/strict';
import test from 'node:test';
import { matchAnchor } from '../../../src/Documents/components/PseudoDiagramConnectors.tsx';

function makeElement(attrs) {
  const el = { attrs, children: [] };
  el.getAttribute = function(name) { return this.attrs[name] || null; };
  el.setAttribute = function(name, value) { this.attrs[name] = value; };
  el.closest = function(selector) { return el; };
  return el;
}

function makeGroup(attrs) {
  return makeElement(attrs);
}

function makeAnchor(attrs) {
  return makeElement(attrs);
}

test('matchAnchor matches exact env + domain + interface identity', () => {
  const group = makeGroup({ 'data-interface': 'Backend ENV::Compiler::compile' });
  const anchor = makeAnchor({ 'data-env': 'Backend ENV', 'data-domain': 'Compiler', 'data-interface': 'Backend ENV::Compiler::compile' });
  assert.equal(matchAnchor(group, anchor, 'Backend ENV', 'Compiler'), true);
});

test('matchAnchor does not match different env', () => {
  const group = makeGroup({ 'data-interface': 'Backend ENV::Compiler::compile' });
  const anchor = makeAnchor({ 'data-env': 'UI ENV', 'data-domain': 'Compiler', 'data-interface': 'Backend ENV::Compiler::compile' });
  assert.equal(matchAnchor(group, anchor, 'Backend ENV', 'Compiler'), false);
});

test('matchAnchor does not match different domain', () => {
  const group = makeGroup({ 'data-interface': 'Backend ENV::Compiler::compile' });
  const anchor = makeAnchor({ 'data-env': 'Backend ENV', 'data-domain': 'Workspace', 'data-interface': 'Backend ENV::Compiler::compile' });
  assert.equal(matchAnchor(group, anchor, 'Backend ENV', 'Compiler'), false);
});

test('matchAnchor does not match different interface', () => {
  const group = makeGroup({ 'data-interface': 'Backend ENV::Compiler::compile' });
  const anchor = makeAnchor({ 'data-env': 'Backend ENV', 'data-domain': 'Compiler', 'data-interface': 'Backend ENV::Compiler::other' });
  assert.equal(matchAnchor(group, anchor, 'Backend ENV', 'Compiler'), false);
});

test('matchAnchor does not match when group interface is empty', () => {
  const group = makeGroup({});
  const anchor = makeAnchor({ 'data-env': 'Backend ENV', 'data-domain': 'Compiler', 'data-interface': 'Backend ENV::Compiler::compile' });
  assert.equal(matchAnchor(group, anchor, 'Backend ENV', 'Compiler'), false);
});

test('subscription setup invokes initial update and cleanup removes all listeners', async () => {
  // Stub window event listeners with removal tracking
  const listeners = new Map();
  const removedListeners = [];
  global.window = {
    addEventListener: (name, handler, opts) => {
      if (!listeners.has(name)) listeners.set(name, []);
      listeners.get(name).push({ name, handler, opts });
    },
    removeEventListener: (name, handler, opts) => {
      removedListeners.push({ name, handler, opts });
      if (listeners.has(name)) {
        const arr = listeners.get(name);
        const idx = arr.findIndex((l) => l.handler === handler);
        if (idx !== -1) arr.splice(idx, 1);
      }
    },
  };
  // Stub document
  global.document = { querySelector: () => null };
  // Stub ResizeObserver
  let observerDisconnected = false;
  global.ResizeObserver = class {
    observe() {}
    disconnect() { observerDisconnected = true; }
  };

  const { setupConnectorInvalidation } = await import('../../../src/Documents/components/PseudoDiagramConnectors.tsx');

  let invalidateCount = 0;
  let rootScrollListenersAdded = 0;
  let rootScrollListenersRemoved = 0;
  const root = {
    querySelector: () => null,
    addEventListener: (name) => {
      if (name === 'scroll') rootScrollListenersAdded++;
    },
    removeEventListener: (name) => {
      if (name === 'scroll') rootScrollListenersRemoved++;
    },
  };

  const cleanup = setupConnectorInvalidation(root, () => { invalidateCount++; });
  assert.equal(invalidateCount, 1, 'initial update invoked');

  // Verify listeners were added
  assert.ok(listeners.has('pseudo-diagram-connectors'), 'custom event listener added');
  assert.ok(listeners.has('scroll'), 'window scroll listener added');
  assert.equal(rootScrollListenersAdded, 1, 'root scroll listener added');

  // Cleanup
  cleanup();

  // Verify all listeners were removed
  assert.ok(removedListeners.some((l) => l.name === 'pseudo-diagram-connectors'), 'custom event listener removed');
  assert.ok(removedListeners.some((l) => l.name === 'scroll'), 'window scroll listener removed');
  assert.equal(rootScrollListenersRemoved, 1, 'root scroll listener removed');
  assert.equal(observerDisconnected, true, 'ResizeObserver disconnected on cleanup');
});