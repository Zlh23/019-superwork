import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { superworkTest } from "../testKit.mjs";
import { environmentFreePortGraph } from "../../src/ProjectExplorer/components/EnvironmentGraphSpaceCanvas.tsx";
import { projectFreePortGraph } from "../../src/ProjectExplorer/components/ProjectGraphSpaceCanvas.tsx";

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
