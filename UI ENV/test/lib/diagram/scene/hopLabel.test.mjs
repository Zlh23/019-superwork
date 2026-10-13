import test from "node:test";
import assert from "node:assert/strict";
import { drawMessages } from "../../../../src/Diagram/scene/render/layers/calls.ts";

// primitives.ts 经 strip-types 直接测纯函数
const {
  splitHopLabel,
} = await import("../../../../src/Diagram/scene/render/primitives.ts");


test("splitHopLabel：载荷 / Port · event", () => {
  const s = splitHopLabel("«Snapshot» / Http · event Http.In");
  assert.equal(s?.payload, "«Snapshot»");
  assert.equal(s?.port, "Http");
  assert.equal(s?.event, "Http.In");
});

test("跨 Environment hop 不渲染边界圆圈", () => {
  const originalDocument = globalThis.document;
  class SvgNode {
    constructor(name) { this.name = name; this.attrs = {}; this.children = []; }
    setAttribute(key, value) { this.attrs[key] = value; }
    appendChild(child) { this.children.push(child); }
  }
  globalThis.document = { createElementNS: (_namespace, name) => new SvgNode(name) };
  try {
    const svg = new SvgNode("svg");
    drawMessages(svg, {
      actors: [], notes: [],
      messages: [{ id: "cross", fromId: "backend", toId: "ui", label: "", y: 20, x1: 80, x2: 180, kind: "hop", dashed: false }],
    }, new Map());
    const [message] = svg.children;
    assert.equal(message.name, "g");
    assert.deepEqual(message.children.map((child) => child.name), ["line"]);
  } finally {
    globalThis.document = originalDocument;
  }
});
