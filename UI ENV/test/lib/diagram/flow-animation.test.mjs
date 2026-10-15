import test from "node:test";
import assert from "node:assert/strict";
import { morphFlowSvg } from "../../../src/Diagram/morphSvg.ts";
import { playStageRevealTour } from "../../../src/Diagram/pathSpark.ts";
import {
  waitForAnimation,
  waitForFrames,
  animateFrames,
  settleAnimation,
} from "../../../src/Diagram/animationWait.ts";

// Production-accurate selector matching
function matchesSelector(element, selector) {
  const parts = selector.split(",");
  for (const part of parts) {
    const trimmed = part.trim();
    const classMatch = trimmed.match(/^\.([\w-]+)$/);
    if (classMatch && element.classList && element.classList.contains(classMatch[1])) {
      return true;
    }
    const tagClassMatch = trimmed.match(/^([\w-]+)\.([\w-]+)$/);
    if (tagClassMatch && element.tag === tagClassMatch[1] &&
        element.classList && element.classList.contains(tagClassMatch[2])) {
      return true;
    }
    const attrWithValue = trimmed.match(/\[([\w-]+)="([^"]+)"\]/);
    if (attrWithValue && element.getAttribute(attrWithValue[1]) === attrWithValue[2]) {
      return true;
    }
    const attrListMatch = trimmed.match(/^\[([\w-]+)\]$/);
    if (attrListMatch && element.hasAttribute(attrListMatch[1])) {
      return true;
    }
    if (trimmed === element.tag) return true;
  }
  return false;
}

function querySelectorAll(element, selector) {
  const results = [];
  const walk = (el) => {
    if (matchesSelector(el, selector)) {
      results.push(el);
    }
    for (const child of el.children || []) {
      walk(child);
    }
  };
  walk(element);
  return results;
}

function querySelector(element, selector) {
  return querySelectorAll(element, selector)[0] || null;
}

function createMockElement(tag, attrs = {}) {
  const el = {
    tag,
    attributes: { ...attrs },
    children: [],
    parentElement: null,
    ownerSVGElement: null,
    style: {},
    dataset: {},
    classList: {
      items: new Set(),
      add(c) { this.items.add(c); },
      remove(c) { this.items.delete(c); },
      contains(c) { return this.items.has(c); },
    },
    setAttribute(k, v) { this.attributes[k] = v; },
    getAttribute(k) { return this.attributes[k] || null; },
    hasAttribute(k) { return k in this.attributes; },
    appendChild(child) { child.parentElement = this; this.children.push(child); },
    append(...kids) { for (const k of kids) { k.parentElement = this; this.children.push(k); } },
    replaceChildren(...kids) {
      this.children = [];
      for (const k of kids) { k.parentElement = this; this.children.push(k); }
    },
    insertBefore(child) { child.parentElement = this; this.children.push(child); },
    removeChild(child) {
      const idx = this.children.indexOf(child);
      if (idx !== -1) { child.parentElement = null; this.children.splice(idx, 1); }
    },
    querySelector(selector) { return querySelector(this, selector); },
    querySelectorAll(selector) { return querySelectorAll(this, selector); },
    closest(selector) {
      if (matchesSelector(this, selector)) return this;
      let current = this.parentElement;
      while (current) {
        if (matchesSelector(current, selector)) return current;
        current = current.parentElement;
      }
      return null;
    },
    getBBox() {
      const x = this.attributes["x"] ? Number(this.attributes["x"]) : 0;
      const y = this.attributes["y"] ? Number(this.attributes["y"]) : 0;
      const w = this.attributes["width"] ? Number(this.attributes["width"]) : 0;
      const h = this.attributes["height"] ? Number(this.attributes["height"]) : 0;
      return { x, y, width: w, height: h };
    },
    getBoundingClientRect() {
      const x = this.attributes["data-x"] ? Number(this.attributes["data-x"]) : 0;
      const y = this.attributes["data-y"] ? Number(this.attributes["data-y"]) : 0;
      const w = this.attributes["data-width"] ? Number(this.attributes["data-width"]) : 100;
      const h = this.attributes["data-height"] ? Number(this.attributes["data-height"]) : 100;
      return { x, y, width: w, height: h, left: x, top: y, right: x + w, bottom: y + h };
    },
    remove() {
      if (this.parentElement) {
        this.parentElement.removeChild(this);
      }
    },
    getScreenCTM() { return { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }; },
    animate(keyframes, opts) {
      const anim = {
        playState: "running",
        finished: new Promise((resolve) => {
          if (opts && opts.duration) {
            setTimeout(resolve, opts.duration);
          } else {
            resolve();
          }
        }),
        cancel() { this.playState = "idle"; },
        addEventListener() {},
        removeEventListener() {},
      };
      return anim;
    },
  };
  return el;
}

function createSvg(attrs = {}) {
  const svg = createMockElement("svg", attrs);
  svg.ownerSVGElement = svg;
  svg.classList.add("flow-scene-svg");
  return svg;
}

function createDrawingElement(attrs = {}) {
  return createMockElement("g", { "data-animation-role": "morph", ...attrs });
}

function createHost() {
  const host = createMockElement("div");
  host.style = {};
  host.dataset = {};
  return host;
}

function mockBrowser() {
  globalThis.window = {
    matchMedia: (query) => ({ matches: false, media: query }),
  };
  globalThis.getComputedStyle = (el) => ({
    position: el.style.position || "static",
    overflow: el.style.overflow || "visible",
  });
  globalThis.document = {
    createElementNS(ns, tag) {
      return createMockElement(tag);
    },
  };
  globalThis.CSS = {
    escape: (s) => s,
  };
  globalThis.requestAnimationFrame = (cb) => {
    return setTimeout(() => cb(globalThis.performance.now()), 1);
  };
  globalThis.cancelAnimationFrame = (id) => {
    clearTimeout(id);
  };
  globalThis.performance = { now: () => Date.now() };
}

mockBrowser();

test("morphFlowSvg enters morph path with existing SVG", async () => {
  const host = createHost();
  const initialSvg = createSvg();
  const drawing = createDrawingElement({ "data-drawing-id": "item-1" });
  initialSvg.appendChild(drawing);
  host.appendChild(initialSvg);

  const nextSvg = createSvg();
  const nextDrawing = createDrawingElement({ "data-drawing-id": "item-1" });
  nextSvg.appendChild(nextDrawing);

  await morphFlowSvg(host, nextSvg);

  assert.equal(host.children.length, 1);
  assert.equal(host.children[0], nextSvg);
});

test("morphFlowSvg serializes animations per host", async () => {
  const host = createHost();
  const initialSvg = createSvg();
  host.appendChild(initialSvg);

  const svg1 = createSvg();
  const svg2 = createSvg();

  const p1 = morphFlowSvg(host, svg1);
  const p2 = morphFlowSvg(host, svg2);

  await p1;
  await p2;

  assert.equal(host.children.length, 1);
  assert.equal(host.children[0], svg2);
});

test("morphFlowSvg isolates hosts", async () => {
  const host1 = createHost();
  const host2 = createHost();
  const svg1 = createSvg();
  const svg2 = createSvg();
  host1.appendChild(svg1);
  host2.appendChild(svg2);

  const newSvg1 = createSvg();
  const newSvg2 = createSvg();

  await morphFlowSvg(host1, newSvg1);
  await morphFlowSvg(host2, newSvg2);

  assert.equal(host1.children.length, 1);
  assert.equal(host1.children[0], newSvg1);
  assert.equal(host2.children.length, 1);
  assert.equal(host2.children[0], newSvg2);
});

test("morphFlowSvg aborts previous on rapid switch", async () => {
  const host = createHost();
  const initialSvg = createSvg();
  host.appendChild(initialSvg);

  const svg1 = createSvg();
  const svg2 = createSvg();
  const svg3 = createSvg();

  const p1 = morphFlowSvg(host, svg1);
  await new Promise(r => setTimeout(r, 5));
  const p2 = morphFlowSvg(host, svg2);
  await new Promise(r => setTimeout(r, 5));
  const p3 = morphFlowSvg(host, svg3);

  await p1;
  await p2;
  await p3;

  assert.equal(host.children.length, 1);
  assert.equal(host.children[0], svg3);
});

test("external abort during morph temp state cleanup", async () => {
  const host = createHost();
  const initialSvg = createSvg();
  host.appendChild(initialSvg);

  const nextSvg = createSvg();
  const controller = new AbortController();
  let abortCalled = false;

  const p = morphFlowSvg(host, nextSvg, null, {
    signal: controller.signal,
    onMorphPlay: () => {
      if (!abortCalled) {
        abortCalled = true;
        controller.abort();
      }
    }
  });

  await p;

  assert.equal(host.dataset.flowMorphing, undefined);
  assert.equal(host.children.length, 1);
});

test("morphFlowSvg cleanup after completion restores host state", async () => {
  const host = createHost();
  const initialSvg = createSvg();
  host.appendChild(initialSvg);

  const svg = createSvg();
  await morphFlowSvg(host, svg);

  assert.equal(host.dataset.flowMorphing, undefined);
});

test("playStageRevealTour with execution tree", async () => {
  const svg = createSvg();
  svg.setAttribute("data-execution-tree", JSON.stringify({
    kind: "sequence",
    id: "root",
    children: [
      { kind: "sequence", pathId: "test-path", children: [] }
    ]
  }));

  const controller = new AbortController();
  const p = playStageRevealTour(svg, controller.signal);
  controller.abort();
  await p;
});

test("await bar height grows with spark progress and restores on finish", async () => {
  const svg = createSvg();
  svg.setAttribute("data-execution-tree", JSON.stringify({
    kind: "sequence",
    id: "root",
    children: [
      {
        kind: "sequence",
        pathId: "p",
        children: [
          { kind: "stay", id: "s" }
        ]
      }
    ]
  }));

  // Stay node starts at await bar Y and has same height as await bar
  // This ensures the spark travels through the await bar region at the same rate
  const lit = createMockElement("rect", {
    "data-kind": "timeline-lit",
    "data-path-id": "p",
    "data-stay-id": "s",
    "x": "10",
    "y": "60",
    "width": "2",
    "height": "80",
    "data-path-seq": "0"
  });
  const actor = createMockElement("g", { "data-actor": "A" });
  actor.appendChild(lit);
  svg.appendChild(actor);

  const awaitBar = createMockElement("g", { "data-kind": "await-bar" });
  const awaitRect = createMockElement("rect", {
    "x": "5",
    "y": "60",
    "width": "12",
    "height": "80"
  });
  awaitBar.appendChild(awaitRect);
  svg.appendChild(awaitBar);

  const controller = new AbortController();
  let sparkYs = [];
  let heightsAtSpark = [];

  // Start tour, do not await yet
  const tourPromise = playStageRevealTour(svg, controller.signal, null, (y) => {
    sparkYs.push(y);
    heightsAtSpark.push(Number(awaitRect.attributes["height"]));
  });

  // Tour has started; await rect should be set to 0 initially
  assert.equal(awaitRect.attributes["height"], "0");

  // Complete the animation
  await tourPromise;

  // Height should be restored to 80
  assert.equal(awaitRect.attributes["height"], "80");

  // sparkY should have been updated throughout
  assert.ok(sparkYs.length > 0, "expected spark Y values to be recorded");

  // All spark Ys should be finite
  for (const y of sparkYs) {
    assert.ok(Number.isFinite(y), `expected finite spark Y, got ${y}`);
  }

  // At least one height during spark progress should be strictly between 0 and 80
  const hasIntermediate = heightsAtSpark.some(h => h > 0 && h < 80);
  assert.ok(hasIntermediate, `expected intermediate height (0<h<80) during spark progress, got heights: ${heightsAtSpark.slice(0, 5)}`);

  // Spark layer should be cleared
  const sparkLayer = svg.querySelector("g.flow-spark-layer");
  if (sparkLayer) {
    assert.equal(sparkLayer.children.length, 0);
  }
});

test("await bar restores full height on abort", async () => {
  const svg = createSvg();
  svg.setAttribute("data-execution-tree", JSON.stringify({
    kind: "sequence",
    id: "root",
    children: [
      {
        kind: "sequence",
        pathId: "p",
        children: [
          { kind: "stay", id: "s" }
        ]
      }
    ]
  }));

  const lit = createMockElement("rect", {
    "data-kind": "timeline-lit",
    "data-path-id": "p",
    "data-stay-id": "s",
    "x": "10",
    "y": "60",
    "width": "2",
    "height": "80",
    "data-path-seq": "0"
  });
  const actor = createMockElement("g", { "data-actor": "A" });
  actor.appendChild(lit);
  svg.appendChild(actor);

  const awaitBar = createMockElement("g", { "data-kind": "await-bar" });
  const awaitRect = createMockElement("rect", {
    "x": "5",
    "y": "60",
    "width": "12",
    "height": "80"
  });
  awaitBar.appendChild(awaitRect);
  svg.appendChild(awaitBar);

  const controller = new AbortController();
  const p = playStageRevealTour(svg, controller.signal);

  // Tour started; await rect should be at 0
  assert.equal(awaitRect.attributes["height"], "0");

  // Abort before animation completes
  controller.abort();
  await p;

  // Height should be restored to 80
  assert.equal(awaitRect.attributes["height"], "80");
});

test("playStageRevealTour cleans up spark layer", async () => {
  const svg = createSvg();
  svg.setAttribute("data-execution-tree", JSON.stringify({
    kind: "sequence",
    id: "root",
    children: []
  }));

  const controller = new AbortController();
  await playStageRevealTour(svg, controller.signal);

  const sparkLayer = svg.querySelector("g.flow-spark-layer");
  if (sparkLayer) {
    assert.equal(sparkLayer.children.length, 0);
  }
});

test("waitForAnimation releases on completion", async () => {
  const controller = new AbortController();
  let listenerCount = 0;
  const origAdd = controller.signal.addEventListener.bind(controller.signal);
  const origRemove = controller.signal.removeEventListener.bind(controller.signal);
  controller.signal.addEventListener = (t, cb, opts) => {
    listenerCount++;
    return origAdd(t, cb, opts);
  };
  controller.signal.removeEventListener = (t, cb) => {
    listenerCount--;
    return origRemove(t, cb);
  };

  await waitForAnimation(5, controller.signal);
  assert.equal(listenerCount, 0);
});

test("waitForAnimation releases on abort", async () => {
  const controller = new AbortController();
  let listenerCount = 0;
  const origAdd = controller.signal.addEventListener.bind(controller.signal);
  const origRemove = controller.signal.removeEventListener.bind(controller.signal);
  controller.signal.addEventListener = (t, cb, opts) => {
    listenerCount++;
    return origAdd(t, cb, opts);
  };
  controller.signal.removeEventListener = (t, cb) => {
    listenerCount--;
    return origRemove(t, cb);
  };

  const p = waitForAnimation(10000, controller.signal);
  controller.abort();
  await p;
  assert.equal(listenerCount, 0);
});

test("waitForAnimation with pre-aborted signal", async () => {
  const controller = new AbortController();
  controller.abort();
  await waitForAnimation(5, controller.signal);
});

test("settleAnimation releases on finish", async () => {
  const controller = new AbortController();
  let signalListeners = 0;
  let animListeners = 0;
  const origAdd = controller.signal.addEventListener.bind(controller.signal);
  const origRemove = controller.signal.removeEventListener.bind(controller.signal);
  controller.signal.addEventListener = (t, cb, opts) => {
    signalListeners++;
    return origAdd(t, cb, opts);
  };
  controller.signal.removeEventListener = (t, cb) => {
    signalListeners--;
    return origRemove(t, cb);
  };

  const animation = {
    playState: "finished",
    addEventListener(_type, callback) { animListeners++; this.listener = callback; },
    removeEventListener(_type, callback) { if (this.listener === callback) animListeners--; },
    cancel() { this.playState = "idle"; },
  };

  await settleAnimation(animation, controller.signal);
  assert.equal(signalListeners, 0);
  assert.equal(animListeners, 0);
});

test("animateFrames releases on completion", async () => {
  const controller = new AbortController();
  let listenerCount = 0;
  const origAdd = controller.signal.addEventListener.bind(controller.signal);
  const origRemove = controller.signal.removeEventListener.bind(controller.signal);
  controller.signal.addEventListener = (t, cb, opts) => {
    listenerCount++;
    return origAdd(t, cb, opts);
  };
  controller.signal.removeEventListener = (t, cb) => {
    listenerCount--;
    return origRemove(t, cb);
  };

  await animateFrames(1, controller.signal, () => {});
  assert.equal(listenerCount, 0);
});

test("waitForFrames isolates hosts", async () => {
  const controller1 = new AbortController();
  const controller2 = new AbortController();

  const p1 = waitForFrames(1, controller1.signal);
  const p2 = waitForFrames(1, controller2.signal);

  controller1.abort();
  await p1;
  await p2;
});
