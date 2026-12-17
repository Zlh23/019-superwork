import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { FREE_PORT_LAYOUT_ALGORITHM, freePortLayoutCacheKey, freePortLayoutSnapshotKey } from "@021/frontend-engine-ui";
import { superworkTest } from "../testKit.mjs";
import { environmentFreePortGraph } from "../../src/ProjectExplorer/graphAdapters/environmentFreePortGraph.ts";
import { projectFreePortGraph } from "../../src/ProjectExplorer/graphAdapters/projectFreePortGraph.ts";
import { loadSuperworkProject } from "../../../Backend/src/ProjectData/localWorkspaceData.ts";

const fixture = JSON.parse(await readFile(new URL("../fixtures/environment-interface-order-019.json", import.meta.url), "utf8"));

superworkTest(
  {
    testId: "test-domain-project-explorer",
    targetIds: ["project-explorer"],
    requiresReview: false,
    expectedOutput: "019 将当前 Environment 的 Domain、Interface、调用关系与边界 peer 适配为 021 FreePortGraph，未连接 Interface 也保留为可见 Port。",
  },
  import.meta.url,
  "Environment 图适配保留 Domain、未连接 Interface 与一对多目标",
  async () => {
    const project = structuredClone(fixture);
    project.interfaces.push({
      interfaceId: "unconnected-project-explorer-port",
      definitionDomainId: "project-explorer",
      title: "未连接的组件接口",
      name: "无调用方",
    });

    const model = environmentFreePortGraph(project, "frontend");
    assert.deepEqual(model.graph.containerGroups, [{ id: "frontend", label: "Frontend" }]);
    assert.deepEqual(model.graph.nodes.filter(node => node.containerGroupId === "frontend").map(node => node.id), [
      "domain:project-explorer",
      "domain:project-test-view",
      "domain:workspace-layout",
    ]);

    const owner = model.graph.nodes.find(node => node.id === "domain:project-explorer");
    const unusedPort = owner.groups.flatMap(group => group.portIds.map(portId => ({ portId, label: group.portLabels?.[portId] })))
      .find(port => port.label === "未连接的组件接口");
    assert.ok(unusedPort, "an unused declared Interface remains visible as an output Port");
    assert.equal(model.portInterfaces.get(unusedPort.portId), "unconnected-project-explorer-port");
    assert.ok(!model.graph.edges.some(edge => edge.sourcePortId === unusedPort.portId || edge.targetPortId === unusedPort.portId),
      "an unconnected Interface does not gain a fabricated relationship");

    const backendFanout = model.graph.edges.find(edge => edge.id.startsWith("fanout:")
      && edge.label === "Frontend–Backend HTTP API");
    assert.equal(backendFanout.targetPortIds.length, 2, "the two real Backend callers remain targets of one logical fan-out Edge");
    assert.deepEqual(model.nodeSelections.get("domain:workspace-layout"), { kind: "domain", id: "workspace-layout" });
  },
);

superworkTest(
  {
    testId: "test-project-explorer-external-interface-adapter",
    targetIds: ["project-explorer"],
    requiresReview: false,
    expectedOutput: "Environment 图只显示相关外部 Environment 与其真实 Interface Port，并保留本地 Interface 选择映射。",
  },
  import.meta.url,
  "外部服务以真实 Port 接入 Environment 图",
  async () => {
    const model = environmentFreePortGraph(fixture, "agent");
    const peer = model.graph.nodes.find(node => node.id === "peer-external-environment:codex-cli-app-server");
    assert.equal(peer?.label, "Codex CLI app-server");
    assert.equal(peer.containerGroupId, undefined, "external peers remain outside the current Environment Group");
    const port = peer.groups.flatMap(group => group.portIds)[0];
    assert.equal(model.portInterfaces.get(port), "codex-cli-app-server");
    assert.equal(model.nodeSelections.has(peer.id), false, "an external Environment is not mapped to an internal Environment selector");
    assert.ok(model.graph.edges.some(edge => edge.sourcePortId === port), "the declared external Interface Port is used by its real communication Edge");
  },
);

superworkTest(
  {
    testId: "test-project-explorer-project-graph-derivation",
    targetIds: ["project-explorer"],
    requiresReview: false,
    expectedOutput: "项目图由 Environment 图适配结果推导为 Environment 间 Node-to-Node 关系，不保存或渲染独立 Interface/Port 数据。",
  },
  import.meta.url,
  "项目图从 Environment 图派生环境节点与关系",
  async () => {
    const model = projectFreePortGraph(fixture);
    assert.ok(model.graph.nodes.length > 0);
    assert.equal(model.graph.containerGroups.length, 0, "the project overview has no nested Environment Group");
    assert.ok(model.graph.nodes.every(node => node.groups.length === 0), "project nodes do not expose Environment-level Interface Ports");
    assert.ok(model.graph.nodes.every(node => node.id.startsWith("environment:") || node.id.startsWith("external-environment:")));
    assert.ok(model.graph.edges.every(edge => edge.sourceNodeId.startsWith("environment:")
      || edge.sourceNodeId.startsWith("external-environment:")));
    assert.ok(model.graph.edges.every(edge => edge.targetNodeId.startsWith("environment:")
      || edge.targetNodeId.startsWith("external-environment:")));
  },
);

superworkTest(
  {
    testId: "test-environment-algorithm-b-layout-cache-contract",
    targetIds: ["019-superwork", "frontend", "backend", "agent"],
    requiresReview: false,
    expectedOutput: "Backend 启动与图文档变化时自动排队计算 021 Algorithm B，并持久化通过几何硬约束的结果；Frontend 只轮询状态并读取布局快照。",
  },
  import.meta.url,
  "Project 与 Environment 使用 Algorithm B 输入指纹和持久缓存",
  async () => {
    assert.match(FREE_PORT_LAYOUT_ALGORITHM, /^021-algorithm-b-gpu-v[0-9]+$/u);
    const snapshot = await loadSuperworkProject({ projectName: "019-superwork", includeSourceLineCounts: false });
    assert.ok(snapshot.environments.length > 0, "The project must expose Environment graphs for regression acceptance");
    const assertLayoutCache = async (scope, graph, label) => {
      const snapshotKey = freePortLayoutSnapshotKey(graph);
      const cacheKey = freePortLayoutCacheKey(graph);
      const query = new URLSearchParams({ name: "019-superwork", scope, cacheKey, snapshotKey });
      const response = await fetch(`http://127.0.0.1:9666/api/project/layout-cache?${query}`, { cache: "no-store" });
      assert.equal(response.ok, true, `${label} layout cache endpoint returned HTTP ${response.status}`);
      const body = await response.json();
      assert.ok(["idle", "queued", "running", "ready", "failed"].includes(body.status?.status), `${label} cache status must be a Backend job state`);
      if (body.status?.status !== "ready") {
        assert.equal(body.snapshot, null, `${label} cache miss must not expose a stale Algorithm A snapshot`);
        return;
      }
      assert.equal(body.snapshot?.key, snapshotKey, `${label} persisted snapshot must match the Algorithm B graph input`);
      assert.equal(body.status?.key, cacheKey, `${label} cache state must match the shared versioned cache identity`);
      const geometry = body.snapshot?.result?.optimized?.geometryChecks;

      assert.ok(geometry, `${label} Algorithm B must return hard-geometry diagnostics`);
      assert.equal(geometry.ok, true, `${label} failed hard geometry acceptance: ${JSON.stringify(geometry)}`);
      assert.equal(geometry.pairwiseClear, true, `${label} Nodes must preserve their required clearance`);
      assert.equal(geometry.laneClean, true, `${label} distinct routes must preserve their required lane spacing`);
      assert.equal(geometry.portLabelsClean, true, `${label} output Port labels must remain clear`);
      assert.equal(geometry.orthogonal, true, `${label} every emitted route must remain orthogonal`);
      assert.equal(geometry.groupBoundaryClean, true, `${label} routes must preserve Environment Group boundary clearance`);
    };
    await assertLayoutCache("project", projectFreePortGraph(snapshot.project.projectGraph).graph, "Project");
    for (const environment of snapshot.environments) {
      await assertLayoutCache(
        `environment:${environment.id}`,
        environmentFreePortGraph(snapshot.project.projectGraph, environment.id).graph,
        environment.name,
      );
    }
  },
);
