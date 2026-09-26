import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  expandCausalPathIds,
  hopTypesFromLabel,
  pathIdsForEventChip,
  topLevelOutbounds,
} from "./pathSpark.ts";

describe("pathSpark event chip", () => {
  it("按 data-id / Domain.Event 匹配种子路径", () => {
    const chip = {
      getAttribute(name) {
        const m = {
          "data-stage": "Start",
          "data-event-label": "ClickStart",
          "data-anchor-domain": "Client",
          "data-id": "Start|Client.ClickStart",
        };
        return m[name] || "";
      },
    };
    const ids = [
      "Start\x1fStart|Client.ClickStart",
      "Start\x1fStart|BackNet.Http.In.Connect",
      "Main\x1fMain|View.Frame",
    ];
    const hit = pathIdsForEventChip(chip, ids);
    assert.deepEqual(hit, ["Start\x1fStart|Client.ClickStart"]);
  });
});

describe("pathSpark causal chain", () => {
  it("从 {{Connect}} hop 串到 Http.In.Connect 路径", () => {
    assert.deepEqual(hopTypesFromLabel("{{Connect}} / Http"), ["Connect"]);
    const click = "Start\x1fStart|Client.ClickStart";
    const conn = "Start\x1fStart|BackNet.Http.In.Connect";
    const frame = "Main\x1fMain|View.Frame";
    const msgs = [
      {
        pathId: click,
        y: 100,
        el: {
          getAttribute(n) {
            if (n === "data-message-kind") return "hop";
            if (n === "data-morph-base")
              return `m\x1fStart\x1fStart|Client.ClickStart\x1fA\x1f->>\x1fB\x1f{{Connect}} / Http`;
            if (n === "data-label") return "{{Connect}} / Http";
            return "";
          },
          querySelector() {
            return null;
          },
        },
      },
      { pathId: conn, y: 200, el: { getAttribute: () => "", querySelector: () => null } },
      { pathId: frame, y: 50, el: { getAttribute: () => "", querySelector: () => null } },
    ];
    const expanded = expandCausalPathIds([click], [click, conn, frame], msgs);
    assert.deepEqual(expanded, [click, conn]);
  });
});

describe("pathSpark fork", () => {
  it("onConnect：call+return 后的 hop 也是顶层出边 → 两条可分叉", () => {
    const el = (kind) => ({
      getAttribute: (n) => (n === "data-message-kind" ? kind : ""),
    });
    const msgs = [
      {
        el: el("call"),
        y: 140,
        fromId: "BackNet",
        toId: "Session",
        x1: 100,
        x2: 220,
        self: false,
        isReturn: false,
        pathId: "p",
        color: "#fff",
      },
      {
        el: el("return"),
        y: 200,
        fromId: "Session",
        toId: "BackNet",
        x1: 220,
        x2: 100,
        self: false,
        isReturn: true,
        pathId: "p",
        color: "#fff",
      },
      {
        el: el("hop"),
        y: 260,
        fromId: "BackNet",
        toId: "FrontNet",
        x1: 100,
        x2: 340,
        self: false,
        isReturn: false,
        pathId: "p",
        color: "#fff",
      },
    ];
    const tops = topLevelOutbounds(msgs, "BackNet", 90);
    assert.equal(tops.length, 2);
    assert.equal(tops[0].toId, "Session");
    assert.equal(tops[1].toId, "FrontNet");
  });
});
