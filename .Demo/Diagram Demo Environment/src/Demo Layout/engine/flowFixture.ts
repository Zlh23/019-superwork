import type { FlowScene, MessageNode, ActivationNode } from "./geometry/types";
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

function buildActivation(
  id: string, actorId: string, kind: "lit" | "await",
  box: { x: number; y: number; width: number; height: number },
  pathId?: string, stayId?: string, label?: string,
): ActivationNode {
  const node: ActivationNode = { id, actorId, kind, box };
  if (pathId !== undefined) node.pathId = pathId;
  if (stayId !== undefined) node.stayId = stayId;
  if (label !== undefined) node.label = label;
  return node;
}

function buildReadFixture(
  prefix: string,
  pathId: string,
  labels: {
    rulesToDocs: string;
    docsToWorkspace: string;
    workspaceToGateway: string;
    gatewayToClient: string;
  },
): FlowScene {
  const scene = buildBaseScene();
  scene.messages = [
    buildMsg(`${prefix}1`, "client", "gateway", "GET /api/project", 100, 80, 220, "hop", false, pathId),
    buildMsg(`${prefix}2`, "gateway", "workspace", "readProject()", 140, 220, 360, "call", false, pathId),
    buildMsg(`${prefix}3`, "workspace", "projectDocs", "loadStructure()", 180, 360, 520, "call", false, pathId),
    buildMsg(`${prefix}4`, "projectDocs", "fileRules", "validate()", 220, 520, 660, "call", false, pathId),
    buildMsg(`${prefix}5`, "fileRules", "projectDocs", labels.rulesToDocs, 260, 660, 520, "return", true, pathId),
    buildMsg(`${prefix}6`, "projectDocs", "workspace", labels.docsToWorkspace, 300, 520, 360, "return", true, pathId),
    buildMsg(`${prefix}7`, "workspace", "gateway", labels.workspaceToGateway, 340, 360, 220, "return", true, pathId),
    buildMsg(`${prefix}8`, "gateway", "client", labels.gatewayToClient, 380, 220, 80, "hop", true, pathId),
  ];
  scene.activations = [
    buildActivation("act-gw", "gateway", "lit", { x: 219, y: 100, width: 2, height: 280 }, pathId, "stay-gw"),
    buildActivation("act-ws", "workspace", "lit", { x: 359, y: 140, width: 2, height: 200 }, pathId, "stay-ws"),
    buildActivation("act-docs", "projectDocs", "lit", { x: 519, y: 180, width: 2, height: 120 }, pathId, "stay-docs"),
    buildActivation("act-rules", "fileRules", "lit", { x: 659, y: 220, width: 2, height: 40 }, pathId, "stay-rules"),
    buildActivation("await-ws", "workspace", "await", { x: 354, y: 180, width: 12, height: 120 }, undefined, undefined, "await ProjectDocs"),
    buildActivation("await-docs", "projectDocs", "await", { x: 514, y: 220, width: 12, height: 40 }, undefined, undefined, "await FileRules"),
    buildActivation("await-gw", "gateway", "await", { x: 214, y: 140, width: 12, height: 200 }, undefined, undefined, "await Workspace"),
  ];
  scene.drawingElements = drawingElements(scene);
  return scene;
}

export function buildNormalReadFixture(): FlowScene {
  return buildReadFixture("m", "normal", {
    rulesToDocs: "rules OK",
    docsToWorkspace: "project data",
    workspaceToGateway: "project snapshot",
    gatewayToClient: "project",
  });
}

export function buildWarningFixture(): FlowScene {
  return buildReadFixture("w", "warning", {
    rulesToDocs: "warnings found",
    docsToWorkspace: "data + warnings",
    workspaceToGateway: "snapshot + warnings",
    gatewayToClient: "project (warnings)",
  });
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
    buildActivation("act-gw", "gateway", "lit", { x: 219, y: 100, width: 2, height: 200 }, "error", "stay-gw"),
    buildActivation("act-ws", "workspace", "lit", { x: 359, y: 140, width: 2, height: 120 }, "error", "stay-ws"),
    buildActivation("act-docs", "projectDocs", "lit", { x: 519, y: 180, width: 2, height: 40 }, "error", "stay-docs"),
    buildActivation("await-ws", "workspace", "await", { x: 354, y: 180, width: 12, height: 40 }, undefined, undefined, "await ProjectDocs"),
    buildActivation("await-gw", "gateway", "await", { x: 214, y: 140, width: 12, height: 120 }, undefined, undefined, "await Workspace"),
  ];
  scene.drawingElements = drawingElements(scene);
  return scene;
}