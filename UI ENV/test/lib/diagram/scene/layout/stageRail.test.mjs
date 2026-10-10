import test from "node:test";
import assert from "node:assert/strict";

const {
  reserveStageRailSpace,
  connectStageRail,
} = await import("../../../../../src/Diagram/scene/layout/stageRail.ts");

function fixture() {
  return {
    width: 520,
    height: 420,
    actors: [
      {
        id: "Catalog", name: "Catalog", envId: "Backend", kind: "module",
        centerX: 180, header: { x: 145, y: 30, width: 70, height: 26 },
        footer: null, lineY1: 56, lineY2: 360, color: "#fff",
      },
      {
        id: "Layout", name: "Layout", envId: "UI", kind: "module",
        centerX: 380, header: { x: 340, y: 30, width: 80, height: 26 },
        footer: null, lineY1: 56, lineY2: 360, color: "#fff",
      },
    ],
    environments: [
      { id: "Backend", name: "Backend", box: { x: 120, y: 10, width: 120, height: 370 }, actorIds: ["Catalog"], exportIds: [] },
      { id: "UI", name: "UI", box: { x: 320, y: 10, width: 120, height: 370 }, actorIds: ["Layout"], exportIds: [] },
    ],
    messages: [
      { id: "m0", fromId: "Catalog", toId: "Layout", label: "ProjectCatalog", y: 180, x1: 180, x2: 380, kind: "call", dashed: false },
    ],
    notes: [
      { id: "in", text: "interface listProjects", actorId: "Catalog", box: { x: 140, y: 90, width: 80, height: 24 }, role: "interface" },
      { id: "out", text: "interface loadProject", actorId: "Layout", box: { x: 340, y: 280, width: 90, height: 24 }, role: "interface" },
    ],
    stages: [], substages: [], tabGroups: [], frames: [], activations: [], decisions: [], source: "",
  };
}

const meta = {
  stages: ["发现"], active: new Set(["发现"]),
  stageIOName: "发现",
  stageInputs: [{ domain: "Catalog", interface: "listProjects" }],
  stageOutputs: [{ domain: "Layout", interface: "loadProject" }],
};

test("Stage rail overlay：不挤占主 Scene，只绑定 scene 锚点", () => {
  const scene = fixture();
  const envX = scene.environments[0].box.x;

  reserveStageRailSpace(scene, meta);

  assert.ok(scene.stageRail, "预留阶段必须创建 rail 模型");
  assert.equal(scene.stageRail.overlay, true, "rail 必须是 overlay");
  assert.equal(scene.environments[0].box.x, envX, "overlay 不得平移主 Scene");
  assert.equal(scene.stageRail.curves.length, 0, "预留阶段不能提前猜连接端点");

  connectStageRail(scene, meta);

  assert.equal(scene.environments[0].box.x, envX, "连接后仍不得平移主 Scene");
  const output = scene.stageRail.curves.find((curve) =>
    String(curve.id).startsWith("curve-out-"),
  );
  assert.ok(output?.sceneEnd, "输出必须保留主图侧 scene 锚点");
  const outIface = scene.notes.find((note) => note.id === "out");
  // 输出锚到匹配的 out interface 右下角外侧（角外 gap=6）
  assert.equal(
    output.sceneEnd.x,
    outIface.box.x + outIface.box.width + 6,
    "输出锚点应对齐 out interface 右下角外侧",
  );
  assert.equal(
    output.sceneEnd.y,
    outIface.box.y + outIface.box.height + 6,
    "输出锚点 Y 应对齐 out interface 底边外侧",
  );
  const input = scene.stageRail.curves.find((curve) =>
    String(curve.id).startsWith("curve-in-"),
  );
  const iface = scene.notes.find((note) => note.id === "in");
  assert.equal(
    input?.sceneEnd?.x,
    iface.box.x + iface.box.width + 6,
    "输入锚在 interface 右上角外侧（IO 在右栏）",
  );
  assert.equal(input?.sceneEnd?.y, iface.box.y - 6, "输入锚 Y 对齐 interface 顶边外侧");
  assert.ok(scene.stageRail.outWidth > 0, "应有右侧 IO 栏宽度");
  assert.equal(
    scene.stageRail.box.width,
    scene.stageRail.outWidth,
    "输入输出同宽同栏",
  );
  assert.ok(scene.stageRail.inputs.length >= 1, "应有入口孔");
  assert.ok(scene.stageRail.outputs.length >= 1, "应有出口孔");
});


test("事件结束出口从关闭事件离开，不锚到此前的阶段 Interface", () => {
  const scene = fixture();
  scene.notes.push({id: "closing", text: "in-event WorkspaceClosing", actorId: "Layout", role: "event-in", box: {x: 340, y: 320, width: 100, height: 24}});
  const closingMeta = {...meta, stageOutputs: [{domain: "Layout", interface: "endWorkspace", sourceDomain: "Layout", sourceEvent: "WorkspaceClosing"}]};
  reserveStageRailSpace(scene, closingMeta);
  connectStageRail(scene, closingMeta);
  const curve = scene.stageRail.curves.find((c) => c.kind === "out");
  assert.equal(curve.sceneEnd.y, 350);
  assert.equal(curve.sceneEnd.x, 446);
});
