import test from 'node:test';
import assert from 'node:assert/strict';
import { superworkTest } from '../testKit.mjs';
import { environmentBoundaryInterfaces, environmentLayoutInput } from '../../src/ProjectExplorer/components/ProjectGraphView.tsx';
import { edgeCrossingCount, refineEnvironmentGraphLayout, runOptimizedEnvironmentGraphLayout } from '../../src/ProjectExplorer/components/refineEnvironmentGraphLayout.ts';
import { fallbackElkLayout, findLayoutNode, runElkLayout } from '../../src/ProjectExplorer/components/elkGraphLayout.ts';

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

superworkTest(
  {
    testId: 'test/features/projectGraphLayout.test.mjs#跨 Environment 连线交叉时按 Interface 对端重排并重新布局',
    targetIds: ['project-explorer'],
    requiresReview: false,
    expectedOutput: '跨 Environment Interface 根据实际对端重排；重新布局不会增加连线交叉，且不会新增避障错误。',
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
      { id: 'superwork-skills', environmentId: 'agent', name: 'SuperworkSkills', accent: '#3b9d9a' },
    ],
    interfaces: [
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
      { id: 'project-data-runtime-services:project-validation', interfaceId: 'data-runtime', definitionDomainId: 'project-data', callerDomainId: 'project-validation', title: '本地项目数据服务' },
      { id: 'local-project-list:workspace-layout', interfaceId: 'project-list', definitionDomainId: 'project-data', callerDomainId: 'workspace-layout', title: '本地项目目录列表' },
      { id: 'project-workspace-session:workspace-layout', interfaceId: 'workspace-state', definitionDomainId: 'project-data', callerDomainId: 'workspace-layout', title: '项目工作区状态' },
      { id: 'project-explorer-component-api:workspace-layout', interfaceId: 'project-explorer-api', definitionDomainId: 'project-explorer', callerDomainId: 'workspace-layout', title: '组件接口' },
      { id: 'superwork-mcp-api:superwork-skills', interfaceId: 'document-mcp', definitionDomainId: 'project-data', callerDomainId: 'superwork-skills', title: 'Superwork 文档 MCP' },
      { id: 'test-window-component:workspace-layout', interfaceId: 'test-window', definitionDomainId: 'project-validation', callerDomainId: 'workspace-layout', title: '测试浮窗' },
      { id: 'project-validation-test-runs:superwork-skills', interfaceId: 'test-control', definitionDomainId: 'project-validation', callerDomainId: 'superwork-skills', title: '测试控制与查询 MCP' },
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
  assert.deepEqual(order.slice(0, 2), ['test-report', 'test-control'], '对端 Environment 靠上的接口应移到上方');
  assert.deepEqual(errors, [], '重新布局不能新增避障错误');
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
