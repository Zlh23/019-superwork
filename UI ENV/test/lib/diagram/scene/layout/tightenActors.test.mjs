import test from "node:test";
import assert from "node:assert/strict";

const { refitEnvironmentBoxes, compressHorizontalGaps } = await import("../../../../../src/Diagram/scene/layout/tightenActors.ts");

const actor = (id, envId, centerX) => ({
  id,
  name: id,
  envId,
  kind: "module",
  color: "#fff",
  centerX,
  header: { x: centerX - 30, y: 20, width: 60, height: 24 },
  footer: null,
  lineY1: 44,
  lineY2: 400,
});

test("Environment 框始终以成员 Domain 车道为中心", () => {
  const scene = {
    width: 900,
    height: 500,
    actors: [
      actor("UI", "UI ENV", 100),
      actor("McpServer", "Backend ENV", 250),
      actor("Agent", "Agent ENV", 400),
      actor("Builder", "Agent ENV", 550),
      actor("Tester", "Agent ENV", 700),
    ],
    environments: [
      { id: "UI ENV", name: "UI ENV", box: { x: 60, y: 0, width: 80, height: 460 }, actorIds: ["UI"], exportIds: [] },
      { id: "Backend ENV", name: "Backend ENV", box: { x: 210, y: 0, width: 80, height: 460 }, actorIds: ["McpServer"], exportIds: [] },
      { id: "Agent ENV", name: "Agent ENV", box: { x: 360, y: 0, width: 380, height: 460 }, actorIds: ["Agent", "Builder", "Tester"], exportIds: [] },
    ],
    messages: [
      { id: "backend-to-agent", fromId: "McpServer", toId: "Agent", label: "Prompt", y: 160, x1: 250, x2: 400, kind: "call", dashed: false },
    ],
    notes: [
      // 接口外缘必须在边界端口内侧。
      { id: "backend-interface", text: "onPresent", actorId: "McpServer", box: { x: 140, y: 100, width: 240, height: 28 }, role: "interface" },
      { id: "agent-interface", text: "buildDocs", actorId: "Agent", box: { x: 350, y: 100, width: 100, height: 28 }, role: "interface" },
    ],
    stages: [],
    substages: [],
    tabGroups: [],
    frames: [],
    activations: [],
    source: "",
  };

  refitEnvironmentBoxes(scene);

  for (const env of scene.environments) {
    const members = scene.actors.filter((item) => item.envId === env.name);
    const laneCenter = (
      Math.min(...members.map((item) => item.centerX)) +
      Math.max(...members.map((item) => item.centerX))
    ) / 2;
    const frameCenter = env.box.x + env.box.width / 2;
    assert.equal(frameCenter, laneCenter, `${env.name} 框必须与成员车道同轴`);
  }

  const ordered = [...scene.environments].sort((a, b) => a.box.x - b.box.x);
  for (let index = 1; index < ordered.length; index++) {
    const previousRight = ordered[index - 1].box.x + ordered[index - 1].box.width;
    assert.ok(
      ordered[index].box.x >= previousRight + 12,
      `${ordered[index - 1].name} 与 ${ordered[index].name} 外框必须保留防碰撞间距`,
    );
  }

  const backend = scene.actors.find((item) => item.id === "McpServer");
  const backendEnv = scene.environments.find((item) => item.name === "Backend ENV");
  const backendNote = scene.notes.find((item) => item.id === "backend-interface");
  const agent = scene.actors.find((item) => item.id === "Agent");
  const message = scene.messages[0];
  assert.ok(
    backendNote.box.x >= backendEnv.box.x &&
      backendNote.box.x + backendNote.box.width <= backendEnv.box.x + backendEnv.box.width,
    "宽 Interface 必须包在 Environment 内，避免边界 stub 反向",
  );
  assert.equal(
    backendNote.box.x + backendNote.box.width / 2 - backend.centerX,
    10,
    "Environment 刚性位移必须保留 Interface 与 Domain 的相对位置",
  );
  assert.equal(message.x1, backend.centerX, "消息起点必须随发送 Domain 一起移动");
  assert.equal(message.x2, agent.centerX, "消息终点必须随接收 Domain 一起移动");
});


test("水平压缩为宽控制器接口留下调用通道", () => {
  const scene={width:600,height:500,actors:[actor("Annotation","UI ENV",100),actor("Layout","UI ENV",277)],environments:[],
    notes:[{id:"controller",actorId:"Annotation",role:"interface",box:{x:-70,y:100,width:340,height:22}}, {id:"caller",actorId:"Layout",role:"interface",box:{x:217,y:60,width:120,height:22}}],
    messages:[],stages:[],substages:[],tabGroups:[],frames:[],activations:[]};
  compressHorizontalGaps(scene,0.68);
  assert.ok(scene.actors[1].centerX-scene.actors[0].centerX >= 170+60+16);
});
