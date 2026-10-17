import type { FlowScene, MessageNode } from "./geometry/types";
import { drawingElements } from "./geometry/drawingElements";

function buildBaseScene(): FlowScene {
  return {
    width: 800,
    height: 480,
    environments: [
      {
        id: "ui",
        name: "UI ENV",
        box: { x: 10, y: 10, width: 140, height: 460 },
        colors: [],
        actorIds: ["client"],
        exportIds: [],
        collapsed: false,
      },
      {
        id: "backend",
        name: "Backend ENV",
        box: { x: 170, y: 10, width: 550, height: 460 },
        colors: [],
        actorIds: ["gateway", "workspace", "projectDocs", "fileRules"],
        exportIds: [],
        collapsed: false,
      },
    ],
    actors: [
      {
        id: "client",
        name: "Client",
        envId: "ui",
        kind: "human",
        color: "#1e293b",
        centerX: 80,
        header: { x: 20, y: 50, width: 120, height: 24 },
        footer: null,
        lineY1: 80,
        lineY2: 456,
      },
      {
        id: "gateway",
        name: "Gateway",
        envId: "backend",
        kind: "module",
        color: "#3b82f6",
        centerX: 220,
        header: { x: 160, y: 50, width: 120, height: 24 },
        footer: { x: 160, y: 456, width: 120, height: 20 },
        lineY1: 80,
        lineY2: 456,
      },
      {
        id: "workspace",
        name: "Workspace",
        envId: "backend",
        kind: "module",
        color: "#3b82f6",
        centerX: 360,
        header: { x: 300, y: 50, width: 120, height: 24 },
        footer: { x: 300, y: 456, width: 120, height: 20 },
        lineY1: 80,
        lineY2: 456,
      },
      {
        id: "projectDocs",
        name: "ProjectDocuments",
        envId: "backend",
        kind: "module",
        color: "#3b82f6",
        centerX: 520,
        header: { x: 460, y: 50, width: 120, height: 24 },
        footer: { x: 460, y: 456, width: 120, height: 20 },
        lineY1: 80,
        lineY2: 456,
      },
      {
        id: "fileRules",
        name: "FileRules",
        envId: "backend",
        kind: "module",
        color: "#3b82f6",
        centerX: 660,
        header: { x: 600, y: 50, width: 120, height: 24 },
        footer: { x: 600, y: 456, width: 120, height: 20 },
        lineY1: 80,
        lineY2: 456,
      },
    ],
    messages: [],
    notes: [],
    decisions: [],
    tabGroups: [],
    frames: [],
    activations: [],
  };
}

function buildMsg(
  id: string, from: string, to: string, label: string, y: number,
  x1: number, x2: number, kind: "call" | "return" | "hop", dashed: boolean,
  pathId?: string,
): MessageNode {
  const node: MessageNode = {
    id, fromId: from, toId: to, label, y, x1, x2, kind, dashed,
    labelPlacement: { midX: (x1 + x2) / 2, aboveY: y - 8, belowY: y + 8 },
  };
  if (pathId) node.pathId = pathId;
  return node;
}

export function buildNormalReadFixture(): FlowScene {
  const scene = buildBaseScene();
  scene.messages = [
    buildMsg("m1", "client", "gateway", "GET /api/project", 100, 80, 220, "hop", false, "normal"),
    buildMsg("m2", "gateway", "workspace", "readProject()", 140, 220, 360, "call", false, "normal"),
    buildMsg("m3", "workspace", "projectDocs", "loadStructure()", 180, 360, 520, "call", false, "normal"),
    buildMsg("m4", "projectDocs", "fileRules", "validate()", 220, 520, 660, "call", false, "normal"),
    buildMsg("m5", "fileRules", "projectDocs", "rules OK", 260, 660, 520, "return", true, "normal"),
    buildMsg("m6", "projectDocs", "workspace", "project data", 300, 520, 360, "return", true, "normal"),
    buildMsg("m7", "workspace", "gateway", "project snapshot", 340, 360, 220, "return", true, "normal"),
    buildMsg("m8", "gateway", "client", "project", 380, 220, 80, "hop", true, "normal"),
  ];
  scene.activations = [
    { id: "act-gw", actorId: "gateway", kind: "lit", box: { x: 219, y: 100, width: 2, height: 280 }, pathId: "normal", stayId: "stay-gw" },
    { id: "act-ws", actorId: "workspace", kind: "lit", box: { x: 359, y: 140, width: 2, height: 200 }, pathId: "normal", stayId: "stay-ws" },
    { id: "act-docs", actorId: "projectDocs", kind: "lit", box: { x: 519, y: 180, width: 2, height: 120 }, pathId: "normal", stayId: "stay-docs" },
    { id: "act-rules", actorId: "fileRules", kind: "lit", box: { x: 659, y: 220, width: 2, height: 40 }, pathId: "normal", stayId: "stay-rules" },
    { id: "await-ws", actorId: "workspace", kind: "await", box: { x: 354, y: 180, width: 12, height: 120 }, label: "await ProjectDocs" },
    { id: "await-docs", actorId: "projectDocs", kind: "await", box: { x: 514, y: 220, width: 12, height: 40 }, label: "await FileRules" },
    { id: "await-gw", actorId: "gateway", kind: "await", box: { x: 214, y: 140, width: 12, height: 200 }, label: "await Workspace" },
  ];
  scene.drawingElements = drawingElements(scene);
  return scene;
}

export function buildWarningFixture(): FlowScene {
  const scene = buildBaseScene();
  scene.messages = [
    buildMsg("w1", "client", "gateway", "GET /api/project", 100, 80, 220, "hop", false, "warning"),
    buildMsg("w2", "gateway", "workspace", "readProject()", 140, 220, 360, "call", false, "warning"),
    buildMsg("w3", "workspace", "projectDocs", "loadStructure()", 180, 360, 520, "call", false, "warning"),
    buildMsg("w4", "projectDocs", "fileRules", "validate()", 220, 520, 660, "call", false, "warning"),
    buildMsg("w5", "fileRules", "projectDocs", "warnings found", 260, 660, 520, "return", true, "warning"),
    buildMsg("w6", "projectDocs", "workspace", "data + warnings", 300, 520, 360, "return", true, "warning"),
    buildMsg("w7", "workspace", "gateway", "snapshot + warnings", 340, 360, 220, "return", true, "warning"),
    buildMsg("w8", "gateway", "client", "project (warnings)", 380, 220, 80, "hop", true, "warning"),
  ];
  scene.activations = [
    { id: "act-gw", actorId: "gateway", kind: "lit", box: { x: 219, y: 100, width: 2, height: 280 }, pathId: "warning", stayId: "stay-gw" },
    { id: "act-ws", actorId: "workspace", kind: "lit", box: { x: 359, y: 140, width: 2, height: 200 }, pathId: "warning", stayId: "stay-ws" },
    { id: "act-docs", actorId: "projectDocs", kind: "lit", box: { x: 519, y: 180, width: 2, height: 120 }, pathId: "warning", stayId: "stay-docs" },
    { id: "act-rules", actorId: "fileRules", kind: "lit", box: { x: 659, y: 220, width: 2, height: 40 }, pathId: "warning", stayId: "stay-rules" },
    { id: "await-ws", actorId: "workspace", kind: "await", box: { x: 354, y: 180, width: 12, height: 120 }, label: "await ProjectDocs" },
    { id: "await-docs", actorId: "projectDocs", kind: "await", box: { x: 514, y: 220, width: 12, height: 40 }, label: "await FileRules" },
    { id: "await-gw", actorId: "gateway", kind: "await", box: { x: 214, y: 140, width: 12, height: 200 }, label: "await Workspace" },
  ];
  scene.drawingElements = drawingElements(scene);
  return scene;
}

export function buildErrorFixture(): FlowScene {
  const scene = buildBaseScene();
  // Error path does not call FileRules
  scene.actors = scene.actors.filter(a => a.id !== "fileRules");
  scene.environments[1].actorIds = ["gateway", "workspace", "projectDocs"];
  scene.messages = [
    buildMsg("e1", "client", "gateway", "GET /api/project", 100, 80, 220, "hop", false, "error"),
    buildMsg("e2", "gateway", "workspace", "readProject()", 140, 220, 360, "call", false, "error"),
    buildMsg("e3", "workspace", "projectDocs", "loadStructure()", 180, 360, 520, "call", false, "error"),
    buildMsg("e4", "projectDocs", "workspace", "file not found", 220, 520, 360, "return", true, "error"),
    buildMsg("e5", "workspace", "gateway", "error: not found", 260, 360, 220, "return", true, "error"),
    buildMsg("e6", "gateway", "client", "error", 300, 220, 80, "hop", true, "error"),
  ];
  scene.activations = [
    { id: "act-gw", actorId: "gateway", kind: "lit", box: { x: 219, y: 100, width: 2, height: 200 }, pathId: "error", stayId: "stay-gw" },
    { id: "act-ws", actorId: "workspace", kind: "lit", box: { x: 359, y: 140, width: 2, height: 120 }, pathId: "error", stayId: "stay-ws" },
    { id: "act-docs", actorId: "projectDocs", kind: "lit", box: { x: 519, y: 180, width: 2, height: 40 }, pathId: "error", stayId: "stay-docs" },
    { id: "await-ws", actorId: "workspace", kind: "await", box: { x: 354, y: 180, width: 12, height: 40 }, label: "await ProjectDocs" },
    { id: "await-gw", actorId: "gateway", kind: "await", box: { x: 214, y: 140, width: 12, height: 120 }, label: "await Workspace" },
  ];
  scene.drawingElements = drawingElements(scene);
  return scene;
}