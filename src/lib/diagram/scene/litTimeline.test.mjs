import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildLitTimelineSegments } from "./litTimeline.ts";

const view = {
  id: "View",
  name: "View",
  envId: "web",
  kind: "module",
  color: "#4a90d9",
  centerX: 100,
  header: { x: 0, y: 0, width: 40, height: 20 },
  footer: null,
  lineY1: 40,
  lineY2: 400,
};

const client = {
  id: "Client",
  name: "Client",
  envId: "web",
  kind: "module",
  color: "#d94a4a",
  centerX: 220,
  header: { x: 0, y: 0, width: 40, height: 20 },
  footer: null,
  lineY1: 40,
  lineY2: 400,
};

const frontNet = {
  id: "FrontNet",
  name: "FrontNet",
  envId: "web",
  kind: "export",
  color: "#888",
  centerX: 340,
  header: { x: 0, y: 0, width: 40, height: 20 },
  footer: null,
  lineY1: 40,
  lineY2: 400,
};

const backNet = {
  id: "BackNet",
  name: "BackNet",
  envId: "game",
  kind: "export",
  color: "#6a5",
  centerX: 100,
  header: { x: 0, y: 0, width: 40, height: 20 },
  footer: null,
  lineY1: 40,
  lineY2: 400,
};

const session = {
  id: "Session",
  name: "Session",
  envId: "game",
  kind: "module",
  color: "#a65",
  centerX: 220,
  header: { x: 0, y: 0, width: 40, height: 20 },
  footer: null,
  lineY1: 40,
  lineY2: 400,
};

function morph(stage, event, from, arrow, to, label) {
  return ["m", stage, event, from, arrow, to, label].join("\x1f");
}

describe("buildLitTimelineSegments", () => {
  it("方法体分叉：onConnect 同时亮到 connect 与 send", () => {
    // BackNet 是 port/export 时不点亮；用 Client.start 同构：method → connect + cross
    const notes = [
      {
        id: "n-start",
        text: "start()",
        actorId: "Client",
        box: { x: 200, y: 80, width: 40, height: 20 },
        role: "method",
      },
    ];
    const messages = [
      {
        id: "msg-0",
        morphId: morph("Start", "Start|Client.ClickStart", "Client", "->>", "FrontNet", "connect"),
        fromId: "Client",
        toId: "FrontNet",
        label: "connect",
        y: 140,
        x1: 220,
        x2: 340,
        kind: "call",
        dashed: false,
      },
      {
        id: "msg-1",
        morphId: morph("Start", "Start|Client.ClickStart", "Client", "->>", "FrontNet", "Http: «Connect»"),
        fromId: "Client",
        toId: "FrontNet",
        label: "Http: «Connect»",
        y: 220,
        x1: 220,
        x2: 340,
        kind: "hop",
        dashed: true,
      },
    ];

    const lits = buildLitTimelineSegments(messages, notes, [
      client,
      frontNet,
    ]);
    const fromStart = lits.filter((l) => l.actorId === "Client");
    // 两条分叉：start→connect 与 start→send(cross)
    assert.equal(fromStart.length, 2);
    assert.ok(fromStart.some((l) => Math.abs(l.box.height - (140 - 90)) < 2));
    assert.ok(fromStart.some((l) => Math.abs(l.box.height - (220 - 90)) < 2));
  });

  it("Domain 调用：调用方分叉到出发；被调方 call→return", () => {
    const notes = [
      {
        id: "n-on",
        text: "onConnect()",
        actorId: "Session",
        box: { x: 200, y: 80, width: 40, height: 20 },
        role: "method",
      },
    ];
    // 用 Session 调 View 模拟 Domain→Domain（Session 为 module）
    const messages = [
      {
        id: "msg-0",
        morphId: morph("Start", "Start|BackNet.Connect", "Session", "->>", "View", "connect"),
        fromId: "Session",
        toId: "View",
        label: "connect",
        y: 140,
        x1: 220,
        x2: 100,
        kind: "call",
        dashed: false,
      },
      {
        id: "msg-1",
        morphId: morph("Start", "Start|BackNet.Connect", "View", "-->>", "Session", "ok"),
        fromId: "View",
        toId: "Session",
        label: "ok",
        y: 200,
        x1: 100,
        x2: 220,
        kind: "return",
        dashed: true,
      },
      {
        id: "msg-2",
        morphId: morph("Start", "Start|BackNet.Connect", "Session", "->>", "FrontNet", "send"),
        fromId: "Session",
        toId: "FrontNet",
        label: "send",
        y: 260,
        x1: 220,
        x2: 340,
        kind: "hop",
        dashed: true,
      },
    ];

    const lits = buildLitTimelineSegments(messages, notes, [
      session,
      view,
      frontNet,
    ]);
    const sess = lits.filter((l) => l.actorId === "Session");
    const viewLits = lits.filter((l) => l.actorId === "View");
    // onConnect → connect 与 onConnect → send 两叉
    assert.equal(sess.length, 2);
    assert.ok(sess.every((l) => Math.abs(l.box.y - 90) < 2));
    // View 上 call→return
    assert.equal(viewLits.length, 1);
    assert.ok(Math.abs(viewLits[0].box.height - 60) < 1);
    // 不应出现 return→send 的线性续亮
    assert.ok(
      !sess.some((l) => l.box.y > 150 && l.box.y + l.box.height >= 260),
    );
  });

  it("BackNet.onConnect 分叉：同时亮到 Session.connect 与 Profile send", () => {
    const notes = [
      {
        id: "n-on",
        text: "onConnect()",
        actorId: "BackNet",
        box: { x: 80, y: 80, width: 40, height: 20 },
        role: "method",
      },
    ];
    const messages = [
      {
        id: "msg-0",
        morphId: morph("Start", "Start|BackNet.Http.In.Connect", "BackNet", "->>", "Session", "connect"),
        fromId: "BackNet",
        toId: "Session",
        label: "connect",
        y: 140,
        x1: 100,
        x2: 220,
        kind: "call",
        dashed: false,
      },
      {
        id: "msg-1",
        morphId: morph("Start", "Start|BackNet.Http.In.Connect", "Session", "-->>", "BackNet", "·"),
        fromId: "Session",
        toId: "BackNet",
        label: "·",
        y: 200,
        x1: 220,
        x2: 100,
        kind: "return",
        dashed: true,
      },
      {
        id: "msg-2",
        morphId: morph("Start", "Start|BackNet.Http.In.Connect", "BackNet", "-->>", "FrontNet", "Http: «Profile»"),
        fromId: "BackNet",
        toId: "FrontNet",
        label: "Http: «Profile»",
        y: 260,
        x1: 100,
        x2: 340,
        kind: "hop",
        dashed: true,
      },
      {
        id: "msg-3",
        morphId: morph("Start", "Start|BackNet.Http.In.Connect", "FrontNet", "-->>", "Client", "{{Profile}}"),
        fromId: "FrontNet",
        toId: "Client",
        label: "{{Profile}}",
        y: 300,
        x1: 340,
        x2: 220,
        kind: "return",
        dashed: true,
      },
    ];
    const lits = buildLitTimelineSegments(messages, notes, [
      backNet,
      session,
      frontNet,
      client,
    ]);
    const bn = lits.filter((l) => l.actorId === "BackNet");
    assert.equal(bn.length, 2);
    assert.ok(bn.every((l) => Math.abs(l.box.y - 90) < 2));
    assert.equal(lits.filter((l) => l.actorId === "Session").length, 1);
    // FrontNet：hop 到达 → 交付 Client 之间点亮
    const fn = lits.filter((l) => l.actorId === "FrontNet");
    assert.equal(fn.length, 1);
    assert.ok(Math.abs(fn[0].box.y - 260) < 1);
    assert.ok(Math.abs(fn[0].box.height - 40) < 1);
  });

  it("Frame：method→出发；Client call→return", () => {
    const notes = [
      {
        id: "n-frame",
        text: "frame()",
        actorId: "View",
        box: { x: 80, y: 90, width: 40, height: 20 },
        role: "method",
      },
    ];
    const messages = [
      {
        id: "msg-0",
        morphId: morph("Main", "Main|View.Frame", "View", "->>", "Client", "snapshot"),
        fromId: "View",
        toId: "Client",
        label: "snapshot",
        y: 140,
        x1: 100,
        x2: 220,
        kind: "call",
        dashed: false,
      },
      {
        id: "msg-1",
        morphId: morph("Main", "Main|View.Frame", "Client", "-->>", "View", "{{Snapshot}}"),
        fromId: "Client",
        toId: "View",
        label: "{{Snapshot}}",
        y: 200,
        x1: 220,
        x2: 100,
        kind: "return",
        dashed: true,
      },
    ];

    const lits = buildLitTimelineSegments(messages, notes, [view, client]);
    assert.equal(lits.filter((a) => a.actorId === "View").length, 1);
    assert.equal(lits.filter((a) => a.actorId === "Client").length, 1);
  });
});
