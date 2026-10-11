import test from 'node:test';
import assert from 'node:assert/strict';
import { el, eventInTag, eventOutTag, arrowMarker, drawActorBox } from '../../../../src/Diagram/scene/render/primitives.ts';
import { sceneToHost, captureSceneMapper } from '../../../../src/Diagram/scene/render/viewport.ts';

class SvgNode {
  constructor(namespace, name) { this.namespace = namespace; this.name = name; this.attrs = {}; this.children = []; this.style = {}; this.listeners = {}; }
  setAttribute(key, value) { this.attrs[key] = value; }
  appendChild(child) { this.children.push(child); }
  addEventListener(name, callback) { this.listeners[name] = callback; }
}

test('SVG creation preserves namespace, numeric zero, false and identity attributes', () => {
  const original = globalThis.document;
  globalThis.document = { createElementNS: (ns, name) => new SvgNode(ns, name) };
  try {
    const node = el('path', { x: 0, 'data-self-loop': false, 'data-id': 'call:validate', d: 'M 0 0 L 10 5' });
    assert.equal(node.namespace, 'http://www.w3.org/2000/svg');
    assert.deepEqual(node.attrs, { x: '0', 'data-self-loop': 'false', 'data-id': 'call:validate', d: 'M 0 0 L 10 5' });
    const marker = arrowMarker('return', '#fff');
    assert.equal(marker.attrs.orient, 'auto-start-reverse');
    assert.equal(marker.attrs.refX, '9');
    for (const [io, draw] of [['in', eventInTag], ['out', eventOutTag]]) {
      const tag = draw(120, 50, '  Payload  ', '#fff', { fontSize: 14 });
      assert.equal(tag.attrs['data-kind'], `event-${io}-tag`);
      assert.equal(tag.children[0].name, 'path');
      assert.equal(tag.children[1].textContent, 'Payload');
      assert.equal(tag.children[1].attrs.x, '120');
      assert.equal(tag.children[1].attrs.y, '50');
      assert.equal(draw(120, 50, '', '#fff').children.length, 1);
    }
    const root = el('svg'), click = () => {};
    drawActorBox(root, { x: 10, y: 20, width: 60, height: 30 }, 'Compiler', '#aaa', 40, { actorId: 'backend/compiler', role: 'header', envId: 'Backend ENV', domain: 'Compiler', onClick: click });
    assert.equal(root.children[0].attrs['data-id'], 'backend/compiler');
    assert.equal(root.children[0].attrs['data-morph-base'], undefined);
    assert.equal(root.children[0].listeners.click, click);
    assert.equal(root.children[0].children[0].attrs.width, '60');
  } finally { globalThis.document = original; }
});

test('Overlay mapping uses screen transform and tolerates unavailable or invalid geometry', () => {
  const svg = { getScreenCTM: () => ({}), createSVGPoint: () => ({ matrixTransform() { return { x: this.x * 2 + 100, y: this.y * 2 + 200 }; } }) };
  const host = { getBoundingClientRect: () => ({ left: 20, top: 30 }) };
  assert.deepEqual(sceneToHost(svg, host, 10, 15), { x: 100, y: 200 });
  assert.deepEqual(sceneToHost(svg, host, NaN, 15), { x: 0, y: 0 });
  assert.deepEqual(sceneToHost({ getScreenCTM: () => null }, host, 10, 15), { x: 10, y: 15 });
});

test('Overlay mapper measures the host and screen transform once per layout pass',()=>{
  let transforms=0, bounds=0;
  const svg={getScreenCTM:()=>{transforms++;return {};},createSVGPoint:()=>({x:0,y:0,matrixTransform(){return {x:this.x+20,y:this.y+30};}})};
  const host={getBoundingClientRect:()=>{bounds++;return {left:5,top:10};}};
  const map=captureSceneMapper(svg,host);
  assert.deepEqual(map(1,2),{x:16,y:22});
  assert.deepEqual(map(3,4),{x:18,y:24});
  assert.equal(transforms,1);
  assert.equal(bounds,1);
});
