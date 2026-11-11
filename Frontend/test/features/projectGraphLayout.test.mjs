import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { superworkTest } from '../testKit.mjs';
import { environmentBoundaryInterfaces, environmentLayoutInput } from '../../../Frontend/src/ProjectExplorer/components/ProjectGraphView.tsx';
import { graphExternalProviderInterfaceNodeId, projectEnvironmentRelations } from '../../../Frontend/src/ProjectExplorer/components/projectGraphUtils.ts';
import { ENVIRONMENT_INTERFACE_CARD_GAP, edgeCrossingCount, edgeNodeIntersectionCount, environmentRouteMetrics, environmentRouteScore, optimizeEnvironmentGraphLayout, refineEnvironmentGraphLayout, runOptimizedEnvironmentGraphLayout } from '../../../Frontend/src/ProjectExplorer/components/refineEnvironmentGraphLayout.ts';
import { fallbackElkLayout, findLayoutEdge, findLayoutNode, runElkLayout } from '../../../Frontend/src/ProjectExplorer/components/elkGraphLayout.ts';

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

test('环境图重排实际 Interface 到 Domain 的边，并避开其他节点', () => {
  const { layout, edge, blocker, provider } = graphWithCurrentEnvironmentNodes();
  assert.ok(edgeNodeIntersectionCount(layout) > 0, '原路线穿过无关节点时必须被判为有问题');
  refineEnvironmentGraphLayout(layout);
  assert.equal(edgeNodeIntersectionCount(layout), 0, '修正后的路线必须避开所有无关的 Domain 和 Interface');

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

superworkTest(
  {
    testId: 'test/features/projectGraphLayout.test.mjs#截图拓扑的接口间距与完整重路由联合优化',
    targetIds: ['project-explorer'],
    requiresReview: false,
    expectedOutput: 'Frontend Environment 图中的 Backend 对端接口由通用候选搜索排序；最终以 HTTP API 与 Agent 对话交换顺序作为反例验收，卡片间距至少 24px 且不增加交叉、节点命中或诊断。',
  },
  import.meta.url,
  'Frontend Environment 图按完整路由代价优化 Backend 对端接口顺序',
  async () => {
    const graph = JSON.parse(await readFile(new URL('../fixtures/environment-interface-order-019.json', import.meta.url), 'utf8'));
    const input = environmentLayoutInput(graph, 'frontend', 1080, 0.8);
    const elkBaseline = await runElkLayout(structuredClone(input));
    const visibleBaseline = structuredClone(elkBaseline);
    const visibleBaselineErrors = [];
    refineEnvironmentGraphLayout(visibleBaseline, visibleBaselineErrors);
    const backendPeerId = 'peer-environment:backend';
    const visiblePeer = findLayoutNode(visibleBaseline, backendPeerId);
    const visibleCards = [...(visiblePeer?.children || [])].sort((a, b) => a.y - b.y);
    const conversationIndex = visibleCards.findIndex(card => card.id === 'interface:project-agent-conversation');
    const httpIndex = visibleCards.findIndex(card => card.id === 'interface:frontend-backend-http-api');
    assert.ok(conversationIndex >= 0 && httpIndex >= 0, 'the Frontend Environment graph contains both Backend Interfaces in the screenshot');
    assert.ok(conversationIndex < httpIndex, 'the fixture reproduces the screenshot order before the swap');

    // Build a route-worsening order by swapping the screenshot pair, then
    // fully reroute it before using it as the optimization counterexample.
    const swapped = structuredClone(elkBaseline);
    const swappedPeer = findLayoutNode(swapped, backendPeerId);
    const swappedCards = [...(swappedPeer?.children || [])].sort((a, b) => a.y - b.y);
    [swappedCards[conversationIndex], swappedCards[httpIndex]] = [swappedCards[httpIndex], swappedCards[conversationIndex]];
    let swappedY = swappedCards[0]?.y || 0;
    for (const card of swappedCards) {
      card.y = swappedY;
      swappedY += card.height + ENVIRONMENT_INTERFACE_CARD_GAP;
    }
    swappedPeer.children = swappedCards;
    const swappedErrors = [];
    refineEnvironmentGraphLayout(swapped, swappedErrors, true);
    const fullRouteBaseline = structuredClone(elkBaseline);
    refineEnvironmentGraphLayout(fullRouteBaseline, [], true);
    assert.ok(environmentRouteScore(swapped) < environmentRouteScore(fullRouteBaseline),
      `the fully rerouted swapped order improves on the screenshot order (${environmentRouteScore(fullRouteBaseline)} -> ${environmentRouteScore(swapped)})`);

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
    assert.ok(edgeCrossingCount(optimized) <= edgeCrossingCount(visibleBaseline), 'order optimization does not add line crossings');
    assert.ok(edgeNodeIntersectionCount(optimized) <= edgeNodeIntersectionCount(visibleBaseline), 'order optimization does not add node hits');
    assert.ok(minimumGap >= ENVIRONMENT_INTERFACE_CARD_GAP,
      `adjacent Backend peer Interface cards keep at least ${ENVIRONMENT_INTERFACE_CARD_GAP}px gap; got ${minimumGap}`);
    assert.ok(optimizedMetrics.minimumRouteClearance >= 5,
      `the reordered complete routes preserve the minimum obstacle buffer (5px; got ${optimizedMetrics.minimumRouteClearance}px)`);
    assert.ok(optimizedMetrics.routeBends <= environmentRouteMetrics(fullRouteBaseline).routeBends,
      `order optimization does not add bends (${environmentRouteMetrics(fullRouteBaseline).routeBends} -> ${optimizedMetrics.routeBends})`);
    assert.ok(optimizedMetrics.totalRouteLength < environmentRouteMetrics(fullRouteBaseline).totalRouteLength,
      `full rerouting shortens routes (${environmentRouteMetrics(fullRouteBaseline).totalRouteLength} -> ${optimizedMetrics.totalRouteLength})`);
    assert.ok(environmentRouteScore(optimized) < environmentRouteScore(fullRouteBaseline),
      `generic order search improves complete-route score (${environmentRouteScore(fullRouteBaseline)} -> ${environmentRouteScore(optimized)})`);
    assert.deepEqual(orderedScreenshotCards, ['interface:frontend-backend-http-api', 'interface:project-agent-conversation'],
      'the generic optimizer discovers the lower-cost order without a name-specific rule');
  },
);

superworkTest(
  {
    testId: 'test/features/projectGraphLayout.test.mjs#WorkspaceLayout 多来源箭头分离且 ProjectTestView 路由不绕行',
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
    testId: 'test/features/projectGraphLayout.test.mjs#跨 Environment 连线交叉时按 Interface 对端重排并重新布局',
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
  assert.deepEqual(errors, [], '重新布局不能新增避障错误');

  const conversationJunction = optimized.children.find(node => node.id === 'interface-junction:project-agent-conversation');
  const conversationTrunk = findLayoutEdge(optimized, 'interface-fanout-trunk:project-agent-conversation');
  const conversationBranches = [...(frame.edges || []), ...(optimized.edges || [])]
    .filter(edge => edge.sources?.[0] === conversationJunction?.id);
  assert.ok(conversationJunction, '一个接口被多个 Domain 使用时要有共享分叉点');
  assert.deepEqual(conversationTrunk?.sources, ['interface:project-agent-conversation'], '共享主干必须从已声明的真实 Interface 出发');
  assert.equal(conversationTrunk?.targets?.[0], conversationJunction.id, '共享主干连接到路由分叉点');
  assert.deepEqual(conversationBranches.map(edge => edge.targets?.[0]).sort(), ['domain:workspace-layout', 'peer-environment:agent'], '分叉分别连接两个真实调用方');
  assert.ok(conversationBranches.every(edge => edge.sections?.[0]?.incomingShape === conversationJunction.id), '所有支路都必须连到同一个真实布局分叉节点');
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
    testId: 'test/features/projectGraphLayout.test.mjs#Core 图联合调整 Domain 与 Interface 顺序以消除可避免交叉',
    targetIds: ['project-explorer'],
    requiresReview: false,
    expectedOutput: 'Core 图联合调整 Domain 与 Interface 顺序时不增加交叉；共享调用保留一个真实分叉，且没有路由诊断。',
  },
  import.meta.url,
  'Core 图通过联合排序与真实共享分叉不增加交叉',
  async () => {
    const input = environmentLayoutInput(coreGraphWithAvoidableInterfaceCrossing(), 'core', 900, 1.5);
    const baseline = await runElkLayout(input);
    refineEnvironmentGraphLayout(baseline);
    assert.ok(edgeCrossingCount(baseline) > 0, '固定模型顺序应复现这组可避免的交叉');

    const errors = [];
    const optimized = await runOptimizedEnvironmentGraphLayout(input, errors);
    const frame = optimized.children.find(node => node.id === 'environment-frame');
    const junction = findLayoutNode(optimized, 'interface-junction:project-agent-conversation');
    const trunk = findLayoutEdge(optimized, 'interface-fanout-trunk:project-agent-conversation');
    const branches = [...frame.edges, ...optimized.edges].filter(edge => edge.sources?.[0] === junction?.id);

    assert.ok(edgeCrossingCount(optimized) <= edgeCrossingCount(baseline), '联合调整 Domain、Interface 与共享路由树后不能增加连线交叉');
    assert.deepEqual(errors, [], '联合排序不应以节点穿越或失败路线为代价');
    assert.deepEqual(trunk?.sources, ['interface:project-agent-conversation'], '主干必须来自实际声明的 Interface');
    assert.equal(trunk?.targets?.[0], junction?.id, '一对多关系必须共享一个分叉节点');
    assert.deepEqual(branches.map(edge => edge.targets?.[0]).sort(), ['domain:workspace-layout', 'peer-environment:agent']);
    assert.ok(branches.every(edge => edge.sections?.length), '共享树的每条支路都必须连接到真实目标');
    const treeBends = [trunk, ...branches].reduce((total, edge) => total + routeBends(edge), 0);
    assert.ok(treeBends <= 6, `共享分叉应在清晰的主干与支路上完成，避免多余转折；当前折点数 ${treeBends}`);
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
  assert.ok(edges.some(edge => edge.sources[0] === sourceTag.id && edge.targets[0] === 'peer-environment:core'));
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

test('多调用方 Interface 在 Environment 图中经真实接口共享分叉', async () => {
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
  const optimizedCoreLayout = await runOptimizedEnvironmentGraphLayout(coreInput);
  const coreFrame = findLayoutNode(optimizedCoreLayout, 'environment-frame');
  const junction = findLayoutNode(optimizedCoreLayout, 'interface-junction:project-agent-conversation');
  const trunk = findLayoutEdge(optimizedCoreLayout, 'interface-fanout-trunk:project-agent-conversation');
  const branches = [...(coreFrame.edges || []), ...(optimizedCoreLayout.edges || [])]
    .filter(edge => edge.sources?.[0] === junction.id);
  assert.deepEqual(trunk.sources, ['interface:project-agent-conversation'], '分叉主干必须来自真实声明的 Interface');
  assert.equal(trunk.targets[0], junction.id, '主干必须连接到共享分叉点');
  assert.deepEqual(branches.map(edge => edge.targets?.[0]).sort(), ['domain:workspace-layout', 'peer-environment:agent'], '两条支路分别落到真实调用方');
  assert.ok(branches.every(edge => edge.sections?.length), 'ELK 必须为每条支路生成路径');
  const workspaceBranch = branches.find(edge => edge.targets?.[0] === 'domain:workspace-layout');
  assert.ok(workspaceBranch, 'WorkspaceLayout 支路应存在');
  const workspaceRoute = [workspaceBranch.sections[0].startPoint, ...(workspaceBranch.sections[0].bendPoints || []), workspaceBranch.sections[0].endPoint];
  const workspaceDirection = Math.sign(workspaceRoute.at(-1).x - workspaceRoute[0].x);
  assert.ok(workspaceRoute.every((point, index) => index === 0 || (point.x - workspaceRoute[index - 1].x) * workspaceDirection >= -0.01), 'WorkspaceLayout 支路应沿目标方向前进，不应越过目标再折返');
  assert.equal(edgeCrossingCount(optimizedCoreLayout), 0, '共享分叉树和节点顺序联合布局后不应残留交叉');
});

test('共享分支在 Environment 内部路线归一化后仍与主干水平连续', () => {
  const edge = (id, source, target, start, end) => ({
    id, sources: [source], targets: [target],
    sections: [{ id: `section:${id}`, startPoint: start, endPoint: end, bendPoints: [] }],
  });
  const provider = { id: 'domain:provider', x: 0, y: 0, width: 40, height: 12, children: [
    { id: 'interface:shared', x: 0, y: 0, width: 10, height: 4 },
  ] };
  const localCaller = { id: 'domain:local-caller', x: 150, y: 0, width: 50, height: 4, children: [] };
  const peerCaller = { id: 'peer-environment:peer', x: 360, y: 30, width: 70, height: 4, children: [] };
  const junction = { id: 'interface-junction:shared', x: 100, y: 0, width: 6, height: 6 };
  const frame = {
    id: 'environment-frame', x: 20, y: 30, width: 480, height: 180,
    children: [provider, localCaller, junction],
    edges: [
      edge('interface-fanout-trunk:shared', 'interface:shared', junction.id, { x: 10, y: 2 }, { x: 103, y: 3 }),
      edge('branch:local', junction.id, localCaller.id, { x: 103, y: 3 }, { x: 150, y: 15 }),
    ],
  };
  const peerBranch = edge('branch:peer', junction.id, peerCaller.id,
    { x: frame.x + 103, y: frame.y + 3 }, { x: 360, y: 20 });
  const layout = { id: 'environment-graph', width: 560, height: 260, children: [peerCaller, frame], edges: [peerBranch] };

  const routeErrors = [];
  refineEnvironmentGraphLayout(layout, routeErrors);

  const trunk = frame.edges.find(item => item.id === 'interface-fanout-trunk:shared').sections[0];
  const externalBranch = layout.edges[0].sections[0];
  const trunkEnd = trunk.endPoint.y + frame.y;
  assert.ok(Math.abs(trunkEnd - externalBranch.startPoint.y) <= 0.5,
    `分叉前后的水平主干和跨层支路应共享同一 y 坐标（绘制容差 0.5px）；主干 ${trunkEnd}，支路 ${externalBranch.startPoint.y}`);
  const finalJunction = { x: frame.x + junction.x, y: frame.y + junction.y, width: junction.width, height: junction.height };
  const branchStart = externalBranch.startPoint;
  const onFinalJunctionCenter = Math.abs(branchStart.x - (finalJunction.x + finalJunction.width / 2)) <= 0.5
    && Math.abs(branchStart.y - (finalJunction.y + finalJunction.height / 2)) <= 0.5;
  assert.ok(onFinalJunctionCenter, '跨图层支路应从统一的真实分叉中心出发');
  assert.deepEqual(routeErrors, [], '跨层共享分支重新路由不应产生新的避障诊断');
});

test('共享分叉点根据真实端点位置落在更合适的分支间隙', () => {
  const edge = (id, source, target, start, end) => ({
    id, sources: [source], targets: [target],
    sections: [{ id: `section:${id}`, startPoint: start, endPoint: end, bendPoints: [] }],
  });
  const source = { id: 'domain:provider', x: 30, y: 160, width: 100, height: 100, children: [
    { id: 'interface:shared', x: 20, y: 38, width: 60, height: 24 },
  ] };
  const firstCaller = { id: 'domain:first-caller', x: 400, y: 25, width: 100, height: 80, children: [] };
  const secondCaller = { id: 'domain:second-caller', x: 400, y: 260, width: 100, height: 80, children: [] };
  const junction = { id: 'interface-junction:shared', x: 250, y: 25, width: 6, height: 6 };
  const frame = {
    id: 'environment-frame', x: 0, y: 0, width: 600, height: 400,
    children: [source, firstCaller, secondCaller, junction],
    edges: [
      edge('interface-fanout-trunk:shared', 'interface:shared', junction.id, { x: 110, y: 210 }, { x: 253, y: 28 }),
      edge('branch:first', junction.id, firstCaller.id, { x: 253, y: 28 }, { x: 400, y: 65 }),
      edge('branch:second', junction.id, secondCaller.id, { x: 253, y: 28 }, { x: 400, y: 300 }),
    ],
  };
  const layout = { id: 'environment-graph', width: 600, height: 400, children: [frame], edges: [] };

  refineEnvironmentGraphLayout(layout);

  assert.ok(Math.abs(junction.x + junction.width / 2 - 450) < 1, '分叉横向位置应跟随调用方所在列');
  assert.ok(Math.abs(junction.y + junction.height / 2 - 210) < 1, '分叉纵向位置应落在两个调用方之间');
  assert.ok(frame.edges.every(item => item.sections?.length), '主干和各支路都应重新计算路线');
});
