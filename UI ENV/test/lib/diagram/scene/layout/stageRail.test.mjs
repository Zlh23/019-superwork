import test from "node:test";
import assert from "node:assert/strict";

const {
  reserveStageRailSpace,
  connectStageRail,
} = await import("../../../../../src/Diagram/geometry/layout/stageRailGeometry.ts");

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
      { id: "in", text: "different display", interfaceTarget:{domain:"Catalog",interface:"listProjects",envName:"Backend"}, actorId: "Catalog", box: { x: 140, y: 90, width: 80, height: 24 }, role: "interface" },
      { id: "out", text: "different display", interfaceTarget:{domain:"Layout",interface:"loadProject",envName:"UI"}, actorId: "Layout", box: { x: 340, y: 280, width: 90, height: 24 }, role: "interface" },
    ],
    stages: [], substages: [], tabGroups: [], frames: [], activations: [], decisions: [], source: "",
  };
}

const meta = {
  stages: ["发现"], active: new Set(["发现"]),
  stageIOName: "发现",
  stageInputs: [{ domain: "Catalog", interface: "listProjects", anchor:{kind:"interface",id:"in"} }],
  stageOutputs: [{ domain: "Layout", interface: "loadProject", anchor:{kind:"interface",id:"out"} }],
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
  scene.notes.push({id: "closing", text: "changed display", eventName:"WorkspaceClosing", actorId: "Layout", role: "event-in", box: {x: 340, y: 320, width: 100, height: 24}});
  const closingMeta = {...meta, stageOutputs: [{domain: "Layout", interface: "endWorkspace", sourceDomain: "Layout", sourceEvent: "WorkspaceClosing", anchor:{kind:"interface",id:"closing"}}]};
  reserveStageRailSpace(scene, closingMeta);
  connectStageRail(scene, closingMeta);
  const curve = scene.stageRail.curves.find((c) => c.kind === "out");
  assert.equal(curve.sceneEnd.y, 350);
  assert.equal(curve.sceneEnd.x, 446);
});

test("同名Interface属于不同Domain时入口按契约Domain定位", () => {
  const scene=fixture();
  scene.notes.unshift({id:"wrong",text:"interface listProjects",actorId:"Layout",role:"interface",interfaceTarget:{domain:"Layout",interface:"listProjects",envName:"UI"},box:{x:340,y:40,width:90,height:24}});
  reserveStageRailSpace(scene,meta);connectStageRail(scene,meta);
  const curve=scene.stageRail.curves.find(curve=>curve.kind==='in');
  assert.equal(curve.sceneEnd.y,84);
});

test("续行出口使用编译端点，即使其他Interface显示在更低位置", () => {
  const scene=fixture();
  scene.decisions=[{id:"decision",cx:180,cy:100,rx:20,ry:15,cases:[{target:"loadProject",label:"continue",immediate:false}],continuationAnchor:{kind:"message",id:"m0"}}];
  const bound={...meta,stageOutputs:[{...meta.stageOutputs[0],decisionAnchor:{id:"decision",immediate:false,label:"continue"}}]};
  reserveStageRailSpace(scene,bound);connectStageRail(scene,bound);
  const output=scene.stageRail.curves.find(curve=>curve.kind==='out');
  assert.equal(output.sceneEnd.y,180);
});

test("普通出口使用后端终止锚点，不把转移目标接口当作当前终点", () => {
  const scene=fixture();
  const declared={...meta,stageOutputs:[{domain:"Layout",interface:"loadProject",anchor:{kind:"message",id:"m0"}}]};
  reserveStageRailSpace(scene,declared);connectStageRail(scene,declared);
  assert.equal(scene.stageRail.curves.find(curve=>curve.kind==='out').sceneEnd.y,180);
  const missing={...meta,stageOutputs:[{domain:"Layout",interface:"loadProject"}]};
  reserveStageRailSpace(scene,missing);connectStageRail(scene,missing);
  assert.equal(scene.stageRail.curves.some(curve=>curve.kind==='out'),false);
  assert.equal(scene.stageRail.outputs.length,1);
});

test("出口只定位后端声明的决策，忽略前面无关决策", () => {
 const scene=fixture();
 scene.decisions=[{id:"wrong",cx:50,cy:50,rx:20,ry:15,cases:[]},{id:"right",cx:180,cy:100,rx:20,ry:15,cases:[]}];
 const bound={...meta,stageOutputs:[{...meta.stageOutputs[0],decisionAnchor:{id:"right",immediate:true,label:"ready"}}]};
 reserveStageRailSpace(scene,bound);connectStageRail(scene,bound);
 assert.deepEqual(scene.stageRail.curves.find(x=>x.kind==='out').sceneEnd,{x:200,y:100});
 bound.stageOutputs[0].decisionAnchor.id="missing";
 connectStageRail(scene,bound);
 assert.equal(scene.stageRail.curves.some(x=>x.kind==='out'),false);
});
test("同源多个出口分开孔位而不移动源端点", () => {
 const scene=fixture(); const bound={...meta,stageOutputs:[meta.stageOutputs[0],{...meta.stageOutputs[0],interface:"other"}]};
 reserveStageRailSpace(scene,bound);connectStageRail(scene,bound);
 const curves=scene.stageRail.curves.filter(x=>x.kind==='out');
 assert.deepEqual(curves.map(x=>x.sceneEnd),[{x:436,y:310},{x:436,y:310}]);
 assert.notEqual(curves[0].y1,curves[1].y1);
});

test("输入缺少编译端点时保留孔，不连接同名接口", () => {
 const scene=fixture();const bound={...meta,stageInputs:[{domain:"Catalog",interface:"listProjects"}]};
 reserveStageRailSpace(scene,bound);connectStageRail(scene,bound);
 assert.equal(scene.stageRail.curves.some(x=>x.kind==='in'),false);
 assert.equal(scene.stageRail.inputs.length,1);
});

test("Stage IO curve binds its declared socket explicitly",()=>{
 const scene=fixture();
 reserveStageRailSpace(scene,meta);connectStageRail(scene,meta);
 assert.equal(scene.stageRail.curves.length,2);
 for(const curve of scene.stageRail.curves) assert.ok((curve.kind==='in'?scene.stageRail.inputs:scene.stageRail.outputs).some(socket=>socket.id===curve.socketId));
});
