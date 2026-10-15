import test from "node:test";
import assert from "node:assert/strict";
import { drawMessages, drawNotes } from "../../../src/Diagram/scene/render/layers/calls.ts";
import { splitHopLabel } from "../../../src/Diagram/scene/render/primitives.ts";

// Fake SVG DOM for testing
function createFakeElement(name) {
  const listeners = {};
  return {
    name,
    attrs: {},
    children: [],
    listeners,
    setAttribute(key, value) {
      // Emulate DOM: coerce value to string
      this.attrs[key] = String(value);
    },
    appendChild(child) { this.children.push(child); },
    addEventListener(type, handler) {
      if (!this.listeners[type]) {
        this.listeners[type] = [];
      }
      this.listeners[type].push(handler);
    },
    getAttribute(key) { return this.attrs[key]; },
    style: {},
    classList: {
      add: () => {},
      remove: () => {},
    },
  };
}

// Recursively find hop-stub line with arrow marker in message group
function findHopStubLine(group) {
  function search(element) {
    if (element.name === "line" && element.attrs["marker-end"] === "url(#arrow-hop)") {
      return element;
    }
    for (const child of element.children) {
      const found = search(child);
      if (found) {
        return found;
      }
    }
    return null;
  }
  return search(group);
}

// Patch document.createElementNS for tests that use it
const originalCreateElementNS = typeof document !== "undefined"
  ? document.createElementNS
  : null;

function setupFakeDom() {
  globalThis.document = {
    createElementNS: (ns, name) => createFakeElement(name),
  };
}

function restoreDom() {
  if (originalCreateElementNS) {
    document.createElementNS = originalCreateElementNS;
  }
}

function createActorNode(id, name, kind, envId, centerX) {
  return {
    id,
    name,
    kind,
    envId,
    centerX,
    color: "#e8eaed",
    box: { x: 0, y: 0, width: 100, height: 30 },
  };
}

// Test 1: Cross-Environment hop direction - find target hop-stub arrow
test("跨 Environment hop 消息方向：箭头指向目标 Domain", () => {
  const savedDocument = globalThis.document;
  globalThis.document = {
    createElementNS: (ns, name) => createFakeElement(name),
  };
  try {
    const svg = createFakeElement("svg");
    const actorMap = new Map();
    const fromActor = createActorNode("backend", "Backend", "module", "Backend ENV", 80);
    const toActor = createActorNode("ui", "UI", "module", "UI ENV", 180);
    actorMap.set("backend", fromActor);
    actorMap.set("ui", toActor);

    const scene = {
      actors: [fromActor, toActor],
      messages: [{
        id: "cross-env",
        fromId: "backend",
        toId: "ui",
        kind: "hop",
        role: "call",
        label: "",
        x1: 80,
        x2: 180,
        y: 200,
      }],
    };

    drawMessages(svg, scene, actorMap);

    const [group] = svg.children;
    assert.ok(group, "message group should be created");
    assert.equal(group.attrs["data-id"], "cross-env");

    // Find the hop-stub line with marker-end (the actual arrow)
    const hopArrow = findHopStubLine(group);
    assert.ok(hopArrow, "hop-stub line with arrow marker should exist");
    // The arrow should end at or near the target Domain side
    const endX = Number(hopArrow.attrs["x2"]);
    assert.ok(endX >= toActor.centerX - 5,
      `hop arrow should end at target side, got x2=${endX}`);
  } finally {
    globalThis.document = savedDocument;
  }
});

// Test 1b: Reverse hop direction
test("反向 hop 消息方向：箭头指向左侧目标 Domain", () => {
  const savedDocument = globalThis.document;
  globalThis.document = {
    createElementNS: (ns, name) => createFakeElement(name),
  };
  try {
    const svg = createFakeElement("svg");
    const actorMap = new Map();
    const fromActor = createActorNode("ui", "UI", "module", "UI ENV", 180);
    const toActor = createActorNode("backend", "Backend", "module", "Backend ENV", 80);
    actorMap.set("ui", fromActor);
    actorMap.set("backend", toActor);

    const scene = {
      actors: [fromActor, toActor],
      messages: [{
        id: "reverse-hop",
        fromId: "ui",
        toId: "backend",
        kind: "hop",
        role: "call",
        label: "",
        x1: 180,
        x2: 80,
        y: 200,
      }],
    };

    drawMessages(svg, scene, actorMap);

    const [group] = svg.children;
    assert.ok(group, "message group should be created");

    const hopArrow = findHopStubLine(group);
    assert.ok(hopArrow, "hop-stub line with arrow marker should exist");
    const endX = Number(hopArrow.attrs["x2"]);
    assert.ok(endX <= toActor.centerX + 5,
      `hop arrow should end at target side, got x2=${endX}`);
  } finally {
    globalThis.document = savedDocument;
  }
});

// Test 2: Hop label coordinates come from UI geometry (labelPlacement)
test("hop 标签坐标：由 UI 几何计算，非服务器提供", () => {
  const savedDocument = globalThis.document;
  globalThis.document = {
    createElementNS: (ns, name) => createFakeElement(name),
  };
  try {
    const svg = createFakeElement("svg");
    const actorMap = new Map();
    const fromActor = createActorNode("backend", "Backend", "module", "Backend ENV", 80);
    const toActor = createActorNode("ui", "UI", "module", "UI ENV", 180);
    actorMap.set("backend", fromActor);
    actorMap.set("ui", toActor);

    const scene = {
      actors: [fromActor, toActor],
      messages: [{
        id: "labeled-hop",
        fromId: "backend",
        toId: "ui",
        kind: "hop",
        role: "call",
        label: "«Snapshot» / Http · event Http.In",
        x1: 80,
        x2: 180,
        y: 200,
        labelPlacement: { midX: 130, aboveY: 190, belowY: 210 },
      }],
    };

    drawMessages(svg, scene, actorMap);

    const [group] = svg.children;
    const payload = group.children.find((child) => child.attrs["data-kind"] === "hop-payload");
    const port = group.children.find((child) => child.attrs["data-kind"] === "hop-port");

    assert.ok(payload, "payload label should be rendered");
    assert.ok(port, "port label should be rendered");

    // Coordinates come from labelPlacement (UI geometry), not from backend
    assert.equal(payload.attrs["x"], "130");
    assert.equal(payload.attrs["y"], "190");
    assert.equal(port.attrs["x"], "130");
    assert.equal(port.attrs["y"], "210");
  } finally {
    globalThis.document = savedDocument;
  }
});

// Test 3: Missing labelPlacement throws UI geometry error
test("消息缺少 labelPlacement：抛出 UI 几何错误", () => {
  const savedDocument = globalThis.document;
  globalThis.document = {
    createElementNS: (ns, name) => createFakeElement(name),
  };
  try {
    const svg = createFakeElement("svg");
    const actorMap = new Map();
    const fromActor = createActorNode("backend", "Backend", "module", "Backend ENV", 80);
    const toActor = createActorNode("ui", "UI", "module", "UI ENV", 180);
    actorMap.set("backend", fromActor);
    actorMap.set("ui", toActor);

    const scene = {
      actors: [fromActor, toActor],
      messages: [{
        id: "missing-placement",
        fromId: "backend",
        toId: "ui",
        kind: "hop",
        role: "call",
        label: "«Data» / Bridge",
        x1: 80,
        x2: 180,
        y: 200,
        // No labelPlacement
      }],
    };

    assert.throws(
      () => drawMessages(svg, scene, actorMap),
      /消息缺少 UI 计算的标签布局几何/
    );
  } finally {
    globalThis.document = savedDocument;
  }
});

// Test 4: Interface source-reveal emits exact {envName,domain,interface} intent
test("接口源码 reveal：点击发出精确 envName/domain/interface 目标", () => {
  const savedDocument = globalThis.document;
  globalThis.document = {
    createElementNS: (ns, name) => createFakeElement(name),
  };
  try {
    let capturedTarget = null;

    const svg = createFakeElement("svg");
    const actorMap = new Map();
    const actor = createActorNode("compiler", "Compiler", "module", "Backend ENV", 100);
    actorMap.set("compiler", actor);

    const scene = {
      actors: [actor],
      notes: [{
        id: "iface-1",
        role: "interface",
        actorId: "compiler",
        text: "interface compileFlow",
        interfaceTarget: { interface: "compileFlow" },
        box: { x: 80, y: 300, width: 100, height: 30 },
        declarationKind: "interface",
      }],
      messages: [],
    };

    drawNotes(svg, scene, actorMap, {
      onInterfaceSelect: (target) => {
        capturedTarget = target;
      },
    });

    // Find the interface note group and trigger its click handler
    const [group] = svg.children;
    assert.ok(group, "interface note group should be rendered");
    assert.equal(group.attrs["data-id"], "iface-1");

    // The click handler is registered via addEventListener - find and invoke it
    const clickHandlers = group.listeners?.click || [];
    assert.ok(clickHandlers.length > 0, "click handler should be registered");

    clickHandlers[0]({ stopPropagation: () => {} });

    assert.ok(capturedTarget, "onInterfaceSelect should be called");
    assert.equal(capturedTarget.envName, "Backend ENV");
    assert.equal(capturedTarget.domain, "Compiler");
    assert.equal(capturedTarget.interface, "compileFlow");
  } finally {
    globalThis.document = savedDocument;
  }
});

// Test 5: splitHopLabel parsing
test("splitHopLabel：跨 Environment hop 载荷与端口解析", () => {
  const result = splitHopLabel("«Snapshot» / Http · event Http.In");
  assert.ok(result, "splitHopLabel should parse cross-env hop label");
  assert.equal(result.payload, "«Snapshot»");
  assert.equal(result.port, "Http");
  assert.equal(result.event, "Http.In");
});

test("splitHopLabel：hop 无 event 后缀", () => {
  const result = splitHopLabel("«Result» / App");
  assert.ok(result);
  assert.equal(result.payload, "«Result»");
  assert.equal(result.port, "App");
  assert.ok(!result.event, "event should be undefined when not present");
});