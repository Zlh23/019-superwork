import test from 'node:test';
import assert from 'node:assert/strict';
import { refineEnvironmentGraphLayout } from '../../src/ProjectExplorer/components/refineEnvironmentGraphLayout.ts';
import { fallbackElkLayout } from '../../src/ProjectExplorer/components/elkGraphLayout.ts';

function graphWithCurrentEnvironmentNodes() {
  const provider = {
    id: 'domain:provider', x: 20, y: 20, width: 130, height: 120,
    children: [
      { id: 'interface:public-api', x: 30, y: 35, width: 80, height: 24 },
      { id: 'interface:other-api', x: 30, y: 75, width: 80, height: 24 },
    ],
  };
  const blocker = { id: 'domain:blocker', x: 155, y: 48, width: 70, height: 100 };
  const caller = { id: 'domain:caller', x: 265, y: 92, width: 110, height: 70 };
  const edge = {
    id: 'domain-interface:call',
    sources: ['interface:public-api'],
    targets: ['domain:caller'],
    sections: [{ id: 'section:call', startPoint: { x: 110, y: 67 }, endPoint: { x: 265, y: 127 }, bendPoints: [] }],
  };
  const frame = { id: 'environment-frame', width: 410, height: 220, children: [provider, blocker, caller], edges: [edge] };
  return { layout: { id: 'environment-graph', width: 430, height: 240, children: [frame] }, edge, provider, caller, blocker };
}

function intersectsInterior(a, b, rect) {
  if (Math.abs(a.y - b.y) < .01) {
    return a.y > rect.y && a.y < rect.y + rect.height
      && Math.max(Math.min(a.x, b.x), rect.x) < Math.min(Math.max(a.x, b.x), rect.x + rect.width);
  }
  if (Math.abs(a.x - b.x) < .01) {
    return a.x > rect.x && a.x < rect.x + rect.width
      && Math.max(Math.min(a.y, b.y), rect.y) < Math.min(Math.max(a.y, b.y), rect.y + rect.height);
  }
  return true;
}

test('环境图重排实际 Interface 到 Domain 的边，并避开其他节点', () => {
  const { layout, edge, blocker, provider } = graphWithCurrentEnvironmentNodes();
  refineEnvironmentGraphLayout(layout);

  const section = edge.sections[0];
  const points = [section.startPoint, ...section.bendPoints, section.endPoint];
  assert.ok(section.bendPoints.length > 0, '边应绕开中间的 Domain');
  const blockerRect = { x: blocker.x, y: blocker.y, width: blocker.width, height: blocker.height };
  const otherInterfaceRect = { x: provider.x + 30, y: provider.y + 75, width: 80, height: 24 };
  for (let index = 1; index < points.length; index += 1) {
    assert.equal(intersectsInterior(points[index - 1], points[index], blockerRect), false, '边不能穿过其他 Domain');
    assert.equal(intersectsInterior(points[index - 1], points[index], otherInterfaceRect), false, '边不能穿过发送 Domain 的其他 Interface');
  }
});

test('避障通道不足时扩展 Environment 图框并从节点墙外绕行', () => {
  const { layout, edge, blocker } = graphWithCurrentEnvironmentNodes();
  blocker.y = 0;
  blocker.height = 220;

  refineEnvironmentGraphLayout(layout);

  const frame = layout.children[0];
  const section = edge.sections[0];
  const points = [section.startPoint, ...section.bendPoints, section.endPoint];
  const blockerRect = { x: blocker.x, y: blocker.y, width: blocker.width, height: blocker.height };
  assert.ok(frame.height > 220, '路线需要离开原有框内空间时，Environment 外框应同步扩展');
  assert.ok(layout.height >= frame.height, 'SVG 布局高度应包含扩展后的 Environment 外框');
  assert.ok(section.bendPoints.length >= 2, '路线应绕过横跨原图框的阻挡节点');
  for (let index = 1; index < points.length; index += 1) {
    assert.equal(intersectsInterior(points[index - 1], points[index], blockerRect), false, '路线不能穿过阻挡节点');
  }
});

test('没有 Environment frame 时保持图布局不变', () => {
  const layout = { id: 'project-graph', children: [] };
  assert.equal(refineEnvironmentGraphLayout(layout), layout);
});

test('ELK 出错时的降级布局仍为节点和关系分配位置', () => {
  const input = {
    id: 'environment-graph',
    children: [
      { id: 'boundary-interface:api', width: 120, height: 38 },
      { id: 'environment-frame', children: [
        { id: 'domain:provider', width: 150, height: 80, children: [{ id: 'interface:api', width: 120, height: 24 }] },
        { id: 'domain:caller', width: 140, height: 70, children: [] },
      ], edges: [{ id: 'internal', sources: ['interface:api'], targets: ['domain:caller'] }] },
    ],
    edges: [{ id: 'boundary', sources: ['boundary-interface:api'], targets: ['domain:provider'] }],
  };
  const layout = fallbackElkLayout(input, 720);
  const frame = layout.children[1];
  const provider = frame.children[0];
  const caller = frame.children[1];
  assert.ok(Number.isFinite(layout.width) && layout.width > 0);
  assert.ok(Number.isFinite(layout.height) && layout.height > 0);
  assert.notDeepEqual([provider.x, provider.y], [caller.x, caller.y]);
  assert.equal(layout.edges[0].sections.length, 1);
  assert.equal(frame.edges[0].sections.length, 1);
  assert.ok(provider.children[0].y > 0);
});
