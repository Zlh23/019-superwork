import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { renderAnnotations } from "@/Annotations";
import { AnnotationWorkspace } from "../../../src/Annotations/components/AnnotationWorkspace.tsx";

let dom;
let container;
let root;
let savedGlobals;
const observerInstances = [];

function setupDom() {
  dom = new JSDOM("<!doctype html><html><body><div id=\"root\"></div><div id=\"workspace\"></div></body></html>", {
    url: "http://localhost:3000",
    pretendToBeVisual: true,
  });
  container = dom.window.document.getElementById("root");
  const workspace = dom.window.document.getElementById("workspace");
  workspace.getBoundingClientRect = () => new dom.window.DOMRect(0, 0, 800, 600);
  const names = ["window", "document", "HTMLElement", "navigator", "MutationObserver", "AbortController", "AbortSignal", "requestAnimationFrame", "cancelAnimationFrame", "getComputedStyle", "CSS", "localStorage", "fetch", "IS_REACT_ACT_ENVIRONMENT"];
  savedGlobals = new Map(names.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
  Object.defineProperties(globalThis, {
    window: { configurable: true, writable: true, value: dom.window },
    document: { configurable: true, writable: true, value: dom.window.document },
    HTMLElement: { configurable: true, writable: true, value: dom.window.HTMLElement },
    navigator: { configurable: true, value: dom.window.navigator },
    MutationObserver: { configurable: true, writable: true, value: dom.window.MutationObserver },
    AbortController: { configurable: true, writable: true, value: dom.window.AbortController },
    AbortSignal: { configurable: true, writable: true, value: dom.window.AbortSignal },
    requestAnimationFrame: { configurable: true, writable: true, value: dom.window.requestAnimationFrame.bind(dom.window) },
    cancelAnimationFrame: { configurable: true, writable: true, value: dom.window.cancelAnimationFrame.bind(dom.window) },
    getComputedStyle: { configurable: true, writable: true, value: dom.window.getComputedStyle.bind(dom.window) },
    CSS: { configurable: true, writable: true, value: { escape: (value) => value } },
    localStorage: { configurable: true, writable: true, value: dom.window.localStorage },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, writable: true, value: true },
  });
  class TestObserver {
    constructor() { this.disconnected = false; observerInstances.push(this); }
    observe() {}
    unobserve() {}
    disconnect() { this.disconnected = true; }
  }
  globalThis.ResizeObserver = TestObserver;
  globalThis.IntersectionObserver = TestObserver;
  dom.window.HTMLElement.prototype.setPointerCapture = function() {};
  dom.window.HTMLElement.prototype.releasePointerCapture = function() {};
  root = createRoot(container);
}

function cleanupDom() {
  if (root) {
    act(() => root.unmount());
    root = null;
  }
  for (const [name, descriptor] of savedGlobals || []) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else delete globalThis[name];
  }
  delete globalThis.ResizeObserver;
  delete globalThis.IntersectionObserver;
  if (dom) dom.window.close();
  dom = null;
  container = null;
  savedGlobals = null;
  observerInstances.length = 0;
}

async function render(props) {
  await act(async () => {
    root.render(React.createElement(AnnotationWorkspace, props));
    await Promise.resolve();
  });
}

async function renderElement(element) {
  await act(async () => {
    root.render(element);
    await Promise.resolve();
  });
}

async function flush() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
    await Promise.resolve();
  });
}

async function click(element) {
  assert.ok(element, "expected clickable element");
  await act(async () => { element.click(); await Promise.resolve(); });
  await flush();
}

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

function response(body, { ok = true, status = 200 } = {}) {
  return { ok, status, json: async () => body };
}

const annotation = (overrides = {}) => ({
  annotationKey: "key-1",
  documentTarget: { sourceFile: "specs/test.md", anchorRange: { start: 12, end: 24 } },
  flowTarget: null,
  message: "Test message",
  kind: "debug",
  title: "Test annotation",
  severity: "suggestion",
  solutions: [{ id: "sol-1", title: "Fix it", description: "Apply the fix" }],
  selectedSolutionId: null,
  ...overrides,
});

const view = (sourceRevision = "rev-1", annotations = [annotation()]) => ({ sourceRevision, annotations });

function props(overrides = {}) {
  return {
    project: "project-a",
    projectSnapshot: { name: "project-a", sourceRevision: "rev-1" },
    rootRef: { current: dom.window.document.getElementById("workspace") },
    onRevealAnnotation() {},
    ...overrides,
  };
}

function addFlowTarget(elementRef, x = 160, y = 120) {
  const target = dom.window.document.createElement("div");
  target.className = "flow-svg-host";
  const element = dom.window.document.createElement("button");
  element.dataset.flowElementId = elementRef;
  element.getBoundingClientRect = () => new dom.window.DOMRect(x, y, 80, 32);
  target.append(element);
  dom.window.document.getElementById("workspace").append(target);
  return element;
}

test("U-19 ready view renders source annotation cards without inventing a Flow target", async () => {
  setupDom();
  try {
    globalThis.fetch = async () => response(view());
    await render(props());
    await flush();
    assert.match(container.querySelector(".annotation-chip")?.textContent || "", /Test annotation/);
    assert.equal(container.querySelectorAll("[data-annotation-card]").length, 1, "document target remains readable without Flow geometry");
    assert.equal(container.querySelector("[data-annotation-overlay]"), null, "no overlay without a Flow target");
  } finally { cleanupDom(); }
});

test("U-19 public renderer mounts AnnotationWorkspace with its declared composition input", async () => {
  setupDom();
  try {
    let requestedUrl;
    let revealed;
    globalThis.fetch = async (url) => {
      requestedUrl = String(url);
      return response(view());
    };
    const input = {
      projectName: "public-project",
      projectSnapshot: { name: "public-project", sourceRevision: "rev-1" },
      rootRef: { current: dom.window.document.getElementById("workspace") },
      revealAnnotation: (target) => { revealed = target; },
    };

    await renderElement(renderAnnotations(input));
    await flush();
    assert.equal(new URL(requestedUrl, "http://localhost").searchParams.get("project"), "public-project");
    assert.ok(container.querySelector("[data-annotation-card]"));
    await click(container.querySelector(".annotation-chip"));
    assert.deepEqual(revealed, {
      project: "public-project",
      sourceRevision: "rev-1",
      sourceFile: "specs/test.md",
      annotationKey: "key-1",
    });
  } finally { cleanupDom(); }
});

test("U-19 empty view renders the explicit empty state", async () => {
  setupDom();
  try {
    globalThis.fetch = async () => response(view("rev-1", []));
    await render(props());
    await flush();
    assert.match(container.textContent, /No annotations/);
  } finally { cleanupDom(); }
});

test("U-19 draws a Flow overlay only for the exact unique visible element reference", async () => {
  setupDom();
  try {
    addFlowTarget("flow-exact");
    globalThis.fetch = async () => response(view("rev-1", [annotation({ flowTarget: { elementRef: "flow-exact" } })]));
    await render(props());
    await flush();
    assert.ok(container.querySelector('[data-annotation-overlay="key-1"]'));
  } finally { cleanupDom(); }
});

test("U-19 with ambiguous or off-screen Flow elements keeps the document card but no overlay", async () => {
  setupDom();
  try {
    addFlowTarget("flow-ambiguous", 100, 100);
    addFlowTarget("flow-ambiguous", 240, 100);
    addFlowTarget("flow-offscreen", 900, 100);
    globalThis.fetch = async () => response(view("rev-1", [
      annotation(),
      annotation({ annotationKey: "key-2", flowTarget: { elementRef: "flow-ambiguous" } }),
      annotation({ annotationKey: "key-3", flowTarget: { elementRef: "flow-offscreen" } }),
    ]));
    await render(props());
    await flush();
    assert.equal(container.querySelectorAll("[data-annotation-card]").length, 3);
    assert.equal(container.querySelectorAll("[data-annotation-overlay]").length, 0);
  } finally { cleanupDom(); }
});

test("U-19 accepted view replacement recalculates the overlay against its new target", async () => {
  setupDom();
  try {
    let reads = 0;
    let targetX = 160;
    const target = addFlowTarget("flow-moving");
    target.getBoundingClientRect = () => new dom.window.DOMRect(targetX, 120, 80, 32);
    globalThis.fetch = async () => {
      reads += 1;
      return response(view(reads === 1 ? "rev-1" : "rev-2", [annotation({ flowTarget: { elementRef: "flow-moving" } })]));
    };
    await render(props());
    await flush();
    const initialPath = container.querySelector('[data-annotation-overlay="key-1"] path')?.getAttribute("d");
    assert.ok(initialPath);

    targetX = 500;
    await click(container.querySelector(".annotation-refresh"));
    const refreshedPath = container.querySelector('[data-annotation-overlay="key-1"] path')?.getAttribute("d");
    assert.equal(reads, 2);
    assert.ok(refreshedPath);
    assert.notEqual(refreshedPath, initialPath, "new source view must route to the newly positioned target");
  } finally { cleanupDom(); }
});

test("U-19 read failure exposes an error and retry loads annotations", async () => {
  setupDom();
  try {
    let reads = 0;
    globalThis.fetch = async () => ++reads === 1
      ? response({ error: "Workspace unavailable" }, { ok: false, status: 500 })
      : response(view());
    await render(props());
    await flush();
    assert.match(container.textContent, /Failed to load/);
    await click(container.querySelector(".annotation-refresh"));
    assert.equal(reads, 2);
    assert.ok(container.querySelector("[data-annotation-card]"));
    assert.equal(container.querySelector('[role="alert"]'), null);
  } finally { cleanupDom(); }
});

test("U-19 failed refresh retains the last good view and reports the read error", async () => {
  setupDom();
  try {
    let reads = 0;
    globalThis.fetch = async () => ++reads === 1
      ? response(view())
      : response({ error: "disk read failed" }, { ok: false, status: 500 });
    await render(props());
    await flush();
    await click(container.querySelector(".annotation-refresh"));
    assert.ok(container.querySelector("[data-annotation-card]"), "last accepted view stays visible");
    assert.match(container.querySelector('[role="alert"]')?.textContent || "", /disk read failed/);
  } finally { cleanupDom(); }
});

test("U-19 selecting a solution writes source identity and the view revision", async () => {
  setupDom();
  try {
    let body;
    globalThis.fetch = async (_url, options) => {
      if (options?.method === "POST") {
        body = JSON.parse(options.body);
        return response(view("rev-2", [annotation({ selectedSolutionId: "sol-1" })]));
      }
      return response(view("rev-2"));
    };
    await render(props({ projectSnapshot: { name: "project-a", sourceRevision: "rev-from-snapshot" } }));
    await flush();
    await click(container.querySelector('input[type="radio"]'));
    assert.deepEqual(body, { project: "project-a", sourceRevision: "rev-2", annotationKey: "key-1", solutionId: "sol-1" });
    assert.match(container.querySelector(".annotation-choice-state")?.textContent || "", /Fix it/);
  } finally { cleanupDom(); }
});

test("U-19 write failure leaves the source selection unchanged and is visible", async () => {
  setupDom();
  try {
    globalThis.fetch = async (_url, options) => options?.method === "POST"
      ? response({ error: "choice rejected" }, { ok: false, status: 422 })
      : response(view());
    await render(props());
    await flush();
    await click(container.querySelector('input[type="radio"]'));
    assert.equal(container.querySelector('input[type="radio"]').checked, false);
    assert.match(container.querySelector('[role="alert"]')?.textContent || "", /choice rejected/);
  } finally { cleanupDom(); }
});

test("U-19 HTTP 409 refreshes once, retains the old view until refresh, and requires reselection", async () => {
  setupDom();
  try {
    let posts = 0;
    let reads = 0;
    const refresh = deferred();
    globalThis.fetch = async (_url, options) => {
      if (options?.method === "POST") {
        posts += 1;
        return response({ error: "stale" }, { ok: false, status: 409 });
      }
      reads += 1;
      return reads === 1 ? response(view()) : refresh.promise;
    };
    await render(props());
    await flush();
    await click(container.querySelector('input[type="radio"]'));
    assert.equal(posts, 1, "409 must not replay the POST");
    assert.equal(reads, 2, "409 must trigger one read");
    assert.match(container.querySelector(".annotation-stale")?.textContent || "", /reselect/);
    assert.equal(container.querySelector('input[type="radio"]').checked, false, "old view remains visible while GET is pending");
    refresh.resolve(response(view("rev-2", [annotation({ selectedSolutionId: "sol-1" })])));
    await flush();
    assert.equal(container.querySelector('input[type="radio"]').checked, true, "new backend source state is shown after refresh");
  } finally { cleanupDom(); }
});

test("U-19 a failed 409 refresh preserves both old view and stale notice", async () => {
  setupDom();
  try {
    globalThis.fetch = async (_url, options) => options?.method === "POST"
      ? response({}, { ok: false, status: 409 })
      : response(view());
    let read = 0;
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async (url, options) => {
      if (options?.method === "POST") return originalFetch(url, options);
      read += 1;
      return read === 1 ? response(view()) : response({ error: "refresh failed" }, { ok: false, status: 500 });
    };
    await render(props());
    await flush();
    await click(container.querySelector('input[type="radio"]'));
    assert.ok(container.querySelector("[data-annotation-card]"));
    assert.match(container.querySelector(".annotation-stale")?.textContent || "", /reselect/);
    assert.ok([...container.querySelectorAll('[role="alert"]')].some((item) => /refresh failed/.test(item.textContent || "")));
  } finally { cleanupDom(); }
});

test("U-19 selecting the active solution sends null to cancel source selection", async () => {
  setupDom();
  try {
    let request;
    let postCount = 0;
    globalThis.fetch = async (_url, options) => {
      if (options?.method === "POST") {
        request = JSON.parse(options.body);
        postCount += 1;
        return response(view("rev-1", [annotation({ selectedSolutionId: postCount === 1 ? "sol-1" : null })]));
      }
      return response(view());
    };
    await render(props());
    await flush();
    // First select, then click the now-selected choice to cancel it.
    await click(container.querySelector('input[type="radio"]'));
    await click(container.querySelector('input[type="radio"]'));
    assert.equal(request.solutionId, null);
  } finally { cleanupDom(); }
});

test("U-19 reveal passes the source key and document location to Context", async () => {
  setupDom();
  try {
    let target;
    globalThis.fetch = async () => response(view());
    await render(props({ onRevealAnnotation: (value) => { target = value; } }));
    await flush();
    await click(container.querySelector(".annotation-chip"));
    assert.deepEqual(target, {
      project: "project-a",
      sourceRevision: "rev-1",
      sourceFile: "specs/test.md",
      annotationKey: "key-1",
    });
  } finally { cleanupDom(); }
});

test("U-19 project and source revision changes re-read without accepting an older GET", async () => {
  setupDom();
  try {
    const first = deferred();
    const second = deferred();
    let reads = 0;
    globalThis.fetch = () => (++reads === 1 ? first.promise : second.promise);
    await render(props());
    await render(props({ projectSnapshot: { name: "project-a", sourceRevision: "rev-2" } }));
    second.resolve(response(view("rev-2", [annotation({ title: "new revision" })])));
    await flush();
    first.resolve(response(view("rev-1", [annotation({ title: "late old revision" })])));
    await flush();
    assert.equal(reads, 2);
    assert.match(container.textContent, /new revision/);
    assert.doesNotMatch(container.textContent, /late old revision/);
  } finally { cleanupDom(); }
});

test("U-19 a late POST from a previous project cannot replace the new project's view", async () => {
  setupDom();
  try {
    const post = deferred();
    globalThis.fetch = async (url, options) => {
      if (options?.method === "POST") return post.promise;
      const projectName = new URL(url, "http://localhost").searchParams.get("project");
      return response(view("rev-1", [annotation({ title: projectName === "project-b" ? "project B" : "project A" })]));
    };
    await render(props());
    await flush();
    await click(container.querySelector('input[type="radio"]'));
    await render(props({ project: "project-b", projectSnapshot: { name: "project-b", sourceRevision: "rev-1" } }));
    await flush();
    post.resolve(response(view("rev-post", [annotation({ selectedSolutionId: "sol-1", title: "late POST" })])));
    await flush();
    assert.match(container.textContent, /project B/);
    assert.doesNotMatch(container.textContent, /late POST/);
  } finally { cleanupDom(); }
});

test("U-19 superseded reads are aborted and observers disconnect on unmount", async () => {
  setupDom();
  try {
    const signals = [];
    globalThis.fetch = async (_url, options) => {
      signals.push(options.signal);
      return response(view());
    };
    await render(props());
    await flush();
    const observed = [...observerInstances];
    await click(container.querySelector(".annotation-refresh"));
    assert.equal(signals[0].aborted, true, "manual refresh aborts the superseded GET");
    act(() => root.unmount());
    root = null;
    assert.ok(observed.length >= 2);
    assert.ok(observed.every((observer) => observer.disconnected), "ResizeObserver and IntersectionObserver disconnect");
  } finally { cleanupDom(); }
});
