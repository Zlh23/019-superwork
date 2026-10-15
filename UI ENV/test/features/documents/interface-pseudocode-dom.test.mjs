import assert from 'node:assert/strict';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { PseudoDiagramConnectors } from '../../../src/Documents/components/PseudoDiagramConnectors.tsx';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

function setupDom() {
  const dom = new JSDOM(`
    <!DOCTYPE html>
    <html><body>
    <div id="workbench-split" class="workbench-split" style="width:800px;height:400px;position:relative;">
      <div id="left-panel" class="docs-panel" style="width:400px;height:100%;">
        <div id="doc-container" data-env="Backend ENV" data-domain="Compiler">
          <section class="interface-pseudo-group" data-group="0" data-interface="Backend ENV::Compiler::compile">
            <ul><li>step text</li></ul>
          </section>
        </div>
      </div>
      <div id="right-panel" class="diagram-panel" style="width:400px;height:100%;">
        <div class="flow-svg-host" style="width:400px;height:400px;">
          <svg id="scene-svg" width="400" height="400" style="position:relative;">
          </svg>
        </div>
      </div>
    </div>
    </body></html>
  `);
  global.window = dom.window;
  global.document = dom.window.document;
  global.getComputedStyle = dom.window.getComputedStyle;
  global.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  return dom;
}

function teardownDom(dom) {
  global.window.close();
  delete global.window;
  delete global.document;
  delete global.getComputedStyle;
  delete global.ResizeObserver;
}

test('connector renders for exact env + domain + interface identity', async () => {
  const dom = setupDom();
  try {
    const root = document.getElementById('workbench-split');
    const svg = document.getElementById('scene-svg');

    const anchor = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    anchor.setAttribute('data-kind', 'interface-expand-anchor');
    anchor.setAttribute('data-group', '0');
    anchor.setAttribute('data-env', 'Backend ENV');
    anchor.setAttribute('data-domain', 'Compiler');
    anchor.setAttribute('data-interface', 'Backend ENV::Compiler::compile');
    anchor.setAttribute('cx', '300');
    anchor.setAttribute('cy', '200');
    anchor.setAttribute('r', '5');
    svg.appendChild(anchor);

    const container = document.createElement('div');
    root.appendChild(container);
    const reactRoot = createRoot(container);

    await act(async () => {
      reactRoot.render(React.createElement(PseudoDiagramConnectors));
    });

    const overlay = root.querySelector('.pseudo-diagram-connectors');
    assert.ok(overlay, 'connector overlay created');
    const connectors = overlay.querySelectorAll('[data-kind="pseudo-diagram-connector"]');
    assert.equal(connectors.length, 1, 'one connector for exact match');
    assert.ok(connectors[0].getAttribute('d'), 'connector path has geometry');

    await act(async () => {
      reactRoot.unmount();
    });
  } finally {
    teardownDom(dom);
  }
});

test('connector disappears when anchor identity changes via invalidation', async () => {
  const dom = setupDom();
  try {
    const root = document.getElementById('workbench-split');
    const svg = document.getElementById('scene-svg');

    const anchor = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    anchor.setAttribute('data-kind', 'interface-expand-anchor');
    anchor.setAttribute('data-group', '0');
    anchor.setAttribute('data-env', 'Backend ENV');
    anchor.setAttribute('data-domain', 'Compiler');
    anchor.setAttribute('data-interface', 'Backend ENV::Compiler::compile');
    anchor.setAttribute('cx', '300');
    anchor.setAttribute('cy', '200');
    anchor.setAttribute('r', '5');
    svg.appendChild(anchor);

    const container = document.createElement('div');
    root.appendChild(container);
    const reactRoot = createRoot(container);

    // Initial render creates connector
    await act(async () => {
      reactRoot.render(React.createElement(PseudoDiagramConnectors));
    });

    const overlay = root.querySelector('.pseudo-diagram-connectors');
    assert.ok(overlay, 'overlay exists');
    let connectors = overlay.querySelectorAll('[data-kind="pseudo-diagram-connector"]');
    assert.equal(connectors.length, 1, 'connector rendered initially');

    // Change anchor identity and trigger invalidation
    anchor.setAttribute('data-interface', 'Backend ENV::Compiler::differentMethod');
    await act(async () => {
      global.window.dispatchEvent(new dom.window.CustomEvent('pseudo-diagram-connectors'));
    });

    // Connector should now be gone due to mismatch
    connectors = overlay.querySelectorAll('[data-kind="pseudo-diagram-connector"]');
    assert.equal(connectors.length, 0, 'connector removed after invalidation with changed identity');

    await act(async () => {
      reactRoot.unmount();
    });
  } finally {
    teardownDom(dom);
  }
});

test('no connector when interface does not match', async () => {
  const dom = setupDom();
  try {
    const root = document.getElementById('workbench-split');
    const svg = document.getElementById('scene-svg');

    const anchor = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    anchor.setAttribute('data-kind', 'interface-expand-anchor');
    anchor.setAttribute('data-group', '0');
    anchor.setAttribute('data-env', 'Backend ENV');
    anchor.setAttribute('data-domain', 'Compiler');
    anchor.setAttribute('data-interface', 'Backend ENV::Compiler::otherMethod');
    anchor.setAttribute('cx', '300');
    anchor.setAttribute('cy', '200');
    anchor.setAttribute('r', '5');
    svg.appendChild(anchor);

    const container = document.createElement('div');
    root.appendChild(container);
    const reactRoot = createRoot(container);

    await act(async () => {
      reactRoot.render(React.createElement(PseudoDiagramConnectors));
    });

    const overlay = root.querySelector('.pseudo-diagram-connectors');
    if (overlay) {
      const connectors = overlay.querySelectorAll('[data-kind="pseudo-diagram-connector"]');
      assert.equal(connectors.length, 0, 'no connector for non-matching interface');
    }

    await act(async () => {
      reactRoot.unmount();
    });
  } finally {
    teardownDom(dom);
  }
});

test('no connector when domain does not match', async () => {
  const dom = setupDom();
  try {
    const root = document.getElementById('workbench-split');
    const svg = document.getElementById('scene-svg');

    const anchor = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    anchor.setAttribute('data-kind', 'interface-expand-anchor');
    anchor.setAttribute('data-group', '0');
    anchor.setAttribute('data-env', 'Backend ENV');
    anchor.setAttribute('data-domain', 'Workspace');
    anchor.setAttribute('data-interface', 'Backend ENV::Compiler::compile');
    anchor.setAttribute('cx', '300');
    anchor.setAttribute('cy', '200');
    anchor.setAttribute('r', '5');
    svg.appendChild(anchor);

    const container = document.createElement('div');
    root.appendChild(container);
    const reactRoot = createRoot(container);

    await act(async () => {
      reactRoot.render(React.createElement(PseudoDiagramConnectors));
    });

    const overlay = root.querySelector('.pseudo-diagram-connectors');
    if (overlay) {
      const connectors = overlay.querySelectorAll('[data-kind="pseudo-diagram-connector"]');
      assert.equal(connectors.length, 0, 'no connector for non-matching domain');
    }

    await act(async () => {
      reactRoot.unmount();
    });
  } finally {
    teardownDom(dom);
  }
});

test('unmount removes overlay and listeners', async () => {
  const dom = setupDom();
  try {
    const root = document.getElementById('workbench-split');
    const svg = document.getElementById('scene-svg');

    const anchor = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    anchor.setAttribute('data-kind', 'interface-expand-anchor');
    anchor.setAttribute('data-group', '0');
    anchor.setAttribute('data-env', 'Backend ENV');
    anchor.setAttribute('data-domain', 'Compiler');
    anchor.setAttribute('data-interface', 'Backend ENV::Compiler::compile');
    anchor.setAttribute('cx', '300');
    anchor.setAttribute('cy', '200');
    anchor.setAttribute('r', '5');
    svg.appendChild(anchor);

    const container = document.createElement('div');
    root.appendChild(container);
    const reactRoot = createRoot(container);

    await act(async () => {
      reactRoot.render(React.createElement(PseudoDiagramConnectors));
    });

    const overlayBefore = root.querySelector('.pseudo-diagram-connectors');
    assert.ok(overlayBefore, 'overlay exists before unmount');

    await act(async () => {
      reactRoot.unmount();
    });

    const overlayAfter = root.querySelector('.pseudo-diagram-connectors');
    assert.ok(!overlayAfter, 'overlay removed after unmount');
  } finally {
    teardownDom(dom);
  }
});