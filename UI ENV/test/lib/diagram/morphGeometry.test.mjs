import test from "node:test";
import assert from "node:assert/strict";
import { screenDeltaToLocal } from "../../../src/Diagram/morphGeometry.ts";

test("FLIP starts at the old screen position at reduced and enlarged SVG scales", () => {
  for (const scale of [0.25, 0.61, 1, 2]) {
    const old = { x: 500, y: 350 };
    const next = { x: 550, y: 390 };
    const delta = screenDeltaToLocal(old.x - next.x, old.y - next.y,
      { a: scale, b: 0, c: 0, d: scale });
    assert.equal(next.x + delta.dx * scale, old.x);
    assert.equal(next.y + delta.dy * scale, old.y);
  }
});

test("FLIP vector handles a transformed parent without adding its translation", () => {
  const matrix = { a: 0, b: 2, c: -0.5, d: 0 };
  const delta = screenDeltaToLocal(30, -20, matrix);
  assert.equal(matrix.a * delta.dx + matrix.c * delta.dy, 30);
  assert.equal(matrix.b * delta.dx + matrix.d * delta.dy, -20);
});

import { executionRevealRanks } from '../../../src/Diagram/morphGeometry.ts';
test('reveal index follows backend order and distinguishes stays from equal element IDs', () => {
  let reads=0;
  const element=data=>({getAttribute:name=>{reads++;return data[name]||null;}});
  const second=element({'data-id':'b'}),first=element({'data-id':'a'}),duplicate=element({'data-id':'a'}),stay=element({'data-stay-id':'a'});
  const tree={kind:'sequence',id:'root',children:[{kind:'message',id:'a'},{kind:'stay',id:'a'},{kind:'message',id:'b'}]};
  const ranks=executionRevealRanks([second,stay,duplicate,first],tree);
  assert.deepEqual([ranks.get(first),ranks.get(duplicate),ranks.get(stay),ranks.get(second)],[0,0,1,2]);
  assert.equal(reads,8,'属性只读取一次索引，不随执行节点反复扫描');
});

import { groupRevealRanks } from '../../../src/Diagram/morphGeometry.ts';
test('reveal batches preserve all targets including unranked decorations', () => {
  const first={},same={},other={},decoration={};
  const grouped=groupRevealRanks(new Map([[first,0],[other,1],[same,0],[decoration,Infinity]]));
  assert.deepEqual(grouped.get(0),[first,same]);
  assert.deepEqual(grouped.get(1),[other]);
  assert.deepEqual(grouped.get(Infinity),[decoration]);
});
