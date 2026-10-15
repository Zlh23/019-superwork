import assert from "node:assert/strict";
import test from "node:test";
import React, { act } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createRoot } from "react-dom/client";
import { JSDOM } from "jsdom";
import { renderProjectInspector } from "@/ProjectInspector";
import { InspectionSurface } from "../../../src/ProjectInspector/components/InspectionSurface.tsx";
import { resolveProjectTypeTarget } from "../../../src/ProjectInspector/components/ProjectTypes.tsx";

const typeEnv = (name, types) => ({ name, types, parts: { domains: [] } });
const project = (overrides = {}) => ({
  name: "alpha", path: "/alpha", source: "", hasFlow: true, errors: [], warnings: [], ir: null,
  projectDoc: { path: "_docs/__Project.md", markdown: "## Overview\n\nProject summary.", headText: "## Overview\n\nProject summary.", phases: [] },
  environments: [typeEnv("UI ENV", { UserType: { name: "UserType", markdown: "## UserType\n\nA user." } })],
  testTree: { title: "Tests", source: "tests.md", focus: { envName: "UI ENV", domain: "Documents" }, passed: 1, total: 1,
    tests: [{ title: "renders", input: "x", expected: "y", note: "recorded", status: "pass" }], children: [] },
  ...overrides,
});

function setupDom() {
  const dom = new JSDOM("<!doctype html><html><body><div id='root'></div></body></html>", { url: "http://localhost", pretendToBeVisual: true });
  const names = ["window", "document", "HTMLElement", "Element", "MouseEvent", "Event", "CustomEvent", "PointerEvent", "navigator"];
  const previous = new Map(names.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
  for (const name of names) {
    const value = name === "window" ? dom.window : name === "document" ? dom.window.document : dom.window[name];
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  }
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const root = createRoot(document.getElementById("root"));
  return {
    dom,
    root,
    async render(element) { await act(async () => { root.render(element); }); },
    async unmount() { await act(async () => { root.unmount(); }); },
    restore() {
      for (const [name, descriptor] of previous) {
        if (descriptor) Object.defineProperty(globalThis, name, descriptor);
        else delete globalThis[name];
      }
      delete globalThis.IS_REACT_ACT_ENVIRONMENT;
      dom.window.close();
    },
  };
}

function pointerEvent(type, pointerId, clientX, clientY, button = 0) {
  const event = new window.Event(type, { bubbles: true, cancelable: true });
  for (const [key, value] of Object.entries({ pointerId, clientX, clientY, button })) {
    Object.defineProperty(event, key, { configurable: true, value });
  }
  return event;
}

function mockPanelBounds(element, { left = 100, top = 80, width = 400, height = 300 } = {}) {
  element.getBoundingClientRect = () => ({ x: left, y: top, left, top, width, height, right: left + width, bottom: top + height, toJSON() {} });
}

function setViewport(width, height) {
  Object.defineProperty(window, "innerWidth", { configurable: true, value: width });
  Object.defineProperty(window, "innerHeight", { configurable: true, value: height });
}

test("public renderer mounts snapshot overview and diagnostics", () => {
  const snapshot = project({ errors: ["first compiler error", "second compiler error"], warnings: ["warning from snapshot"] });
  const html = renderToStaticMarkup(React.createElement(renderProjectInspector, { project: snapshot, onNavigate() {} }));
  assert.match(html, /Project summary\./);
  assert.match(html, /aria-label="项目检查页签"/);
  assert.match(html, />2<\/span>/);
  assert.match(html, /data-inspection-status="ready"/);
});

test("inspection surface distinguishes idle, loading, and read failure states", () => {
  const render = (props) => renderToStaticMarkup(React.createElement(InspectionSurface, { project: null, onNavigate() {}, ...props }));
  assert.match(render({}), /选择项目查看检查信息/);
  assert.match(render({ status: "loading" }), /正在读取项目检查信息/);
  assert.match(render({ status: "error", readError: "snapshot unavailable" }), /snapshot unavailable/);
  assert.match(render({ status: "error", readError: "snapshot unavailable" }), /role="alert"/);
});

test("test tab shows the snapshot test tree and its empty state", async () => {
  const ui = setupDom();
  try {
    await ui.render(React.createElement(InspectionSurface, { project: project(), onNavigate() {} }));
    await act(async () => { document.querySelectorAll('[role="tab"]')[3].click(); });
    assert.match(document.querySelector('[role="tabpanel"]').textContent, /Tests/);
    assert.match(document.querySelector('[role="tabpanel"]').textContent, /renders/);
    await ui.render(React.createElement(InspectionSurface, { key: "empty", project: project({ testTree: undefined }), onNavigate() {} }));
    await act(async () => { document.querySelectorAll('[role="tab"]')[3].click(); });
    assert.match(document.querySelector('[role="tabpanel"]').textContent, /暂无测试记录/);
  } finally { await ui.unmount(); ui.restore(); }
});

test("diagnostic tabs render their own snapshot messages and empty states", async () => {
  const ui = setupDom();
  try {
    await ui.render(React.createElement(InspectionSurface, { project: project({ errors: ["blocked"], warnings: [] }), onNavigate() {} }));
    await act(async () => { document.querySelectorAll('[role="tab"]')[1].click(); });
    assert.equal(document.querySelector('[role="tabpanel"]').textContent, "blocked");
    await act(async () => { document.querySelectorAll('[role="tab"]')[2].click(); });
    assert.match(document.querySelector('[role="tabpanel"]').textContent, /没有警告/);
  } finally { await ui.unmount(); ui.restore(); }
});

test("type reveal canonicalizes case, opens the requested Environment and definition, and ignores unknown targets", async () => {
  const snapshot = project({ environments: [
    typeEnv("UI ENV", { UserType: { name: "UserType", markdown: "## UserType\n\nA user." } }),
    typeEnv("Backend ENV", { UserType: { name: "UserType", markdown: "## UserType\n\nA backend user." } }),
  ] });
  const ui = setupDom();
  try {
    await ui.render(React.createElement(InspectionSurface, { project: snapshot, onNavigate() {} }));
    await act(async () => { window.dispatchEvent(new CustomEvent("workspace-type-reveal", { detail: { envName: "backend env", name: "usertype" } })); });
    const panel = document.querySelector('[role="tabpanel"]');
    assert.match(panel.textContent, /Backend ENV/);
    const definition = panel.querySelector('details[data-type-name="UserType"][data-type-env="Backend ENV"]');
    assert.ok(definition?.open, "the canonical type row should be revealed");
    assert.match(panel.textContent, /A backend user\./);
    await act(async () => { window.dispatchEvent(new CustomEvent("workspace-type-reveal", { detail: { envName: "missing", name: "UserType" } })); });
    assert.equal(document.querySelector('[role="tabpanel"]'), panel);
    assert.ok(definition.open);
  } finally { await ui.unmount(); ui.restore(); }
});

test("type target resolver uses exact identity, permits unique case normalization, and rejects ambiguity", () => {
  const snapshot = project({ environments: [
    typeEnv("UI ENV", { UserType: { name: "UserType", markdown: "" }, USERType: { name: "USERType", markdown: "" } }),
    typeEnv("Backend ENV", { UserType: { name: "UserType", markdown: "" } }),
  ] });
  assert.deepEqual(resolveProjectTypeTarget(snapshot, { envName: "Backend ENV", name: "UserType" }), { envName: "Backend ENV", name: "UserType" });
  assert.deepEqual(resolveProjectTypeTarget(snapshot, { envName: "backend env", name: "usertype" }), { envName: "Backend ENV", name: "UserType" });
  assert.equal(resolveProjectTypeTarget(snapshot, { envName: "UI ENV", name: "usertype" }), null, "case-fold collisions inside one Environment are ambiguous");
  assert.equal(resolveProjectTypeTarget(snapshot, { name: "UserType" }), null, "same canonical type in multiple Environments needs an Environment identity");
  assert.equal(resolveProjectTypeTarget(snapshot, { name: "Missing" }), null);
});

test("choosing an Environment in the type tab reports canonical Context focus", async () => {
  let received = null;
  const snapshot = project({ environments: [typeEnv("UI ENV", {}), typeEnv("Backend ENV", {})] });
  const ui = setupDom();
  try {
    await ui.render(React.createElement(InspectionSurface, { project: snapshot, focus: { envName: "UI ENV", rev: 1 }, onNavigate(value) { received = value; } }));
    await act(async () => { document.querySelectorAll('[role="tab"]')[4].click(); });
    await act(async () => { [...document.querySelectorAll('.project-types-environment')].find((button) => button.textContent.includes("Backend ENV")).click(); });
    assert.deepEqual(received, { envName: "Backend ENV" });
  } finally { await ui.unmount(); ui.restore(); }
});

test("TestTree forwards document navigation through the supplied Context callback", async () => {
  let received = null;
  const ui = setupDom();
  try {
    await ui.render(React.createElement(InspectionSurface, { project: project(), focus: { envName: "UI ENV", domain: "Documents", testId: "", rev: 2 }, onNavigate(value) { received = value; } }));
    await act(async () => { document.querySelectorAll('[role="tab"]')[3].click(); });
    await act(async () => { document.querySelector('.review-test-case-title').click(); });
    assert.equal(received.envName, "UI ENV");
    assert.equal(received.domain, "Documents");
    assert.equal(received.testId, JSON.stringify(["tests.md", { envName: "UI ENV", domain: "Documents" }, "renders", "x", "y"]));
  } finally { await ui.unmount(); ui.restore(); }
});

test("clicking active tab collapses; selecting another tab expands", async () => {
  const ui = setupDom();
  try {
    await ui.render(React.createElement(InspectionSurface, { project: project(), onNavigate() {} }));
    await act(async () => { document.querySelectorAll('[role="tab"]')[0].click(); });
    assert.equal(document.querySelector('[role="tabpanel"]'), null);
    await act(async () => { document.querySelectorAll('[role="tab"]')[1].click(); });
    assert.ok(document.querySelector('[role="tabpanel"]'));
    assert.equal(document.querySelectorAll('[role="tab"]')[1].getAttribute("aria-selected"), "true");
  } finally { await ui.unmount(); ui.restore(); }
});

test("tab drag begins only beyond 4px and a completed drag suppresses the release click", async () => {
  const ui = setupDom();
  try {
    setViewport(800, 600);
    await ui.render(React.createElement(InspectionSurface, { project: project(), onNavigate() {} }));
    let panel = document.querySelector(".workspace-diagnostics");
    mockPanelBounds(panel);
    let tabs = document.querySelector('[role="tablist"]');
    tabs.dispatchEvent(pointerEvent("pointerdown", 1, 100, 100));
    await act(async () => { window.dispatchEvent(pointerEvent("pointermove", 1, 104, 100)); });
    assert.equal(panel.style.left, "", "movement of exactly 4px must not start dragging");
    window.dispatchEvent(pointerEvent("pointerup", 1, 104, 100));
    await act(async () => { document.querySelectorAll('[role="tab"]')[1].click(); });
    assert.equal(document.querySelectorAll('[role="tab"]')[1].getAttribute("aria-selected"), "true", "a short pointer movement leaves the tab click active");

    await ui.render(React.createElement(InspectionSurface, { key: "drag", project: project(), onNavigate() {} }));
    panel = document.querySelector(".workspace-diagnostics");
    mockPanelBounds(panel);
    tabs = document.querySelector('[role="tablist"]');
    tabs.dispatchEvent(pointerEvent("pointerdown", 2, 100, 100));
    await act(async () => { window.dispatchEvent(pointerEvent("pointermove", 2, 2100, 2100)); });
    assert.equal(panel.style.left, "400px", "dragging clamps the left edge to viewport width minus panel width");
    assert.equal(panel.style.top, "300px", "dragging clamps the top edge to viewport height minus panel height");
    window.dispatchEvent(pointerEvent("pointerup", 2, 2100, 2100));
    await act(async () => { document.querySelectorAll('[role="tab"]')[2].click(); });
    assert.equal(document.querySelectorAll('[role="tab"]')[0].getAttribute("aria-selected"), "true", "the pointer release must not also select the tab under it");
  } finally { await ui.unmount(); ui.restore(); }
});

test("resize has independent pointer identity and clamps to minimum and remaining viewport size", async () => {
  const ui = setupDom();
  try {
    setViewport(800, 600);
    await ui.render(React.createElement(InspectionSurface, { project: project(), onNavigate() {} }));
    const panel = document.querySelector(".workspace-diagnostics");
    mockPanelBounds(panel);
    const tabs = document.querySelector('[role="tablist"]');
    const handle = document.querySelector('[role="separator"]');
    await act(async () => {
      tabs.dispatchEvent(pointerEvent("pointerdown", 1, 100, 100));
      handle.dispatchEvent(pointerEvent("pointerdown", 2, 500, 380));
    });
    await act(async () => { window.dispatchEvent(pointerEvent("pointermove", 2, 0, 0)); });
    assert.equal(panel.style.width, "320px", "resize clamps to the 320px minimum");
    assert.equal(panel.style.height, "160px", "resize clamps to the 160px minimum");
    assert.equal(panel.style.left, "100px", "resize does not consume or move the tab drag session");
    await act(async () => { window.dispatchEvent(pointerEvent("pointermove", 1, 120, 110)); });
    assert.equal(panel.style.left, "120px", "the other active pointer still moves the panel independently");
    assert.equal(panel.style.width, "320px");
    await act(async () => { window.dispatchEvent(pointerEvent("pointercancel", 1, 120, 110)); });
    await act(async () => { window.dispatchEvent(pointerEvent("pointermove", 1, 400, 400)); });
    assert.equal(panel.style.left, "120px", "pointercancel ends only its drag session");
    await act(async () => { window.dispatchEvent(pointerEvent("pointermove", 2, 2000, 2000)); });
    assert.equal(panel.style.width, "700px", "remaining viewport width from the resize origin is the maximum");
    assert.equal(panel.style.height, "520px", "remaining viewport height from the resize origin is the maximum");
    await act(async () => { window.dispatchEvent(pointerEvent("pointerup", 2, 2000, 2000)); });
  } finally { await ui.unmount(); ui.restore(); }
});

test("pointer listeners are removed and active sessions are cleared on unmount", async () => {
  const ui = setupDom();
  const added = new Map();
  const removed = new Map();
  const add = window.addEventListener.bind(window);
  const remove = window.removeEventListener.bind(window);
  window.addEventListener = (type, listener, options) => {
    if (["pointermove", "pointerup", "pointercancel", "resize"].includes(type)) added.set(type, listener);
    return add(type, listener, options);
  };
  window.removeEventListener = (type, listener, options) => {
    if (["pointermove", "pointerup", "pointercancel", "resize"].includes(type)) removed.set(type, listener);
    return remove(type, listener, options);
  };
  try {
    await ui.render(React.createElement(InspectionSurface, { project: project(), onNavigate() {} }));
    document.querySelector('[role="tablist"]').dispatchEvent(pointerEvent("pointerdown", 7, 100, 100));
    await act(async () => { window.dispatchEvent(pointerEvent("pointermove", 7, 110, 110)); });
    await ui.unmount();
    for (const type of ["pointermove", "pointerup", "pointercancel", "resize"]) {
      assert.equal(removed.get(type), added.get(type), `${type} listener is removed with the same handler`);
    }
  } finally {
    window.addEventListener = add;
    window.removeEventListener = remove;
    ui.restore();
  }
});

test("inspection stylesheet retains selectors used by the surface and omits dead selectors", async () => {
  const { readFile } = await import("node:fs/promises");
  const css = await readFile(new URL("../../../src/ProjectInspector/inspection.css", import.meta.url), "utf8");
  for (const selector of [".workspace-diagnostics", ".workspace-diagnostics-tabs", ".workspace-diagnostics-body", ".workspace-diagnostics-resize", ".project-types-environment", ".project-type"]) assert.ok(css.includes(selector), `missing active selector ${selector}`);
  for (const dead of [".workspace-diagnostics-drag", ".workspace-notice-target", ".workspace-diagnostics-toggle"]) assert.ok(!css.includes(dead), `dead selector ${dead} remains`);
});
