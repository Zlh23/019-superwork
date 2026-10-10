import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildStageMapLayout,
  buildStageMapEdges,
  findMergeArrows,
  PORT_R,
  EXIT_R,
} from "../../../src/Diagram/stageMapModel.ts";

const require = createRequire(import.meta.url);
const Flow = require("../../../../Backend ENV/src/flow.cjs");
const { loadProjectSource } = require("../../../../Backend ENV/src/Compiler/loadProjectSource.cjs");
const HERE = path.dirname(fileURLToPath(import.meta.url));

test("StageMap：Plan 暴露入口与推导出口，不依赖 stage 尾代码 out", async () => {
  const ir = Flow.parseFlow(loadProjectSource(path.resolve(HERE, "../../../docs")));
  const layout = await buildStageMapLayout(ir.stages, ir.tabGroups, ir.blocks);
  const plan = layout.boxes.find(b => b.stage === "Plan");
  assert.ok(plan);
  assert.ok(layout.ports.some(p => p.stage === "Plan" && p.eventLabel === "Plan"));
  assert.ok(layout.exits.some(p => p.stage === "Plan" && p.emitsEvent === "Build"));
  assert.ok(layout.edges.some(e => e.targetStage === "Build"));
});

test("StageMap 线性：ELK Start → 入口端口", async () => {
  const layout = await buildStageMapLayout(
    ["A", "B"],
    [
      { stage: "A", tabs: [{ id: "a1", label: "GoA" }] },
      { stage: "B", tabs: [{ id: "b1", label: "GoB" }] },
    ],
  );
  assert.ok(layout.start);
  assert.ok(layout.ports.some((p) => p.eventLabel === "GoA" || p.eventLabel === ""));
  assert.ok(layout.edges.some((e) => e.fromId === "__stage_map_entry__"));
});

test("StageMap：真实 Start Stage 不得与虚拟 entry 身份碰撞", async () => {
  const ir = Flow.parseFlow(loadProjectSource(path.resolve(HERE, "../../../docs")));
  const layout = await buildStageMapLayout(["Start", "Update", "End"], ir.tabGroups, ir.blocks);
  const edge = layout.edges.find(item => item.targetStage === "Update" && item.eventLabel === "updateWorkspace" && !item.condition);
  const exit = layout.exits.find(item => item.stage === "Start" && item.emitsEvent === "updateWorkspace");
  assert.ok(edge);assert.ok(exit);
  assert.equal(edge.fromId, exit.id);
  assert.deepEqual(edge.points[0], {x:exit.cx,y:exit.cy});
  assert.notDeepEqual(edge.points[0], layout.start);
});

test("StageMap scope 根保留阶段行为身份，不增加事件输入口", async () => {
  const ir = Flow.parseFlow(loadProjectSource(path.resolve(HERE, "../../../docs")));
  const layout = await buildStageMapLayout(ir.stages, ir.tabGroups, ir.blocks);
  const ports = layout.ports.filter(port => port.stage === "Update");
  assert.equal(ports.length, 1);
  assert.equal(ports[0].rootKind, "scope");
  assert.equal(ports[0].eventLabel, "updateWorkspace");
  assert.ok(layout.edges.some(edge => edge.targetStage === "Update"));
});
