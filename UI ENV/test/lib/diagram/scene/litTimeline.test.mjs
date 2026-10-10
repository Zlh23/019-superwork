import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildLitTimelineSegments } from "../../../../src/Diagram/scene/litTimeline.ts";

const require = createRequire(import.meta.url);
const Flow = require("../../../../../Backend ENV/src/flow.cjs");
const { loadProjectSource } = require("../../../../../Backend ENV/src/Compiler/loadProjectSource.cjs");
const HERE = path.dirname(fileURLToPath(import.meta.url));
const docs = path.resolve(HERE, "../../../../../../T004/docs");

const agent = {
  id: "Agent",
  name: "Agent",
  envId: "agent",
  kind: "module",
  color: "#a6f",
  centerX: 200,
  header: { x: 0, y: 0, width: 40, height: 20 },
  footer: null,
  lineY1: 40,
  lineY2: 500,
};

describe("buildLitTimelineSegments from stayEdges", () => {
  it("L3 stay 树投影：T004 Start 贯穿 Client 与 Backend", () => {
    const src = loadProjectSource(docs);
    const r = Flow.compileFlow(src, new Set(["Start"]), new Set());
    const stayEdges = r.stayEdges || [];
    assert.ok(stayEdges.length >= 4, "应有 stay 边");

    // 假消息 Y：按 msg-N 序覆盖 stay 引用
    const maxMsg = Math.max(
      0,
      ...stayEdges.flatMap((e) =>
        [e.fromMessageId, e.toMessageId]
          .map((id) => Number(String(id || "").replace(/^msg-/, "")))
          .filter((n) => Number.isFinite(n)),
      ),
    );
    const messages = [];
    for (let i = 0; i <= maxMsg; i++) {
      messages.push({
        id: `msg-${i}`,
        morphId: ["m", "Start", "Start|Client.ClickStart", "A", "->>", "B", String(i)].join(
          "\x1f",
        ),
        fromId: "Client",
        toId: "Client",
        label: String(i),
        y: 100 + i * 40,
        x1: 200,
        x2: 200,
        kind: "call",
        dashed: false,
      });
    }
    const notes = [
      {
        id: "n-run",
        text: "align()",
        actorId: "Client",
        box: { x: 180, y: 60, width: 40, height: 20 },
        role: "interface",
      },
    ];
    const actors = ["View", "Client", "FrontNet", "BackNet", "Session"].map(
      (id, index) => ({
        id,
        name: id,
        envId: "env",
        kind: "module",
        color: "#ddd",
        centerX: index * 80,
        header: { x: 0, y: 0, width: 40, height: 20 },
        footer: null,
        lineY1: 40,
        lineY2: 500,
      }),
    );

    const lits = buildLitTimelineSegments(
      messages,
      notes,
      actors,
      [],
      r.awaitSpans || [],
      stayEdges,
    );
    assert.ok(lits.length >= 4, "应投影出 lit");
    assert.ok(lits.every((l) => l.stayId), "每条 lit 带 stayId");
    assert.ok(
      lits.some((l) => l.actorId === "BackNet"),
      "Backend actor 是 stay 树上的正常 lit",
    );
    const clientLits = lits.filter((l) => l.actorId === "Client");
    assert.ok(clientLits.length >= 1, "Client 有 lit");
  });

  it("无 stayEdges → 不点亮（不再几何猜）", () => {
    const lits = buildLitTimelineSegments([], [], [agent], [], [], []);
    assert.equal(lits.length, 0);
  });

  it("直接投影 L3 interface / switch 端点，不按附近距离猜", () => {
    const workspace = { ...agent, id: "Layout", name: "Layout", centerX: 320 };
    const notes = [{
      id: "note-0", text: "interface acceptProject", actorId: "Layout",
      box: { x: 280, y: 240, width: 80, height: 20 }, role: "interface",
    }];
    const messages = [{
      id: "msg-0", fromId: "Compiler", toId: "Layout", label: "Snapshot",
      y: 120, x1: 100, x2: 320, kind: "call", dashed: false,
    }];
    const lits = buildLitTimelineSegments(messages, notes, [workspace], [], [], [{
      id: "stay-0", seq: 1, pathId: "Plan\x1f_", actorId: "Layout",
      fromMessageId: "msg-0", toMessageId: null,
      fromAnchor: { kind: "message", id: "msg-0" },
      toAnchor: { kind: "interface", id: "note-0" },
      parentId: null, children: [],
    }]);
    assert.equal(lits.length, 1);
    assert.equal(lits[0].box.y, 120);
    // interface 终点用外包围底边：240+20，不是中心 250
    assert.equal(lits[0].box.height, 140);
  });
});
