import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { renderToStaticMarkup } from 'react-dom/server';
import { superworkTest } from '../testKit.mjs';
import { environmentBoundaryInterfaces, environmentLayoutInput } from '../../../Frontend/src/ProjectExplorer/components/ProjectGraphView.tsx';
import { graphExternalProviderInterfaceNodeId, graphPeerInterfaceNodeId, projectEnvironmentRelations } from '../../../Frontend/src/ProjectExplorer/components/projectGraphUtils.ts';
import { ENVIRONMENT_INTERFACE_CARD_GAP, edgeCrossingCount, edgeNodeIntersectionCount, environmentRouteMetrics, optimizeEnvironmentGraphLayout, refineEnvironmentGraphLayout, runOptimizedEnvironmentGraphLayout } from '../../../Frontend/src/ProjectExplorer/components/refineEnvironmentGraphLayout.ts';
import { fallbackElkLayout, findLayoutNode, runElkLayout } from '../../../Frontend/src/ProjectExplorer/components/elkGraphLayout.ts';
import { EnvironmentDiagram } from '../../../Frontend/src/ProjectExplorer/components/ProjectGraphDiagrams.tsx';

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

function routeBends(edge) {
  const section = edge.sections?.[0];
  if (!section) return 0;
  const points = [section.startPoint, ...(section.bendPoints || []), section.endPoint];
  let direction;
  let bends = 0;
  for (let index = 1; index < points.length; index += 1) {
    const dx = points[index].x - points[index - 1].x;
    const dy = points[index].y - points[index - 1].y;
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue;
    const nextDirection = Math.abs(dx) >= Math.abs(dy) ? 'H' : 'V';
    if (direction && direction !== nextDirection) bends += 1;
    direction = nextDirection;
  }
  return bends;
}

function positionedGraphEdges(layout) {
  const edges = [];
  const visit = (node, origin) => {
    for (const edge of node.edges || []) for (const section of edge.sections || []) {
      edges.push({
        id: edge.id,
        source: edge.sources?.[0],
        target: edge.targets?.[0],
        points: [section.startPoint, ...(section.bendPoints || []), section.endPoint]
          .map(point => ({ x: point.x + origin.x, y: point.y + origin.y })),
      });
    }
    for (const child of node.children || []) visit(child, {
      x: origin.x + (child.x || 0),
      y: origin.y + (child.y || 0),
    });
  };
  visit(layout, { x: 0, y: 0 });
  return edges;
}

function allLayoutEdges(layout) {
  const edges = [];
  const visit = node => {
    edges.push(...(node.edges || []));
    for (const child of node.children || []) visit(child);
  };
  visit(layout);
  return edges;
}

function positionedGraphNodes(layout) {
  const nodes = new Map();
  const visit = (node, origin) => {
    const nodeOrigin = { x: origin.x + (node.x || 0), y: origin.y + (node.y || 0) };
    if (node.id && Number.isFinite(node.width) && Number.isFinite(node.height)) {
      nodes.set(node.id, { ...nodeOrigin, width: node.width, height: node.height });
    }
    for (const child of node.children || []) visit(child, nodeOrigin);
  };
  visit(layout, { x: 0, y: 0 });
  return nodes;
}

function pointOnRectBoundary(point, rect) {
  const epsilon = 0.01;
  return (Math.abs(point.x - rect.x) < epsilon || Math.abs(point.x - rect.x - rect.width) < epsilon)
      && point.y >= rect.y - epsilon && point.y <= rect.y + rect.height + epsilon
    || (Math.abs(point.y - rect.y) < epsilon || Math.abs(point.y - rect.y - rect.height) < epsilon)
      && point.x >= rect.x - epsilon && point.x <= rect.x + rect.width + epsilon;
}

function assertDiagnosticsHideOnlyMissingRoutes(layout, errors) {
  const edges = [];
  const visit = node => {
    edges.push(...(node.edges || []));
    for (const child of node.children || []) visit(child);
  };
  visit(layout);
  const diagnosed = new Set(errors.flatMap(error => {
    const id = error.match(/关系「([^」]+)」/u)?.[1];
    return id ? [id] : [];
  }));
  for (const edge of edges) {
    if (edge.sections?.length) assert.equal(diagnosed.has(edge.id), false, `routed edge ${edge.id} must not retain a route-failure diagnostic`);
    else if (edge.sources?.length && edge.targets?.length) assert.equal(diagnosed.has(edge.id), true, `hidden edge ${edge.id} must have an explicit diagnostic`);
  }
}

test('真实 Frontend 布局不插入分岔节点，圆点只覆盖已有共享路线', async () => {
  const graph = JSON.parse(await readFile(new URL('../fixtures/environment-interface-order-019.json', import.meta.url), 'utf8'));
  const httpCalls = graph.communications.filter(call => call.interfaceId === 'frontend-backend-http-api');
  assert.deepEqual(httpCalls.map(call => [call.id, call.definitionDomainId, call.callerDomainId]).sort(), [
    ['frontend-backend-http-api:project-test-view', 'project-data', 'project-test-view'],
    ['frontend-backend-http-api:workspace-layout', 'project-data', 'workspace-layout'],
  ], 'the MCP graph snapshot retains both actual Frontend callers of the Backend HTTP Interface');

  const input = environmentLayoutInput(graph, 'frontend', 1080, 0.8);
  const inputEdges = allLayoutEdges(input);
  const inputBranches = inputEdges.filter(edge => edge.id?.startsWith('boundary-link:frontend-backend-http-api:'));
  assert.deepEqual(inputBranches.map(edge => edge.id).sort(), [
    'boundary-link:frontend-backend-http-api:consumed:project-test-view:peer-environment:backend',
    'boundary-link:frontend-backend-http-api:consumed:workspace-layout:peer-environment:backend',
  ], 'the graph retains both original caller relationships without inserting routing nodes');
  assert.deepEqual(inputBranches.map(edge => edge.targets?.[0]).sort(), ['domain:project-test-view', 'domain:workspace-layout']);
  assert.ok(inputBranches.every(edge => edge.sources?.[0] === 'interface:frontend-backend-http-api'),
    'both relationships still start at the actual Interface');
  assert.equal(findLayoutNode(input, 'interface-junction:frontend-backend-http-api'), undefined,
    'drawing a marker does not add a junction node to the layout input');

  const errors = [];
  const layout = await runOptimizedEnvironmentGraphLayout(input, errors);
  const layoutEdges = allLayoutEdges(layout);
  const routesBeforeRender = layoutEdges.map(({ id, sources, targets, sections }) => structuredClone({ id, sources, targets, sections }));
  assert.ok(inputBranches.every(branch => layoutEdges.find(edge => edge.id === branch.id)?.sections?.length),
    'both real relationships are routed before adding the visual marker');
  assert.equal(edgeCrossingCount(layout), 0, 'the real shared routes retain the zero-crossing acceptance');
  assert.equal(edgeNodeIntersectionCount(layout), 0, 'the real shared routes retain obstacle clearance');
  assert.deepEqual(errors, [], 'the real complete layout has no route diagnostics');

  const markerLayout = structuredClone(layout);
  const markerEdges = allLayoutEdges(markerLayout);
  const markerBranches = inputBranches.map(branch => markerEdges.find(edge => edge.id === branch.id));
  const sourcePoint = markerBranches[0].sections[0].startPoint;
  const forkPoint = { x: sourcePoint.x + 24, y: sourcePoint.y };
  for (const [index, edge] of markerBranches.entries()) {
    const endPoint = edge.sections[0].endPoint;
    const forkDirection = index === 0 ? -1 : 1;
    const forkY = forkPoint.y + forkDirection * 18;
    edge.sections = [{
      ...edge.sections[0],
      startPoint: sourcePoint,
      bendPoints: [forkPoint, { x: forkPoint.x, y: forkY }, { x: endPoint.x, y: forkY }],
      endPoint,
    }];
  }
  const markerRoutesBeforeRender = markerEdges.map(({ id, sources, targets, sections }) => structuredClone({ id, sources, targets, sections }));
  const markup = renderToStaticMarkup(EnvironmentDiagram({ graph, environmentId: 'frontend', markerId: 'frontend-real', layout: markerLayout }));
  const markers = [...markup.matchAll(/<circle\b[^>]*class="project-graph__fanout-junction"[^>]*>/gu)].map(match => match[0]);
  assert.equal(markers.length, 1, 'the shared HTTP Interface gets one visual fork marker while single-source routes do not');
  const coordinates = markers[0].match(/cx="([^"]+)"[^>]*cy="([^"]+)"/u);
  assert.ok(coordinates, 'the marker has concrete SVG coordinates');
  const markerPoint = { x: Number(coordinates[1]), y: Number(coordinates[2]) };
  const routePoints = markerBranches.map(edge => {
    const section = edge.sections[0];
    return [section.startPoint, ...(section.bendPoints || []), section.endPoint];
  });
  assert.ok(routePoints.every(points => points.some(point => point.x === forkPoint.x && point.y === forkPoint.y)),
    'both existing routes pass through the same geometric fork point');
  assert.deepEqual(markerPoint, forkPoint, 'the marker overlays the existing route split without moving it');
  assert.match(markers[0], /r="4\.5"/u, 'the marker is large enough to read at 100% zoom');
  assert.match(markers[0], /stroke:#f3f6fa;stroke-width:1\.75;vector-effect:non-scaling-stroke/u,
    'the marker has a contrasting keyline');
  assert.deepEqual(markerEdges.map(({ id, sources, targets, sections }) => ({ id, sources, targets, sections })), markerRoutesBeforeRender,
    'EnvironmentDiagram rendering does not alter route IDs, endpoints, branch count or geometry');
  assert.deepEqual(allLayoutEdges(layout).map(({ id, sources, targets, sections }) => ({ id, sources, targets, sections })), routesBeforeRender,
    'the marker-only rendering leaves the unmodified layout snapshot intact');
});

test('Environment 图将 Vendor 标签叠加到使用它的 Domain，并提供可访问说明', () => {
  const graph = {
    environments: [{ id: 'frontend', name: 'Frontend' }],
    externalEnvironments: [],
    domains: [
      {
        id: 'project-explorer', environmentId: 'frontend', name: 'ProjectExplorer', accent: '#08a4d6',
        vendorModules: [{ name: '021-FAE', path: 'Frontend/vendor/021-FAE', descriptionMarkdown: '可复用的前端组件库。', usageMarkdown: '使用 SelectMenu。' }],
      },
      {
        id: 'workspace-layout', environmentId: 'frontend', name: 'WorkspaceLayout', accent: '#d18b17',
        vendorModules: [{ name: '021-FAE', path: 'Frontend/vendor/021-FAE', descriptionMarkdown: '可复用的前端组件库。', usageMarkdown: '使用 ScrollFadeViewport。' }],
      },
    ],
    interfaces: [],
    communications: [],
    callbackRelations: [],
  };
  const layout = {
    id: 'root', width: 420, height: 220,
    children: [{
      id: 'environment-frame', x: 10, y: 10, width: 400, height: 200,
      children: [
        { id: 'domain:project-explorer', x: 30, y: 55, width: 150, height: 100, children: [] },
        { id: 'domain:workspace-layout', x: 220, y: 55, width: 150, height: 100, children: [] },
      ],
    }],
  };
  const markup = renderToStaticMarkup(EnvironmentDiagram({ graph, environmentId: 'frontend', markerId: 'vendor-test', layout }));
  const tags = [...markup.matchAll(/<g\b[^>]*class="project-graph__vendor-module-node"[^>]*>/gu)].map(match => match[0]);
  assert.equal(tags.length, 2, 'a shared submodule is attached to each consuming Domain');
  assert.ok(tags.every(tag => /aria-label="外部模块：021-FAE"/u.test(tag) && /tabindex="0"/u.test(tag)),
    'each overlay label is keyboard focusable and named accessibly');
  assert.match(markup, /data-hover-window="[^"]*使用 SelectMenu。"/u,
    'ProjectExplorer receives its own module usage hover text');
  assert.match(markup, /data-hover-window="[^"]*使用 ScrollFadeViewport。"/u,
    'WorkspaceLayout receives its own module usage hover text');
  assert.match(markup, /class="project-graph__vendor-modules"/u, 'vendor labels render as an overlay layer inside each Domain');
});

test('环境图重排实际 Interface 到 Domain 的边，并避开其他节点', () => {
  const { layout, edge, blocker, provider, caller } = graphWithCurrentEnvironmentNodes();
  assert.ok(edgeNodeIntersectionCount(layout) > 0, '原路线穿过无关节点时必须被判为有问题');
  refineEnvironmentGraphLayout(layout);
  assert.equal(edgeNodeIntersectionCount(layout), 0, '修正后的路线必须避开所有无关的 Domain 和 Interface');

  const section = edge.sections[0];
  const points = [section.startPoint, ...section.bendPoints, section.endPoint];
  assert.ok(pointOnRectBoundary(points[0], { x: provider.x + 30, y: provider.y + 35, width: 80, height: 24 }),
    'the edge starts at the declared Interface shape port');
  assert.ok(pointOnRectBoundary(points.at(-1), { x: caller.x, y: caller.y, width: caller.width, height: caller.height }),
    'the edge ends at a real port on the declared target Domain');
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

test('完整路线拒绝穿入端点 Domain 或 Environment 后再出来，也拒绝跨 Environment frame 出入', () => {
  const makeTunnelGraph = hostKind => {
    const endpoint = {
      id: hostKind === 'domain' ? 'interface:source-api' : 'external-interface:provider:source-api',
      x: 50, y: 40, width: 50, height: 24,
      ...(hostKind === 'environment' ? { superworkBoundary: true } : {}),
    };
    const host = {
      id: hostKind === 'domain' ? 'domain:source' : 'peer-external-environment:provider',
      x: 30, y: 30, width: 150, height: 100, children: [endpoint],
    };
    const target = { id: 'domain:target', x: 260, y: 70, width: 110, height: 70, children: [] };
    const edge = {
      id: hostKind === 'domain' ? 'domain-interface:tunnel-domain' : 'boundary-link:tunnel-environment',
      sources: [endpoint.id], targets: [target.id],
      sections: [{ startPoint: { x: 130, y: 70 }, endPoint: { x: 260, y: 105 }, bendPoints: [
        { x: 80, y: 70 }, { x: 80, y: 160 }, { x: 230, y: 160 },
      ] }],
    };
    const frame = hostKind === 'domain'
      ? { id: 'environment-frame', width: 430, height: 220, children: [host, target], edges: [edge] }
      : { id: 'environment-frame', x: 210, y: 0, width: 220, height: 210, children: [target], edges: [] };
    return {
      layout: { id: 'environment-graph', width: 450, height: 240, children: hostKind === 'domain' ? [frame] : [host, frame], edges: hostKind === 'domain' ? [] : [edge] },
      edge,
    };
  };

  for (const hostKind of ['domain', 'environment']) {
    const { layout, edge } = makeTunnelGraph(hostKind);
    assert.ok(edgeNodeIntersectionCount(layout) > 0, `${hostKind}: initial route that enters its endpoint host is invalid`);
    const errors = [];
    refineEnvironmentGraphLayout(layout, errors, true);
    if (edge.sections?.length) {
      assert.equal(edgeNodeIntersectionCount(layout), 0, `${hostKind}: repaired visible route has no container collision`);
      const nodes = positionedGraphNodes(layout);
      assert.equal(pointOnRectBoundary(edge.sections[0].startPoint, nodes.get(edge.sources[0])), true,
        `${hostKind}: repaired route retains the true source port`);
      assert.equal(pointOnRectBoundary(edge.sections[0].endPoint, nodes.get(edge.targets[0])), true,
        `${hostKind}: repaired route retains the true target port`);
    } else {
      assert.match(errors.join('\n'), new RegExp(`${edge.id}.*该边已隐藏`, 'u'), `${hostKind}: no legal route is diagnosed and hidden`);
    }
  }

  const frame = { id: 'environment-frame', x: 0, y: 0, width: 240, height: 150, children: [
    { id: 'domain:left', x: 20, y: 50, width: 50, height: 50, children: [] },
    { id: 'domain:right', x: 170, y: 50, width: 50, height: 50, children: [] },
  ], edges: [{
    id: 'callback:frame-tunnel', sources: ['domain:left'], targets: ['domain:right'],
    sections: [{ startPoint: { x: 70, y: 75 }, endPoint: { x: 170, y: 75 }, bendPoints: [
      { x: 100, y: 75 }, { x: 100, y: -20 }, { x: 140, y: -20 }, { x: 140, y: 75 },
    ] }],
  }] };
  const frameLayout = { id: 'environment-graph', width: 250, height: 160, children: [frame] };
  assert.ok(edgeNodeIntersectionCount(frameLayout) > 0, 'an internal edge cannot leave and re-enter the current Environment frame');
  const frameErrors = [];
  refineEnvironmentGraphLayout(frameLayout, frameErrors, true);
  const frameEdge = frame.edges[0];
  assert.ok(!frameEdge.sections?.length || edgeNodeIntersectionCount(frameLayout) === 0,
    'the final graph cannot publish a route that crosses its Environment frame more than the modeled boundary allows');
});

superworkTest(
  {
    testId: 'Test/features/projectGraphLayout.test.mjs#Frontend Environment 图零交叉优先的候选布局评分',
    targetIds: ['project-explorer'],
    requiresReview: false,
    expectedOutput: 'Frontend Environment 图先满足零交叉和无节点命中，再按 Interface/路线净空、折点、路径长度与空间利用率评估完整重路由候选；顺序不绑定特定名称。',
  },
  import.meta.url,
  'Frontend Environment 图先消除交叉再比较完整布局质量',
  async () => {
    const graph = JSON.parse(await readFile(new URL('../fixtures/environment-interface-order-019.json', import.meta.url), 'utf8'));
    const input = environmentLayoutInput(graph, 'frontend', 1080, 0.8);
    const elkBaseline = await runElkLayout(structuredClone(input));
    const visibleBaselineErrors = [];
    refineEnvironmentGraphLayout(structuredClone(elkBaseline), visibleBaselineErrors);
    const backendPeerId = 'peer-environment:backend';
    const optimizedErrors = [];
    const optimized = optimizeEnvironmentGraphLayout(elkBaseline, optimizedErrors);
    const optimizedMetrics = environmentRouteMetrics(optimized);
    const backendFrame = findLayoutNode(optimized, 'environment-frame');
    const projectData = findLayoutNode(optimized, backendPeerId);
    const cards = [...(projectData?.children || [])].sort((a, b) => a.y - b.y);
    const minimumGap = Math.min(...cards.slice(1).map((card, index) => card.y - (cards[index].y + cards[index].height)));
    const orderedBoundaryIds = new Set(['project-agent-conversation', 'frontend-backend-http-api']);
    const orderedScreenshotCards = cards.map(card => card.id).filter(id => orderedBoundaryIds.has(id.slice('interface:'.length)));

    assert.ok(backendFrame, 'the Frontend Environment frame remains present');
    assert.deepEqual(optimizedErrors, visibleBaselineErrors, 'the candidate order adds no layout diagnostics');
    assert.equal(edgeCrossingCount(optimized), 0, 'zero crossings take priority over every route-quality score');
    assert.equal(edgeNodeIntersectionCount(optimized), 0, 'candidate scoring never trades a node hit for route quality');
    assert.ok(minimumGap >= ENVIRONMENT_INTERFACE_CARD_GAP,
      `adjacent Backend peer Interface cards keep at least ${ENVIRONMENT_INTERFACE_CARD_GAP}px gap; got ${minimumGap}`);
    assert.ok(optimizedMetrics.minimumRouteClearance >= 5,
      `the reordered complete routes preserve the minimum obstacle buffer (5px; got ${optimizedMetrics.minimumRouteClearance}px)`);
    assert.equal(edgeCrossingCount(optimized), 0, 'route length and bend score are compared only after the hard zero-crossing condition');
    assert.deepEqual(orderedScreenshotCards.sort(), ['interface:frontend-backend-http-api', 'interface:project-agent-conversation'].sort(),
      'the optimizer preserves all connected Backend Interface cards without prescribing a name-based order');
  },
);

test('无合法路线时返回诊断并清空非法 ELK 原始路线', () => {
  const source = { id: 'interface:source', x: 20, y: 28, width: 70, height: 26 };
  const target = { id: 'domain:target', x: 230, y: 28, width: 90, height: 54 };
  const blockers = [
    { id: 'domain:blocker-top', x: 18, y: -10, width: 74, height: 30 },
    { id: 'domain:blocker-bottom', x: 18, y: 60, width: 74, height: 30 },
    { id: 'domain:blocker-left', x: -10, y: 26, width: 24, height: 30 },
    { id: 'domain:blocker-right', x: 96, y: 26, width: 24, height: 30 },
  ];
  const edge = {
    id: 'domain-interface:blocked', sources: [source.id], targets: [target.id],
    sections: [{ startPoint: { x: 90, y: 41 }, endPoint: { x: 230, y: 55 }, bendPoints: [{ x: 130, y: 41 }, { x: 130, y: 55 }] }],
  };
  const layout = {
    id: 'environment-graph', width: 360, height: 180,
    children: [{ id: 'environment-frame', x: 0, y: 0, width: 360, height: 180,
      children: [source, target, ...blockers], edges: [edge] }],
  };
  const errors = [];
  refineEnvironmentGraphLayout(layout, errors, true);
  assert.deepEqual(edge.sections, [], 'the illegal raw route is removed when no clear route exists');
  assert.match(errors.join('\n'), /无法.*合法路线.*已隐藏/u, 'the caller receives an explicit no-legal-route diagnostic');
});

superworkTest(
  {
    testId: 'Test/features/projectGraphLayout.test.mjs#Frontend Environment 当前拓扑零交叉且保持精确关系端点',
    targetIds: ['project-explorer'],
    requiresReview: false,
    expectedOutput: '当前 Frontend Environment 拓扑零连线交叉且无节点命中；五条真实关系保留独立 edgeId/source/target，不插入布局节点；重复运行几何确定。',
  },
  import.meta.url,
  'Frontend Environment 当前拓扑硬性消除连线交叉并保留独立关系端点',
  async () => {
    const graph = JSON.parse(await readFile(new URL('../fixtures/environment-interface-order-019.json', import.meta.url), 'utf8'));
    const expected = [
      ['boundary-link:project-agent-conversation:consumed:workspace-layout:peer-environment:backend', 'interface:project-agent-conversation', 'domain:workspace-layout'],
      ['boundary-link:frontend-backend-http-api:consumed:workspace-layout:peer-environment:backend', 'interface:frontend-backend-http-api', 'domain:workspace-layout'],
      ['boundary-link:frontend-backend-http-api:consumed:project-test-view:peer-environment:backend', 'interface:frontend-backend-http-api', 'domain:project-test-view'],
      ['domain-interface:project-explorer-component-api:workspace-layout', 'interface:project-explorer-component-api', 'domain:workspace-layout'],
      ['domain-interface:test-window-component:workspace-layout', 'interface:test-window-component', 'domain:workspace-layout'],
    ];
    const expectedSorted = [...expected].sort(([left], [right]) => left.localeCompare(right));
    let deterministicReference;
    for (const width of [716, 900, 1080]) {
      const input = environmentLayoutInput(graph, 'frontend', width, width / 600);
      const errors = [];
      const layout = await runOptimizedEnvironmentGraphLayout(input, errors);
      const edges = positionedGraphEdges(layout);
      const trunks = edges.filter(edge => edge.id?.startsWith('interface-fanout-trunk:'));
      const relationships = edges;
      const actual = relationships.map(edge => [edge.id, edge.source, edge.target]).sort(([left], [right]) => left.localeCompare(right));

      assert.equal(trunks.length, 0, `width ${width}: no synthetic routing trunk is added to the graph model`);
      assert.equal(relationships.length, expected.length, `width ${width}: every original relationship remains routed without synthetic edges`);
      assert.equal(new Set(relationships.map(edge => edge.id)).size, expected.length, `width ${width}: original relationship identities remain unique`);
      assert.deepEqual(actual, expectedSorted, `width ${width}: each route preserves its exact source and target IDs`);
      assert.ok(relationships.every(edge => edge.points.length >= 2 && edge.points.every(point => Number.isFinite(point.x) && Number.isFinite(point.y))), `width ${width}: every relationship has complete finite geometry`);
      const nodes = positionedGraphNodes(layout);
      assert.ok(relationships.every(edge => {
        return pointOnRectBoundary(edge.points[0], nodes.get(edge.source));
      }), `width ${width}: every relationship starts at the actual source Interface`);
      assert.ok(relationships.every(edge => pointOnRectBoundary(edge.points.at(-1), nodes.get(edge.target))),
        `width ${width}: every relation ends at its real target port`);
      assert.equal(edgeCrossingCount(layout), 0, `width ${width}: zero crossings is a hard acceptance condition`);
      assert.equal(edgeNodeIntersectionCount(layout), 0, `width ${width}: routes clear every unrelated Domain/Environment by the configured buffer`);
      assert.deepEqual(errors, [], `width ${width}: the complete graph has no route diagnostics`);

      const httpBranches = relationships.filter(edge => edge.source === 'interface:frontend-backend-http-api');
      assert.equal(httpBranches.length, 2, `width ${width}: one-to-many HTTP use retains two branches`);
      assert.equal(new Set(httpBranches.map(edge => `${edge.target}:${edge.points.at(-1).x},${edge.points.at(-1).y}`)).size, 2,
        `width ${width}: each shared branch keeps an independent target endpoint`);
      for (const branch of httpBranches) {
        const onlyBranch = structuredClone(layout);
        const clearOtherEdges = node => {
          for (const edge of node.edges || []) if (edge.id !== branch.id) edge.sections = [];
          for (const child of node.children || []) clearOtherEdges(child);
        };
        clearOtherEdges(onlyBranch);
        assert.equal(edgeNodeIntersectionCount(onlyBranch), 0, `width ${width}: shared branch ${branch.id} independently clears all node obstacles`);
      }

      if (width === 900) deterministicReference = edges;
      if (width === 900) {
        const repeated = await runOptimizedEnvironmentGraphLayout(input, []);
        assert.deepEqual(positionedGraphEdges(repeated), deterministicReference, 'the same graph and viewport produce deterministic routes');
      }
    }
  },
);

superworkTest(
  {
    testId: 'Test/features/projectGraphLayout.test.mjs#Environment 路由保留外部 Environment Interface 目标端点',
    targetIds: ['project-explorer'],
    requiresReview: false,
    expectedOutput: 'Environment 正交布局保留指向外部 Environment Interface 的准确目标 ID、独立边身份、完整端点和无交叉路由。',
  },
  import.meta.url,
  'Environment 路由可将外部 Environment Interface 作为精确终点',
  async () => {
    const target = {
      id: 'external-interface:embedding-service:embedding-api', x: 20, y: 38, width: 120, height: 30,
    };
    const caller = { id: 'domain:project-data', x: 290, y: 48, width: 130, height: 70 };
    const edges = [
      { id: 'boundary-link:embedding-query', sources: [caller.id], targets: [target.id], sections: [{ startPoint: { x: 0, y: 0 }, endPoint: { x: 0, y: 0 }, bendPoints: [] }] },
      { id: 'boundary-link:embedding-health', sources: [caller.id], targets: [target.id], sections: [{ startPoint: { x: 0, y: 0 }, endPoint: { x: 0, y: 0 }, bendPoints: [] }] },
    ];
    const input = {
      id: 'environment-graph', width: 460, height: 190,
      children: [{
        id: 'environment-frame', x: 0, y: 0, width: 460, height: 190,
        children: [
          { id: 'peer-external-environment:embedding-service', x: 0, y: 0, width: 160, height: 96, children: [target] },
          { id: 'peer-external-environment:unrelated-provider', x: 182, y: 2, width: 70, height: 112, children: [] },
          caller,
        ],
      }],
      edges,
    };
    const errors = [];
    const layout = refineEnvironmentGraphLayout(input, errors, true);
    const routed = positionedGraphEdges(layout);

    assert.equal(routed.length, 2, 'parallel relations remain two independent routed edges');
    assert.deepEqual(routed.map(edge => [edge.id, edge.source, edge.target]).sort(([left], [right]) => left.localeCompare(right)), [
      ['boundary-link:embedding-health', caller.id, target.id],
      ['boundary-link:embedding-query', caller.id, target.id],
    ].sort(([left], [right]) => left.localeCompare(right)), 'the external Interface remains the exact target endpoint for both relations');
    assert.ok(routed.every(edge => edge.points.length >= 2), 'every relation has a complete source-to-Interface route');
    const targetNode = positionedGraphNodes(layout).get(target.id);
    assert.ok(routed.every(edge => pointOnRectBoundary(edge.points.at(-1), targetNode)),
      `each relationship enters the external Environment at the real Interface port: ${JSON.stringify({ targetNode, endpoints: routed.map(edge => edge.points.at(-1)) })}`);
    const unrelated = positionedGraphNodes(layout).get('peer-external-environment:unrelated-provider');
    assert.ok(unrelated, 'the unrelated external Environment remains represented');
    for (const edge of routed) {
      for (let index = 1; index < edge.points.length; index += 1) {
        assert.equal(intersectsInterior(edge.points[index - 1], edge.points[index], {
          x: unrelated.x - 6.25, y: unrelated.y - 6.25,
          width: unrelated.width + 12.5, height: unrelated.height + 12.5,
        }), false, `route ${edge.id} must clear the unrelated external Environment and configured buffer`);
      }
    }
    assert.equal(edgeCrossingCount(layout), 0, 'parallel edges must not be counted as crossed routes');
    assert.deepEqual(errors, [], 'Interface-target routing must not emit diagnostics');
  },
);

superworkTest(
  {
    testId: 'Test/features/projectGraphLayout.test.mjs#WorkspaceLayout 多来源箭头分离且 ProjectTestView 路由不绕行',
    targetIds: ['project-explorer'],
    requiresReview: false,
    expectedOutput: '使用 019 Frontend Environment 的截图画布比例验证 WorkspaceLayout 的四条不同关系都存在且入口分开，ProjectTestView 到 WorkspaceLayout 以短直角路线连接。',
  },
  import.meta.url,
  'WorkspaceLayout 的多条来线保持可辨且 ProjectTestView 使用短路线',
  async () => {
    const graph = JSON.parse(await readFile(new URL('../fixtures/environment-interface-order-019.json', import.meta.url), 'utf8'));
    const errors = [];
    const layout = await runOptimizedEnvironmentGraphLayout(environmentLayoutInput(graph, 'frontend', 716, 2.2), errors);
    const edges = positionedGraphEdges(layout);
    const workspaceIncoming = edges.filter(edge => edge.target === 'domain:workspace-layout');
    const expectedIds = [
      'boundary-link:project-agent-conversation:consumed:workspace-layout:peer-environment:backend',
      'boundary-link:frontend-backend-http-api:consumed:workspace-layout:peer-environment:backend',
      'domain-interface:test-window-component:workspace-layout',
      'domain-interface:project-explorer-component-api:workspace-layout',
    ];
    assert.deepEqual(workspaceIncoming.map(edge => edge.id).sort(), [...expectedIds].sort(),
      'all distinct WorkspaceLayout callers must remain represented as separate routed edges');
    const entryPoints = workspaceIncoming.map(edge => edge.points.at(-1));
    const minimumEntrySpacing = Math.min(...entryPoints.flatMap((point, index) => entryPoints.slice(index + 1)
      .map(other => Math.hypot(point.x - other.x, point.y - other.y))));
    assert.ok(minimumEntrySpacing >= 11,
      `WorkspaceLayout arrows need distinct target ports at least 11px apart; got ${minimumEntrySpacing}`);

    const testViewRoute = workspaceIncoming.find(edge => edge.id === 'domain-interface:test-window-component:workspace-layout');
    const routeLength = testViewRoute.points.slice(1).reduce((sum, point, index) =>
      sum + Math.abs(point.x - testViewRoute.points[index].x) + Math.abs(point.y - testViewRoute.points[index].y), 0);
    assert.ok(routeBends({ sections: [{ startPoint: testViewRoute.points[0], endPoint: testViewRoute.points.at(-1), bendPoints: testViewRoute.points.slice(1, -1) }] }) <= 2,
      'ProjectTestView must connect to WorkspaceLayout with at most two bends');
    assert.ok(routeLength <= 110, `ProjectTestView route should stay local to its two adjacent Domains; got ${routeLength}px`);
    assert.deepEqual(errors, [], 'the corrected graph must have complete routes without layout diagnostics');
  },
);

superworkTest(
  {
    testId: 'Test/features/projectGraphLayout.test.mjs#跨 Environment 连线交叉时按 Interface 对端重排并重新布局',
    targetIds: ['project-explorer'],
    requiresReview: false,
    expectedOutput: '按真实端点顺序重排接口；重新布局不会增加交叉或避障诊断。',
  },
  import.meta.url,
  '跨 Environment Interface 按对端重排且不增加连线交叉',
  async () => {
  const graph = {
    environments: [{ id: 'core', name: 'Core' }, { id: 'agent', name: 'Agent' }],
    externalEnvironments: [{ id: 'test-runner', name: '被测项目测试进程' }],
    domains: [
      { id: 'project-data', environmentId: 'core', name: 'ProjectData', accent: '#7489d0' },
      { id: 'project-explorer', environmentId: 'core', name: 'ProjectExplorer', accent: '#4183a7' },
      { id: 'project-validation', environmentId: 'core', name: 'ProjectValidation', accent: '#c4598b' },
      { id: 'workspace-layout', environmentId: 'core', name: 'WorkspaceLayout', accent: '#e09a2d' },
      { id: 'main-agent', environmentId: 'agent', name: 'MainAgent', accent: '#A95AB8' },
      { id: 'project-agent', environmentId: 'agent', name: 'ProjectAgent', accent: '#3b9d9a' },
    ],
    interfaces: [
      { interfaceId: 'project-agent-conversation', definitionDomainId: 'project-data', title: '项目 Agent 对话' },
      { interfaceId: 'document-mcp', definitionDomainId: 'project-data', title: 'Superwork 文档 MCP' },
      { interfaceId: 'project-list', definitionDomainId: 'project-data', title: '本地项目目录列表' },
      { interfaceId: 'workspace-state', definitionDomainId: 'project-data', title: '项目工作区状态' },
      { interfaceId: 'project-explorer-api', definitionDomainId: 'project-explorer', title: '组件接口' },
      { interfaceId: 'test-window', definitionDomainId: 'project-validation', title: '测试浮窗' },
      { interfaceId: 'test-control', definitionDomainId: 'project-validation', title: '测试控制与查询 MCP' },
      { interfaceId: 'data-runtime', definitionDomainId: 'project-data', title: '本地项目数据服务' },
      { interfaceId: 'test-report', definitionDomainId: 'project-validation', title: '测试报告接收' },
    ],
    communications: [
      { id: 'project-agent-conversation:workspace-layout', interfaceId: 'project-agent-conversation', definitionDomainId: 'project-data', callerDomainId: 'workspace-layout', title: '项目 Agent 对话' },
      { id: 'project-agent-conversation:main-agent', interfaceId: 'project-agent-conversation', definitionDomainId: 'project-data', callerDomainId: 'main-agent', title: '项目 Agent 对话' },
      { id: 'project-data-runtime-services:project-validation', interfaceId: 'data-runtime', definitionDomainId: 'project-data', callerDomainId: 'project-validation', title: '本地项目数据服务' },
      { id: 'local-project-list:workspace-layout', interfaceId: 'project-list', definitionDomainId: 'project-data', callerDomainId: 'workspace-layout', title: '本地项目目录列表' },
      { id: 'project-workspace-session:workspace-layout', interfaceId: 'workspace-state', definitionDomainId: 'project-data', callerDomainId: 'workspace-layout', title: '项目工作区状态' },
      { id: 'project-explorer-component-api:workspace-layout', interfaceId: 'project-explorer-api', definitionDomainId: 'project-explorer', callerDomainId: 'workspace-layout', title: '组件接口' },
      { id: 'superwork-mcp-api:project-agent', interfaceId: 'document-mcp', definitionDomainId: 'project-data', callerDomainId: 'project-agent', title: 'Superwork 文档 MCP' },
      { id: 'test-window-component:workspace-layout', interfaceId: 'test-window', definitionDomainId: 'project-validation', callerDomainId: 'workspace-layout', title: '测试浮窗' },
      { id: 'project-validation-test-runs:project-agent', interfaceId: 'test-control', definitionDomainId: 'project-validation', callerDomainId: 'project-agent', title: '测试控制与查询 MCP' },
      { id: 'test-report-ingress:project-test-runner', interfaceId: 'test-report', definitionDomainId: 'project-validation', callerExternalEnvironmentId: 'test-runner', title: '测试报告接收' },
    ],
    callbackRelations: [],
  };
  const input = environmentLayoutInput(graph, 'core', 760, 1.25);
  const baseline = await runElkLayout(input);
  refineEnvironmentGraphLayout(baseline);
  const errors = [];
  const optimized = await runOptimizedEnvironmentGraphLayout(input, errors);
  const frame = optimized.children.find(node => node.id === 'environment-frame');
  const validation = frame.children.find(node => node.id === 'domain:project-validation');
  const order = [...validation.children].sort((a, b) => a.y - b.y).map(node => node.superworkInterfaceId);


  assert.ok(edgeCrossingCount(optimized) <= edgeCrossingCount(baseline), '重新布局不能增加连线交叉');
  assert.deepEqual(order.filter(id => id === 'test-report' || id === 'test-control'), ['test-report', 'test-control'], '两个跨 Environment 接口应按对端位置排序');
  assertDiagnosticsHideOnlyMissingRoutes(optimized, errors);
  assert.equal(edgeCrossingCount(optimized), 0, 'all drawable relationships remain crossing-free');

  const conversationBranches = [...(frame.edges || []), ...(optimized.edges || [])]
    .filter(edge => edge.sources?.[0] === 'interface:project-agent-conversation'
      && !edge.id?.startsWith('interface-fanout-trunk:'));
  assert.deepEqual(conversationBranches.map(edge => edge.targets?.[0]).sort(), ['domain:workspace-layout', graphPeerInterfaceNodeId('peer-environment:agent', 'project-agent-conversation')], '跨 Environment 关系连接到对端实际声明的 Interface Port');
  assert.ok(conversationBranches.every(edge => edge.sources?.[0] === 'interface:project-agent-conversation'), '每条关系边都保留其真实 Interface 源端口');
  assertDiagnosticsHideOnlyMissingRoutes(optimized, errors);
  },
);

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

function projectGraphWithCrossEnvironmentInterfaces() {
  return {
    environments: [{ id: 'core', name: 'Core' }, { id: 'agent', name: 'Agent' }],
    externalEnvironments: [{ id: 'users', name: 'Users' }],
    domains: [
      { id: 'core-api', environmentId: 'core', name: 'Core API', accent: '#46a0d0' },
      { id: 'agent-ui', environmentId: 'agent', name: 'Agent UI', accent: '#a960bb' },
    ],
    interfaces: [
      { interfaceId: 'core-mcp', definitionDomainId: 'core-api', title: 'Workspace API', name: 'Workspace API: POST /mcp' },
      { interfaceId: 'agent-api', definitionDomainId: 'agent-ui', title: 'Workspace API', name: 'Workspace API: useWorkspace' },
      { interfaceId: 'agent-local', definitionDomainId: 'agent-ui', title: 'Local State', name: 'Local State: useState' },
    ],
    communications: [
      { id: 'agent-calls-core', interfaceId: 'core-mcp', definitionDomainId: 'core-api', callerDomainId: 'agent-ui', title: 'Workspace API' },
      { id: 'core-calls-agent', interfaceId: 'agent-api', definitionDomainId: 'agent-ui', callerDomainId: 'core-api', title: 'Workspace API' },
      { id: 'users-call-core', interfaceId: 'core-mcp', definitionDomainId: 'core-api', callerExternalEnvironmentId: 'users', title: 'Workspace API' },
    ],
    callbackRelations: [],
  };
}

function coreGraphWithAvoidableInterfaceCrossing() {
  return {
    environments: [{ id: 'core', name: 'Core' }, { id: 'agent', name: 'Agent' }],
    externalEnvironments: [{ id: 'project-test-runner', name: '被测项目测试进程' }],
    domains: [
      { id: 'project-explorer', environmentId: 'core', name: 'ProjectExplorer', accent: '#168BC2' },
      { id: 'workspace-layout', environmentId: 'core', name: 'WorkspaceLayout', accent: '#D58A27' },
      { id: 'main-agent', environmentId: 'agent', name: 'MainAgent', accent: '#A95AB8' },
      { id: 'project-agent', environmentId: 'agent', name: 'ProjectAgent', accent: '#3b9d9a' },
      { id: 'project-data', environmentId: 'core', name: 'ProjectData', accent: '#8b79d6' },
      { id: 'project-validation', environmentId: 'core', name: 'ProjectValidation', accent: '#c45f81' },
    ],
    interfaces: [
      { interfaceId: 'superwork-mcp-api', definitionDomainId: 'project-data', title: 'Superwork 文档 MCP' },
      { interfaceId: 'local-project-list', definitionDomainId: 'project-data', title: '本地项目目录列表' },
      { interfaceId: 'project-workspace-session', definitionDomainId: 'project-data', title: '项目工作区状态' },
      { interfaceId: 'project-explorer-component-api', definitionDomainId: 'project-explorer', title: '组件接口' },
      { interfaceId: 'test-window-component', definitionDomainId: 'project-validation', title: '项目测试窗口' },
      { interfaceId: 'project-validation-test-runs', definitionDomainId: 'project-validation', title: '项目测试控制与查询 MCP' },
      { interfaceId: 'project-data-runtime-services', definitionDomainId: 'project-data', title: '本地项目数据服务' },
      { interfaceId: 'test-report-ingress', definitionDomainId: 'project-validation', title: '测试报告接收' },
      { interfaceId: 'previous-project-document-snapshot-api', definitionDomainId: 'project-data', title: '上一版本文档快照' },
      { interfaceId: 'project-agent-conversation', definitionDomainId: 'project-data', title: '项目 Agent 对话' },
    ],
    communications: [
      { id: 'superwork-mcp-api:project-agent', interfaceId: 'superwork-mcp-api', definitionDomainId: 'project-data', callerDomainId: 'project-agent', title: 'Superwork 文档 MCP' },
      { id: 'local-project-list:workspace-layout', interfaceId: 'local-project-list', definitionDomainId: 'project-data', callerDomainId: 'workspace-layout', title: '本地项目目录列表' },
      { id: 'project-workspace-session:workspace-layout', interfaceId: 'project-workspace-session', definitionDomainId: 'project-data', callerDomainId: 'workspace-layout', title: '项目工作区状态' },
      { id: 'project-explorer-component-api:workspace-layout', interfaceId: 'project-explorer-component-api', definitionDomainId: 'project-explorer', callerDomainId: 'workspace-layout', title: '组件接口' },
      { id: 'test-window-component:workspace-layout', interfaceId: 'test-window-component', definitionDomainId: 'project-validation', callerDomainId: 'workspace-layout', title: '项目测试窗口' },
      { id: 'project-validation-test-runs:project-agent', interfaceId: 'project-validation-test-runs', definitionDomainId: 'project-validation', callerDomainId: 'project-agent', title: '项目测试控制与查询 MCP' },
      { id: 'project-data-runtime-services:project-validation', interfaceId: 'project-data-runtime-services', definitionDomainId: 'project-data', callerDomainId: 'project-validation', title: '本地项目数据服务' },
      { id: 'test-report-ingress:project-test-runner', interfaceId: 'test-report-ingress', definitionDomainId: 'project-validation', callerExternalEnvironmentId: 'project-test-runner', title: '测试报告接收' },
      { id: 'previous-project-document-snapshot-api:workspace-layout', interfaceId: 'previous-project-document-snapshot-api', definitionDomainId: 'project-data', callerDomainId: 'workspace-layout', title: '上一版本文档快照' },
      { id: 'project-agent-conversation:workspace-layout', interfaceId: 'project-agent-conversation', definitionDomainId: 'project-data', callerDomainId: 'workspace-layout', title: '项目 Agent 对话' },
      { id: 'project-agent-conversation:main-agent', interfaceId: 'project-agent-conversation', definitionDomainId: 'project-data', callerDomainId: 'main-agent', title: '项目 Agent 对话' },
    ],
    callbackRelations: [],
  };
}

superworkTest(
  {
    testId: 'Test/features/projectGraphLayout.test.mjs#Core 图联合调整 Domain 与 Interface 顺序以消除可避免交叉',
    targetIds: ['project-explorer'],
    requiresReview: false,
    expectedOutput: 'Core 图联合调整 Domain 与 Interface 顺序时不增加交叉；共享调用的每条真实关系分别保留端点，且没有路由诊断。',
  },
  import.meta.url,
  'Core 图通过联合排序与独立真实关系路由消除交叉',
  async () => {
    const input = environmentLayoutInput(coreGraphWithAvoidableInterfaceCrossing(), 'core', 900, 1.5);
    const baseline = await runElkLayout(input);
    refineEnvironmentGraphLayout(baseline);
    assert.ok(edgeCrossingCount(baseline) > 0, '固定模型顺序应保留可复现的跨线基线');

    const errors = [];
    const optimized = await runOptimizedEnvironmentGraphLayout(input, errors);
    const frame = optimized.children.find(node => node.id === 'environment-frame');
    const branches = [...frame.edges, ...optimized.edges].filter(edge => edge.sources?.[0] === 'interface:project-agent-conversation'
      && !edge.id?.startsWith('interface-fanout-trunk:'));

    assert.equal(edgeCrossingCount(optimized), 0, '联合调整 Domain 与 Interface 顺序后必须消除所有连线交叉');
    assertDiagnosticsHideOnlyMissingRoutes(optimized, errors);
    assert.deepEqual(branches.map(edge => edge.targets?.[0]).sort(), ['domain:workspace-layout', graphPeerInterfaceNodeId('peer-environment:agent', 'project-agent-conversation')]);
    assert.ok(branches.every(edge => !edge.sections?.length || edge.sources?.[0] === 'interface:project-agent-conversation'),
      'each displayed route retains its real source; missing routes must be hidden with a diagnostic');
    assertDiagnosticsHideOnlyMissingRoutes(optimized, errors);
  },
);

test('外部服务作为提供方时，ProjectData 是本地调用方且图不反转方向', async () => {
  const graph = {
    environments: [{ id: 'backend', name: 'Backend' }],
    externalEnvironments: [{ id: 'embedding-service', name: 'Embedding 服务', interfaces: [{ id: 'embedding-api', title: 'Embedding HTTP API', subtitle: 'HTTP' }] }],
    domains: [{ id: 'project-data', environmentId: 'backend', name: 'ProjectData', accent: '#2389c9' }],
    interfaces: [{ interfaceId: 'embedding-api', definitionDomainId: 'project-data', title: 'Embedding HTTP API' }],
    communications: [{
      id: 'embedding-api:provider:embedding-service', interfaceId: 'embedding-api', definitionDomainId: 'project-data',
      callerDomainId: 'project-data', interfaceOwnerExternalEnvironmentId: 'embedding-service', title: 'Embedding HTTP API',
    }],
    callbackRelations: [],
  };

  const boundary = environmentBoundaryInterfaces(graph, 'backend');
  assert.deepEqual(boundary.map(item => ({ direction: item.direction, domains: item.domainIds, peers: item.peerNodeIds })), [
    { direction: 'CONSUMED', domains: ['project-data'], peers: ['peer-external-environment:embedding-service'] },
  ]);
  const projectRelation = projectEnvironmentRelations(graph)[0];
  assert.equal(projectRelation.sourceNodeId, 'external-environment:embedding-service');
  assert.equal(projectRelation.targetNodeId, 'environment:backend');
  assert.equal(projectRelation.sourceExternal, true);
  assert.equal(projectRelation.targetExternal, false);

  const input = environmentLayoutInput(graph, 'backend', 800, 1.5);
  const peer = input.children.find(node => node.id === 'peer-external-environment:embedding-service');
  const frame = input.children.find(node => node.id === 'environment-frame');
  const localDomain = frame.children.find(node => node.id === 'domain:project-data');
  const externalPluginId = graphExternalProviderInterfaceNodeId('embedding-service', 'embedding-api');
  assert.ok(peer, '外部提供方应作为本地 Environment 外的节点出现');
  assert.ok(peer.children.some(node => node.id === externalPluginId), '外部插件标签应放在提供方 Environment 内');
  assert.equal(localDomain.children.some(node => node.id === 'interface:embedding-api'), false, '外部插件不能伪装成本地 Domain Interface');
  assert.ok(input.edges.some(edge => edge.sources[0] === externalPluginId && edge.targets[0] === 'domain:project-data'), '外部插件应连接到使用它的本地 Domain');
  const nodeIds = [];
  const collectIds = node => {
    if (node.id) nodeIds.push(node.id);
    for (const child of node.children || []) collectIds(child);
  };
  collectIds(input);
  assert.equal(new Set(nodeIds).size, nodeIds.length, 'Environment 图节点 ID 必须唯一');

  const layout = await runElkLayout(input);
  assert.ok(findLayoutNode(layout, externalPluginId), '外部插件应进入布局');
  assert.ok(layout.edges.find(edge => edge.sources[0] === externalPluginId)?.sections?.length, '外部插件到本地 Domain 的路线应完成布局');
  const optimized = await runOptimizedEnvironmentGraphLayout(input);
  assert.ok(edgeCrossingCount(optimized) <= edgeCrossingCount(layout), '后处理不能让完整的 ELK 路线增加交叉');
  const rightmost = [];
  const bottommost = [];
  const collectBounds = (node, origin = { x: 0, y: 0 }) => {
    const x = origin.x + (node.x || 0), y = origin.y + (node.y || 0);
    if (node.width !== undefined && node.height !== undefined) {
      rightmost.push(x + node.width);
      bottommost.push(y + node.height);
    }
    for (const child of node.children || []) collectBounds(child, { x, y });
  };
  collectBounds(optimized);
  assert.ok(optimized.width >= Math.max(...rightmost), 'SVG 宽度必须包含最右侧图节点');
  assert.ok(optimized.height >= Math.max(...bottommost), 'SVG 高度必须包含最下方图节点');
});

test('跨 Environment Interface 保留在声明方 Domain，并连接到调用方 Domain', async () => {
  const graph = projectGraphWithCrossEnvironmentInterfaces();
  const boundary = environmentBoundaryInterfaces(graph, 'agent');
  assert.deepEqual(boundary.map(item => ({ id: item.interfaceId, direction: item.direction, domains: item.domainIds })), [
    { id: 'core-mcp', direction: 'CONSUMED', domains: ['agent-ui'] },
    { id: 'agent-api', direction: 'PROVIDED', domains: ['agent-ui'] },
  ]);

  const input = environmentLayoutInput(graph, 'agent', 900, 1.5);
  const peerNodes = input.children.filter(node => node.id.startsWith('peer-'));
  const frame = input.children.find(node => node.id === 'environment-frame');
  assert.deepEqual(peerNodes.map(node => node.id), ['peer-environment:core']);
  assert.ok(frame);
  const localDomain = frame.children.find(node => node.id === 'domain:agent-ui');
  const interfaceNodes = localDomain.children;
  const sourceTag = interfaceNodes.find(node => node.id === 'interface:agent-api');
  const ordinaryTag = interfaceNodes.find(node => node.id === 'interface:agent-local');
  assert.ok(sourceTag && ordinaryTag);
  assert.equal(sourceTag.height, ordinaryTag.height, '暴露接口的标签高度应与普通 Interface 相同');
  assert.equal(interfaceNodes.some(node => node.id === 'interface:core-mcp'), false, 'Core 声明的接口不能伪装成 Agent 自己定义的契约');

  const peerCore = peerNodes[0];
  const coreInterface = peerCore.children.find(node => node.id === 'interface:core-mcp');
  assert.ok(coreInterface, '对端 Environment 应直接展示它实际声明的外部 Interface');
  assert.equal(peerCore.children.some(node => node.id.startsWith('domain:')), false, '对端 Environment 不应展开或展示其内部 Domain');
  assert.equal(coreInterface.superworkAccent, '#46a0d0', '对端 Interface 保留其定义 Domain 的颜色');
  assert.equal(coreInterface.height, ordinaryTag.height, '外部 Interface 与普通 Interface 高度一致');

  const edges = input.edges;
  assert.ok(edges.some(edge => edge.sources[0] === coreInterface.id && edge.targets[0] === 'domain:agent-ui'), '调用方 Domain 应连接到声明在 Core 的实际 Interface');
  assert.ok(edges.some(edge => edge.sources[0] === sourceTag.id && edge.targets[0] === graphPeerInterfaceNodeId('peer-environment:core', 'agent-api')));
  assert.equal(edges.some(edge => edge.sources[0] === 'domain:agent-ui' && edge.targets[0] === sourceTag.id), false, '调用方不能反向连到接口声明方');

  const layout = await runElkLayout(input);
  const errors = [];
  refineEnvironmentGraphLayout(layout, errors);
  assert.ok(findLayoutNode(layout, coreInterface.id), '真实声明 Interface 节点应保留在布局中');
  assert.ok(findLayoutNode(layout, 'peer-environment:core'), '对端 Environment 应在同一图中折叠呈现');
  const consumedBoundaryEdge = layout.edges.find(edge => edge.id.includes('consumed:agent-ui'));
  assert.ok(consumedBoundaryEdge?.sections?.length, 'Core 的声明接口应有连向 Agent 调用 Domain 的路线');
  assert.ok(errors.length <= 1, '可用空间不足时最多显示一条布局诊断');
  for (const edge of layout.edges) assert.ok(edge.sections?.length, `边 ${edge.id} 应在联合布局中获得路线`);
});

test('多调用方 Interface 在 Environment 图中保留各自真实关系端点', async () => {
  const graph = {
    environments: [{ id: 'core', name: 'Core' }, { id: 'agent', name: 'Agent' }],
    externalEnvironments: [],
    domains: [
      { id: 'project-data', environmentId: 'core', name: 'ProjectData', accent: '#2389c9' },
      { id: 'workspace-layout', environmentId: 'core', name: 'WorkspaceLayout', accent: '#e09a2d' },
      { id: 'agent-skills', environmentId: 'agent', name: 'AgentSkills', accent: '#ab57b8' },
    ],
    interfaces: [
      { interfaceId: 'superwork-mcp-api', definitionDomainId: 'project-data', title: 'Superwork 文档 MCP' },
      { interfaceId: 'local-project-list', definitionDomainId: 'project-data', title: '本地项目目录列表' },
      { interfaceId: 'project-agent-conversation', definitionDomainId: 'project-data', title: '项目 Agent 对话' },
    ],
    communications: [
      { id: 'agent-uses-mcp', interfaceId: 'superwork-mcp-api', definitionDomainId: 'project-data', callerDomainId: 'agent-skills', title: '文档读写' },
      { id: 'agent-chat', interfaceId: 'project-agent-conversation', definitionDomainId: 'project-data', callerDomainId: 'agent-skills', title: '项目对话' },
      { id: 'layout-uses-agent-chat', interfaceId: 'project-agent-conversation', definitionDomainId: 'project-data', callerDomainId: 'workspace-layout', title: '项目对话入口' },
    ],
    callbackRelations: [],
  };
  const coreInput = environmentLayoutInput(graph, 'core', 900, 1.5);
  const errors = [];
  const optimizedCoreLayout = await runOptimizedEnvironmentGraphLayout(coreInput, errors);
  const coreFrame = findLayoutNode(optimizedCoreLayout, 'environment-frame');
  const branches = [...(coreFrame.edges || []), ...(optimizedCoreLayout.edges || [])]
    .filter(edge => edge.sources?.[0] === 'interface:project-agent-conversation' && !edge.id?.startsWith('interface-fanout-trunk:'));
  assert.deepEqual(branches.map(edge => edge.targets?.[0]).sort(), ['domain:workspace-layout', graphPeerInterfaceNodeId('peer-environment:agent', 'project-agent-conversation')], '每条关系分别连接到真实调用方 Interface Port');
  assertDiagnosticsHideOnlyMissingRoutes(optimizedCoreLayout, errors);
  const workspaceBranch = branches.find(edge => edge.targets?.[0] === 'domain:workspace-layout');
  assert.ok(workspaceBranch, 'WorkspaceLayout 支路应存在');
  if (workspaceBranch.sections?.length) {
    const workspaceRoute = [workspaceBranch.sections[0].startPoint, ...(workspaceBranch.sections[0].bendPoints || []), workspaceBranch.sections[0].endPoint];
    const workspaceDirection = Math.sign(workspaceRoute.at(-1).x - workspaceRoute[0].x);
    assert.ok(workspaceRoute.every((point, index) => index === 0 || (point.x - workspaceRoute[index - 1].x) * workspaceDirection >= -0.01), 'WorkspaceLayout route must not overshoot and reverse');
  }
  assert.equal(edgeCrossingCount(optimizedCoreLayout), 0, '完整路由后不应残留交叉');
});
