import assert from 'node:assert/strict';
import test from 'node:test';
import { buildNormalReadFixture, buildWarningFixture, buildErrorFixture } from '../src/DiagramDemo/engine/flowFixture.ts';
import { buildExecutionTree } from '../src/DiagramDemo/engine/executionTree.ts';

test('buildExecutionTree produces correct tree for normal path', () => {
  const scene = buildNormalReadFixture();
  const tree = buildExecutionTree(scene);

  // Root structure
  assert.equal(tree.kind, 'sequence');
  assert.equal(tree.id, 'root');
  assert.equal(tree.pathId, undefined);
  assert.equal(tree.children.length, 1);

  // Path node
  const pathNode = tree.children[0];
  assert.equal(pathNode.kind, 'sequence');
  assert.equal(pathNode.id, 'path-normal');
  assert.equal(pathNode.pathId, 'normal');

  // Children: 4 stay nodes + 8 message nodes = 12 total
  const children = pathNode.children;
  assert.equal(children.length, 12, 'Path must have 12 children (4 stay + 8 message)');

  // Verify stay node count
  const stayNodes = children.filter(c => c.kind === 'stay');
  assert.equal(stayNodes.length, 4, 'Must have 4 stay nodes for gateway, workspace, projectDocs, fileRules');

  // Verify message count
  const msgNodes = children.filter(c => c.kind === 'message');
  assert.equal(msgNodes.length, 8, 'Must have 8 message nodes');

  // Verify y-ordering: items must be non-decreasing by their y position
  const itemsWithY = children.map((c) => {
    let y = 0;
    if (c.kind === 'message') {
      const msg = scene.messages.find(m => m.id === c.id);
      y = msg?.y ?? 0;
    } else if (c.kind === 'stay') {
      const act = scene.activations.find(a => a.stayId === c.id);
      y = act?.box.y ?? 0;
    }
    return { y, node: c };
  });

  for (let i = 1; i < itemsWithY.length; i++) {
    assert.ok(itemsWithY[i].y >= itemsWithY[i - 1].y,
      `Item at index ${i} must not precede item at ${i - 1} in y order`);
  }

  // First item at y=100: m1 and stay-gw both have y=100, sort is stable (msgs inserted first)
  assert.ok(itemsWithY[0].node.id === 'm1' || itemsWithY[0].node.id === 'stay-gw',
    'First item at y=100 must be m1 or stay-gw');
});

test('buildExecutionTree produces correct tree for warning path', () => {
  const scene = buildWarningFixture();
  const tree = buildExecutionTree(scene);

  const pathNode = tree.children[0];
  assert.equal(pathNode.pathId, 'warning');

  const children = pathNode.children;
  const stayNodes = children.filter(c => c.kind === 'stay');
  assert.equal(stayNodes.length, 4, 'Warning path must have 4 stay nodes');

  const msgNodes = children.filter(c => c.kind === 'message');
  assert.equal(msgNodes.length, 8, 'Warning path must have 8 message nodes');
});

test('buildExecutionTree produces correct tree for error path', () => {
  const scene = buildErrorFixture();
  const tree = buildExecutionTree(scene);

  const pathNode = tree.children[0];
  assert.equal(pathNode.pathId, 'error');

  const children = pathNode.children;
  const stayNodes = children.filter(c => c.kind === 'stay');
  assert.equal(stayNodes.length, 3, 'Error path must have 3 stay nodes (no fileRules)');

  const msgNodes = children.filter(c => c.kind === 'message');
  assert.equal(msgNodes.length, 6, 'Error path must have 6 message nodes');
});