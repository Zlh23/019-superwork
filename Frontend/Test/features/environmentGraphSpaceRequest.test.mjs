import test from 'node:test';
import assert from 'node:assert/strict';
import { environmentGraphSpaceRequest } from '../../src/ProjectExplorer/components/environmentGraphSpaceRequest.ts';

const graph = {
  id: 'environment-graph',
  children: [
    { id: 'peer-environment:reports', width: 150, height: 64, children: [{ id: 'peer-interface:peer-environment%3Areports:reports-api', width: 100, height: 28, superworkBoundary: true }] },
    { id: 'peer-external-environment:mail', width: 150, height: 64, children: [{ id: 'peer-interface:peer-external-environment%3Amail:mail%3Asend', width: 100, height: 28, superworkBoundary: true }] },
    { id: 'environment-frame', width: 420, height: 260, children: [
      { id: 'domain:project-data', width: 180, height: 140, children: [
        { id: 'interface:shared', width: 140, height: 28, superworkTitle: 'Shared service', superworkBoundary: true },
        { id: 'interface:unused', width: 110, height: 28, superworkTitle: 'Unused Interface' },
      ] },
      { id: 'domain:validation', width: 180, height: 100, children: [{ id: 'interface:validation-api', width: 140, height: 28 }] },
    ], edges: [
      { id: 'internal-consumer', sources: ['interface:shared'], targets: ['domain:validation'] },
    ] },
  ],
  edges: [
    { id: 'peer-reports', sources: ['interface:shared'], targets: ['peer-interface:peer-environment%3Areports:reports-api'] },
    { id: 'peer-mail', sources: ['interface:shared'], targets: ['peer-interface:peer-external-environment%3Amail:mail%3Asend'] },
  ],
};

function graphNodes(root) {
  return [root, ...(root.children || []).flatMap(graphNodes)];
}

function graphEdges(root) {
  return [...(root.edges || []), ...(root.children || []).flatMap(graphEdges)];
}

test('019 Environment input becomes a 021 Environment worker request with explicit fan-out junctions', () => {
  const source = structuredClone(graph);
  const before = structuredClone(source);
  const request = environmentGraphSpaceRequest(source, { width: 720, height: 360 });
  const candidate = request.candidates[0];
  const originalEdges = graphEdges(source);
  const actualEdges = graphEdges(candidate);
  const originalNodes = graphNodes(source);
  const actualNodes = graphNodes(candidate);

  assert.equal(request.mode, 'environment');
  assert.deepEqual(request.viewport, { width: 720, height: 360 });
  assert.equal(request.options.strategy, 'environment-obstacle-routing');
  const frame = candidate.children.find(node => node.id === 'environment-frame');
  assert.deepEqual([frame.width, frame.height], [720, 360], 'the fixed Environment boundary matches the measured viewport');
  assert.deepEqual(source, before, 'building the worker request does not mutate 019 layout input');

  const originalBySource = new Map();
  for (const edge of originalEdges) {
    const sourceId = edge.sources?.[0];
    if (!sourceId?.startsWith('interface:') && !sourceId?.startsWith('external-provider-interface:')) continue;
    originalBySource.set(sourceId, [...(originalBySource.get(sourceId) || []), edge]);
  }
  const fanouts = [...originalBySource].filter(([, edges]) => edges.length > 1);
  assert.equal(fanouts.length, 1, 'fixture exercises one Interface routed to multiple targets across graph scopes');

  for (const [sourceId, branches] of fanouts) {
    const junctionId = `interface-junction:${encodeURIComponent(sourceId)}`;
    const trunkId = `interface-fanout-trunk:${encodeURIComponent(sourceId)}`;
    const junction = actualNodes.find(node => node.id === junctionId);
    assert.ok(junction, `a visible route junction is present for ${sourceId}`);
    assert.equal(junction.superworkJunctionSource, sourceId);
    assert.equal(junction.graphBoundary, true, 'a shared boundary Interface retains its modeled channel through the generated junction');
    const trunk = actualEdges.filter(edge => edge.id === trunkId);
    assert.equal(trunk.length, 1, `one shared trunk is created for ${sourceId}`);
    assert.deepEqual(trunk[0].sources, [sourceId]);
    assert.deepEqual(trunk[0].targets, [junctionId]);
    for (const branch of branches) {
      const routed = actualEdges.find(edge => edge.id === branch.id);
      assert.ok(routed, `relationship ${branch.id} remains a distinct branch`);
      assert.deepEqual(routed.sources, [junctionId]);
      assert.deepEqual(routed.targets, branch.targets);
    }
  }

  const expectedEdgeCount = originalEdges.length + fanouts.length;
  assert.equal(actualEdges.length, expectedEdgeCount, 'only one trunk edge is added per fan-out Interface');
  assert.ok(actualNodes.some(node => node.id === 'environment-frame'), 'the Environment boundary stays in the 021 input');
  assert.ok(actualNodes.some(node => node.id?.startsWith('domain:')), 'all declared Domains stay in the 021 input');
  assert.ok(actualNodes.some(node => node.id === 'interface:unused'), 'an unconnected Interface remains in the 021 input');
  assert.ok(actualNodes.find(node => node.id === 'peer-environment:reports').children[0].graphPortConstraint.side === 'left', 'a peer consuming a local Interface exposes its Port toward the frame when placed on the right');
  for (const sourceNode of originalNodes) {
    if (sourceNode.id?.startsWith('interface:') || sourceNode.id?.startsWith('external-provider-interface:')) {
      assert.ok(actualNodes.some(node => node.id === sourceNode.id), `unconnected and connected Interface ${sourceNode.id} stays visible`);
    }
  }
});
