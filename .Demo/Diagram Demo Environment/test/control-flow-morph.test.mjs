import assert from 'node:assert/strict';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { buildNormalReadFixture, buildWarningFixture } from '../src/Demo Layout/engine/flowFixture.ts';
import { renderSceneSvg } from '../src/Demo Layout/engine/scene/render/renderScene.ts';
import { morphFlowSvg } from '../src/Demo Layout/engine/morphSvg.ts';
import { bindPathSparkHover } from '../src/Demo Layout/engine/pathSpark.ts';
import { sceneIndex } from '../src/Demo Layout/engine/scene/render/sceneIndex.ts';
import { fitSvgToHost } from '../src/Demo Layout/engine/fitSvg.ts';
import { finalizeSvgViewport } from '../src/Demo Layout/engine/scene/render/viewport.ts';

test('morphFlowSvg then bindPathSparkHover works on final SVG', async () => {
  const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>', {
    url: 'http://localhost',
    pretendToBeVisual: true,
  });
  global.document = dom.window.document;
  global.window = dom.window;
  global.SVGSVGElement = dom.window.SVGSVGElement;
  global.Element = dom.window.Element;
  global.Event = dom.window.Event;
  global.AbortController = dom.window.AbortController;
  global.getComputedStyle = dom.window.getComputedStyle;
  dom.window.matchMedia = () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} });
  if (typeof CSS === 'undefined') {
    global.CSS = { escape: (s) => s.replace(/([^\w-])/g, '\\$1') };
  }

  // Polyfill requestAnimationFrame/cancelAnimationFrame
  let rafCallbacks = new Map();
  let rafId = 0;
  global.requestAnimationFrame = (cb) => {
    rafId++;
    rafCallbacks.set(rafId, cb);
    return rafId;
  };
  global.cancelAnimationFrame = (id) => {
    rafCallbacks.delete(id);
  };

  function runRaf() {
    let iterations = 0;
    while (rafCallbacks.size > 0 && iterations < 1000) {
      const callbacks = [...rafCallbacks.values()];
      rafCallbacks.clear();
      for (const cb of callbacks) { cb(); }
      iterations++;
    }
  }

  // Setup host container
  const host = dom.window.document.createElement('div');
  host.style.position = 'relative';
  host.style.width = '800px';
  host.style.height = '480px';
  dom.window.document.body.appendChild(host);

  // Build and render first scene
  const scene1 = buildNormalReadFixture();
  const tree1 = {
    kind: 'sequence',
    id: 'root',
    pathId: 'normal',
    children: scene1.messages.map(m => ({ kind: 'message', id: m.id })),
  };
  const svg1 = renderSceneSvg(scene1, tree1, {});
  svg1.classList.add('flow-scene-svg');
  host.appendChild(svg1);
  finalizeSvgViewport(svg1, 12);
  fitSvgToHost(svg1, host, { contain: true });

  // Build and morph to second scene
  const scene2 = buildWarningFixture();
  const tree2 = {
    kind: 'sequence',
    id: 'root',
    pathId: 'warning',
    children: scene2.messages.map(m => ({ kind: 'message', id: m.id })),
  };
  const svg2 = renderSceneSvg(scene2, tree2, {});

  const signal = new AbortController().signal;
  const morphPromise = morphFlowSvg(host, svg2, (svg) => {
    finalizeSvgViewport(svg, 12);
    fitSvgToHost(svg, host, { contain: true });
  }, { signal });

  // Run RAF frames to complete morph
  runRaf();
  await new Promise(resolve => setTimeout(resolve, 500));
  runRaf();

  // Wait for morph to complete
  await morphPromise;
  runRaf();

  // After morph, bind hover tour to final SVG
  const finalSvg = host.querySelector('svg[data-kind="flow-scene"]');
  assert.ok(finalSvg, 'Final SVG must exist after morph');

  const unbind = bindPathSparkHover(finalSvg);

  // Find a message on the warning path
  const idx = sceneIndex(finalSvg);
  const messages = idx.byKind.get('message') || [];
  const warningMsg = messages.find(m => m.getAttribute('data-path-id') === 'warning');
  assert.ok(warningMsg, 'Must find a warning path message');

  warningMsg.dispatchEvent(new dom.window.Event('pointerenter', { bubbles: false }));
  runRaf();
  await new Promise(resolve => setTimeout(resolve, 100));

  // Verify spark layer is created
  const sparkLayer = finalSvg.querySelector('g.flow-spark-layer');
  assert.ok(sparkLayer, 'Spark layer must be created after pointerover on final SVG after morph');

  warningMsg.dispatchEvent(new dom.window.Event('pointerleave', { bubbles: false, relatedTarget: finalSvg }));
  runRaf();
  await new Promise(resolve => setTimeout(resolve, 100));

  // Verify spark layer is cleared
  const sparkAfterOut = finalSvg.querySelector('g.flow-spark-layer');
  assert.ok(
    !sparkAfterOut || sparkAfterOut.children.length === 0,
    'Spark layer must be empty after pointerout',
  );

  unbind();
  dom.window.document.body.removeChild(host);
  dom.window.close();
});