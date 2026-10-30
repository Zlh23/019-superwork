import test from 'node:test';
import assert from 'node:assert/strict';
import { refineCrossingAwareForceLayout } from '../../src/ProjectExplorer/components/crossingAwareForceLayout.ts';

function graphWithExternalInterface() {
  const frame = {
    id: 'environment-frame', x: 100, y: 30, width: 700, height: 800,
    ports: [{ id: 'port:mcp', width: 1, height: 1, layoutOptions: { 'elk.port.side': 'WEST' }, x: 0, y: 500 }],
    children: [
      { id: 'domain:workspace-context', x: 50, y: 70, width: 140, height: 90, ports: [] },
      { id: 'domain:project-explorer', x: 220, y: 50, width: 150, height: 150, superworkInterfaceBoxes: [{ id: 'mcp-api', width: 80, height: 16 }], ports: [{ id: 'domain-port:mcp', x: 0, y: 74, width: 1, height: 1 }] },
      { id: 'domain:workspace-layout', x: 200, y: 220, width: 145, height: 54, ports: [] },
    ],
    edges: [{ id: 'communication-domain:mcp', sources: ['port:mcp'], targets: ['domain-port:mcp'] }],
  };
  return {
    id: 'environment-graph', width: 900, height: 900,
    children: [{ id: 'tag:mcp', x: 30, y: 20, width: 96, height: 40, superworkInterfaceId: 'mcp-api' }, frame],
    edges: [{
      id: 'communication-tag:mcp', sources: ['tag:mcp'], targets: ['port:mcp'],
      sections: [{ id: 'outer', startPoint: { x: 78, y: 60 }, endPoint: { x: 100, y: 530 }, bendPoints: [{ x: 100, y: 530 }] }],
    }],
  };
}

test('带外部 Interface 的 Environment 外框与六边形节点整体布局，通信箭头终止在 Interface 卡片边缘', () => {
  const layout = refineCrossingAwareForceLayout(graphWithExternalInterface());
  const frame = layout.children.find(node => node.id === 'environment-frame');
  const nodes = frame.children;
  const minX = Math.min(...nodes.map(node => node.x));
  const minY = Math.min(...nodes.map(node => node.y));
  const maxX = Math.max(...nodes.map(node => node.x + node.width));
  const maxY = Math.max(...nodes.map(node => node.y + node.height));
  assert.equal(frame.width, maxX - minX + 32);
  assert.equal(frame.height, maxY - minY + 68, '外部 Interface overlay 可扩大顶部标题带，但不应扩大横向布局');

  const port = frame.ports[0];
  assert.equal(port.x, 0);
  const outer = layout.edges.find(edge => edge.id === 'communication-tag:mcp').sections[0];
  const tag = layout.children.find(node => node.id === 'tag:mcp');
  assert.ok(tag.x >= frame.x && tag.x + tag.width < frame.x + frame.width,
    '入站六边形应叠放在 Environment 框左上角，不应占据框外排版空间');
  const target = nodes.find(node => node.id === 'domain:project-explorer');
  const interfaceRect = { x: frame.x + target.x + target.width / 2 - 40, y: frame.y + target.y + 50, width: 80, height: 16 };
  assert.ok(outer.endPoint.x === interfaceRect.x || outer.endPoint.x === interfaceRect.x + interfaceRect.width
    || outer.endPoint.y === interfaceRect.y || outer.endPoint.y === interfaceRect.y + interfaceRect.height,
  '箭头应落在目标 Interface 卡片边缘');
  assert.notDeepEqual(outer.endPoint, { x: frame.x, y: frame.y + port.y }, '箭头不能只连到 Environment 框');
});

test('Domain 关系线绕开同一 Domain 内其他 Interface 卡片', () => {
  const source = { id: 'domain:source', x: 40, y: 40, width: 150, height: 130, ports: [] };
  const target = { id: 'domain:target', x: 40, y: 130, width: 120, height: 60, ports: [] };
  const frame = {
    id: 'environment-frame', x: 10, y: 10, width: 240, height: 220, ports: [],
    children: [source, target],
    edges: [
      { id: 'relation:0', sources: [source.id], targets: [target.id], labels: [{ text: '当前调用接口', width: 64, height: 16 }], sections: [{ id: 'edge0', startPoint: { x: 0, y: 0 }, endPoint: { x: 1, y: 1 } }] },
      { id: 'relation:1', sources: [source.id], targets: [target.id], labels: [{ text: '下面的接口卡片', width: 64, height: 16 }], sections: [{ id: 'edge1', startPoint: { x: 0, y: 0 }, endPoint: { x: 1, y: 1 } }] },
    ],
  };
  refineCrossingAwareForceLayout({ id: 'root', width: 260, height: 240, children: [frame] });
  const first = frame.edges[0].sections[0];
  assert.ok(first.bendPoints.length > 0, '直线路径会穿过下面的接口卡片，路由应产生避让折点');
  const points = [first.startPoint, ...first.bendPoints, first.endPoint];
  const nextCard = { x: source.x + source.width / 2 - 32, y: source.y + 50 + 16 + 4, width: 64, height: 16 };
  for (let index = 1; index < points.length; index++) {
    const a = points[index - 1], b = points[index];
    const horizontalCollision = Math.abs(a.y - b.y) < .01 && a.y > nextCard.y && a.y < nextCard.y + nextCard.height
      && Math.max(Math.min(a.x, b.x), nextCard.x) < Math.min(Math.max(a.x, b.x), nextCard.x + nextCard.width);
    const verticalCollision = Math.abs(a.x - b.x) < .01 && a.x > nextCard.x && a.x < nextCard.x + nextCard.width
      && Math.max(Math.min(a.y, b.y), nextCard.y) < Math.min(Math.max(a.y, b.y), nextCard.y + nextCard.height);
    assert.equal(horizontalCollision || verticalCollision, false, '路径不能穿过相邻的 Interface 卡片');
  }
});

test('Domain 关系线绕开 Domain 内部 Interface 卡片，而不是只躲开 Domain 外框', () => {
  const source = {
    id: 'domain:source', x: 30, y: 30, width: 160, height: 160, ports: [],
    superworkInterfaceBoxes: [{ id: 'source-api', width: 80, height: 16 }],
  };
  const target = { id: 'domain:target', x: 250, y: 200, width: 120, height: 80, ports: [], superworkInterfaceBoxes: [{ id: 'target-api', width: 80, height: 16 }] };
  const edge = {
    id: 'relation:0', sources: [source.id], targets: [target.id],
    labels: [{ text: '获取目标状态', width: 64, height: 16 }], superworkInterfaceId: 'target-api',
    sections: [{ id: 'edge0', startPoint: { x: 0, y: 0 }, endPoint: { x: 1, y: 1 } }],
  };
  const frame = { id: 'environment-frame', x: 10, y: 10, width: 420, height: 300, ports: [], children: [source, target], edges: [edge] };
  refineCrossingAwareForceLayout({ id: 'root', width: 440, height: 320, children: [frame] });

  const card = { x: source.x + source.width / 2 - 40, y: source.y + 50 + 16 + 4, width: 80, height: 16 };
  const targetCard = { x: target.x + target.width / 2 - 40, y: target.y + 50, width: 80, height: 16 };
  const section = edge.sections[0];
  const points = [section.startPoint, ...section.bendPoints, section.endPoint];
  assert.ok(section.endPoint.x === targetCard.x || section.endPoint.x === targetCard.x + targetCard.width
    || section.endPoint.y === targetCard.y || section.endPoint.y === targetCard.y + targetCard.height,
  '路径应终止在目标 Interface 卡片边缘');
  for (let index = 1; index < points.length; index++) {
    const a = points[index - 1], b = points[index];
    const horizontalCollision = Math.abs(a.y - b.y) < .01 && a.y > card.y && a.y < card.y + card.height
      && Math.max(Math.min(a.x, b.x), card.x) < Math.min(Math.max(a.x, b.x), card.x + card.width);
    const verticalCollision = Math.abs(a.x - b.x) < .01 && a.x > card.x && a.x < card.x + card.width
      && Math.max(Math.min(a.y, b.y), card.y) < Math.min(Math.max(a.y, b.y), card.y + card.height);
    assert.equal(horizontalCollision || verticalCollision, false, '连线不能穿过 Domain 内部 Interface 卡片');
  }
});
