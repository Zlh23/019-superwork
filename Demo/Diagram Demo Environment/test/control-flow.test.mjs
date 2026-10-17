import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ControlFlowView } from '../src/DiagramDemo/ControlFlowView.tsx';
import { JSDOM } from 'jsdom';
import { buildNormalReadFixture, buildWarningFixture } from '../src/DiagramDemo/engine/flowFixture.ts';
import { renderSceneSvg } from '../src/DiagramDemo/engine/scene/render/renderScene.ts';
import { bindPathSparkHover, buildTourSteps } from '../src/DiagramDemo/engine/pathSpark.ts';
import { sceneIndex } from '../src/DiagramDemo/engine/scene/render/sceneIndex.ts';
import { drawingElements } from '../src/DiagramDemo/engine/geometry/drawingElements.ts';

test('ControlFlowView shows scenario selector', () => {
  const html = renderToStaticMarkup(React.createElement(ControlFlowView));

  assert.ok(html.includes('aria-label="Scenario"'), 'Scenario selector with aria-label must exist');
  assert.ok(html.includes('value="normal"'), 'Normal scenario option must exist');
  assert.ok(html.includes('value="warning"'), 'Warning scenario option must exist');
  assert.ok(html.includes('value="error"'), 'Error scenario option must exist');
});

test('ControlFlowView does not show stage or event selectors', () => {
  const html = renderToStaticMarkup(React.createElement(ControlFlowView));

  assert.doesNotMatch(html, /aria-label="执行阶段"/, 'Old stage selector must not appear');
  assert.doesNotMatch(html, /aria-label="触发事件"/, 'Old event selector must not appear');
  assert.doesNotMatch(html, /接收请求|加载项目|解析结构|验证规则/, 'Old stage names must not appear');
});

test('buildTourSteps returns correct steps for each path', () => {
  const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
  global.document = dom.window.document;
  global.window = dom.window;
  if (typeof CSS === 'undefined') {
    global.CSS = { escape: (s) => s.replace(/([^\w-])/g, '\\$1') };
  }

  const normalTree = {
    kind: 'sequence',
    id: 'normal-root',
    pathId: 'normal',
    children: [
      { kind: 'message', id: 'm1' },
      { kind: 'message', id: 'm2' },
      { kind: 'message', id: 'm3' },
    ],
  };

  const warningTree = {
    kind: 'sequence',
    id: 'warning-root',
    pathId: 'warning',
    children: [
      { kind: 'message', id: 'w-w1' },
      { kind: 'message', id: 'w-w2' },
      { kind: 'message', id: 'w-w3' },
    ],
  };

  const rootTree = {
    kind: 'sequence',
    id: 'root',
    children: [normalTree, warningTree],
  };

  const normalScene = buildNormalReadFixture();
  const warningScene = buildWarningFixture();
  warningScene.messages = warningScene.messages.map(m => ({ ...m, id: 'w-' + m.id }));
  warningScene.activations = warningScene.activations.map(a => ({ ...a, id: 'w-' + a.id }));

  const combined = { ...normalScene };
  combined.messages = [...normalScene.messages, ...warningScene.messages];
  combined.activations = [...normalScene.activations, ...warningScene.activations];
  combined.drawingElements = drawingElements(combined);

  const svg = renderSceneSvg(combined, rootTree, {});
  dom.window.document.body.appendChild(svg);

  const normalSteps = buildTourSteps(svg, 'normal');
  assert.ok(normalSteps.length > 0, 'Normal path should have tour steps');

  const normalStepIds = normalSteps
    .filter(s => s.kind === 'move' && s.el)
    .map(s => s.el.getAttribute('data-id'));
  assert.ok(normalStepIds.some(id => id && id.startsWith('m')), 'Normal steps should reference m* messages');
  assert.ok(!normalStepIds.some(id => id && id.startsWith('w-')), 'Normal steps should not reference w-* messages');

  const warningSteps = buildTourSteps(svg, 'warning');
  assert.ok(warningSteps.length > 0, 'Warning path should have tour steps');

  const warningStepIds = warningSteps
    .filter(s => s.kind === 'move' && s.el)
    .map(s => s.el.getAttribute('data-id'));
  assert.ok(warningStepIds.some(id => id && id.startsWith('w-')), 'Warning steps should reference w-* messages');
  assert.ok(!warningStepIds.some(id => id && id.startsWith('m')), 'Warning steps should not reference m* messages');

  dom.window.document.body.removeChild(svg);
  dom.window.close();
});

test('hover tour binds to final rendered SVG after morph path', async () => {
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

  const normalScene = buildNormalReadFixture();
  const normalTree = {
    kind: 'sequence',
    id: 'root',
    pathId: 'normal',
    children: normalScene.messages.map(m => ({ kind: 'message', id: m.id })),
  };

  const svg = renderSceneSvg(normalScene, normalTree, {});
  dom.window.document.body.appendChild(svg);

  const unbind = bindPathSparkHover(svg);

  const idx = sceneIndex(svg);
  const messages = idx.byKind.get('message') || [];
  const normalMsg = messages.find(m => m.getAttribute('data-path-id') === 'normal');
  assert.ok(normalMsg, 'Must find a message with path-id normal');

  // Use pointerenter on the message directly (not pointerover which doesn't fire)
  normalMsg.dispatchEvent(new dom.window.Event('pointerenter', { bubbles: false }));

  let iterations = 0;
  while (rafCallbacks.size > 0 && iterations < 1000) {
    const callbacks = [...rafCallbacks.values()];
    rafCallbacks.clear();
    for (const cb of callbacks) { cb(); }
    iterations++;
  }
  await new Promise(resolve => setTimeout(resolve, 50));

  const sparkLayer = svg.querySelector('g.flow-spark-layer');
  assert.ok(sparkLayer, 'Spark layer must be created after pointerenter on final SVG');

  // Use pointerleave on the message directly
  normalMsg.dispatchEvent(new dom.window.Event('pointerleave', { bubbles: false, relatedTarget: svg }));

  iterations = 0;
  while (rafCallbacks.size > 0 && iterations < 1000) {
    const callbacks = [...rafCallbacks.values()];
    rafCallbacks.clear();
    for (const cb of callbacks) { cb(); }
    iterations++;
  }
  await new Promise(resolve => setTimeout(resolve, 50));

  const sparkAfterOut = svg.querySelector('g.flow-spark-layer');
  assert.ok(
    !sparkAfterOut || sparkAfterOut.children.length === 0,
    'Spark layer must be empty after pointerleave',
  );

  unbind();

  // Verify pointerenter after unbind doesn't create spark layer
  normalMsg.dispatchEvent(new dom.window.Event('pointerenter', { bubbles: false }));

  iterations = 0;
  while (rafCallbacks.size > 0 && iterations < 1000) {
    const callbacks = [...rafCallbacks.values()];
    rafCallbacks.clear();
    for (const cb of callbacks) { cb(); }
    iterations++;
  }
  await new Promise(resolve => setTimeout(resolve, 50));

  const sparkAfterRebind = svg.querySelector('g.flow-spark-layer');
  assert.ok(
    !sparkAfterRebind || sparkAfterRebind.children.length === 0,
    'Spark layer must not be created after unbind',
  );

  dom.window.document.body.removeChild(svg);
  dom.window.close();
});