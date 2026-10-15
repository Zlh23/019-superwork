import assert from "node:assert/strict";
import test from "node:test";
import React, { act } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createRoot } from "react-dom/client";
import { JSDOM } from "jsdom";
import { WorkbenchDivider } from "../../src/Layout/components/FlowWorkbench.tsx";
import { useWorkbenchLayout } from "../../src/Layout/workspace/useWorkbenchLayout.ts";
import { splitRatioFromDividerCenter } from "../../src/Layout/layoutSettings.ts";

function setupDom() {
  const dom = new JSDOM("<!doctype html><html><body><div id='root'></div></body></html>", {
    url: "http://localhost/",
    pretendToBeVisual: true,
  });
  const globals = ["window", "document", "HTMLElement", "Element", "MutationObserver", "MouseEvent", "Event", "CustomEvent", "PointerEvent", "navigator", "getComputedStyle"];
  const previous = new Map(globals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
  for (const name of globals) {
    const value = name === "window" ? dom.window : name === "document" ? dom.window.document : name === "getComputedStyle" ? dom.window.getComputedStyle.bind(dom.window) : dom.window[name];
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  }
  class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  Object.defineProperty(globalThis, "ResizeObserver", { configurable: true, writable: true, value: ResizeObserverMock });
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const root = createRoot(document.getElementById("root"));
  return {
    dom,
    root,
    async render(element) { await act(async () => root.render(element)); },
    async unmount() { await act(async () => root.unmount()); },
    restore() {
      for (const [name, descriptor] of previous) {
        if (descriptor) Object.defineProperty(globalThis, name, descriptor);
        else delete globalThis[name];
      }
      delete globalThis.ResizeObserver;
      delete globalThis.IS_REACT_ACT_ENVIRONMENT;
      dom.window.close();
    },
  };
}

test("divider-center pointer coordinates map exactly to the panes-only ratio", () => {
  const fullSize = 1000;
  const divider = 8;
  const expectedRatio = 0.4;
  const dividerCenter = expectedRatio * (fullSize - divider) + divider / 2;
  assert.ok(Math.abs(splitRatioFromDividerCenter(dividerCenter, fullSize, divider) - expectedRatio) < 1e-12);
});

test("layout hook restores legacy ratios once and persists a versioned normalized split", async () => {
  const ui = setupDom();
  let state;
  function Probe() {
    state = useWorkbenchLayout();
    return React.createElement("output", null, `${state.mainSplit}:${state.controlSplit}`);
  }
  try {
    const legacyRaw = JSON.stringify({
      mainSplit: 0.6,
      stagesSplit: 0.22,
      controlSplit: 0.48,
      envSplit: 0.4,
      domainSplit: 0.5,
      designSplit: 0.6,
    });
    window.localStorage.setItem("my-ai-workspace:layout", legacyRaw);
    assert.match(renderToStaticMarkup(React.createElement(Probe)), />0.5:0.48</);
    assert.equal(window.localStorage.getItem("my-ai-workspace:layout"), legacyRaw, "rendering the default frame does not overwrite saved ratios");
    await ui.render(React.createElement(Probe));
    assert.equal(state.hydrated, true);
    assert.equal(state.mainSplit, 0.6);
    assert.ok(Math.abs(state.controlSplit - 0.48 / 0.78) < 1e-9);
    const saved = JSON.parse(window.localStorage.getItem("my-ai-workspace:layout"));
    assert.equal(saved.version, 2);
    assert.ok(Math.abs(saved.controlSplit - 0.48 / 0.78) < 1e-9);
    assert.equal(saved.stagesSplit, undefined, "the retired overview ratio is removed after migration");
    assert.equal(saved.envSplit, 0.4);
    assert.equal(saved.domainSplit, 0.5);
    assert.equal(saved.designSplit, 0.6);
    await act(async () => state.setControlSplit(0.7));
    const updated = JSON.parse(window.localStorage.getItem("my-ai-workspace:layout"));
    assert.equal(updated.controlSplit, 0.7);
    assert.equal(updated.envSplit, 0.4, "a Layout write retains Documents-owned ratios");
  } finally {
    await ui.unmount();
    ui.restore();
  }
});

test("drawer-key migration and partial storage updates retain the shared chrome values", async () => {
  const ui = setupDom();
  function Probe() { useWorkbenchLayout(); return null; }
  try {
    window.localStorage.setItem("my-ai-workspace:drawers", JSON.stringify({ stageSplit: 0.3 }));
    await ui.render(React.createElement(Probe));
    const saved = JSON.parse(window.localStorage.getItem("my-ai-workspace:layout"));
    assert.equal(saved.version, 2);
    assert.ok(Math.abs(saved.controlSplit - 0.48 / 0.7) < 1e-9);
    assert.equal(saved.envSplit, 0.3);
  } finally {
    await ui.unmount();
    ui.restore();
  }
});

test("production divider component exposes synchronized ARIA bounds and keyboard movement", async () => {
  const ui = setupDom();
  let value;
  function Probe({ orientation, min, max }) {
    const [split, setSplit] = React.useState(0.5);
    value = split;
    return React.createElement(WorkbenchDivider, {
      className: "workbench-test-divider",
      orientation,
      min,
      max,
      value: split,
      label: "Resize panel",
      onValueChange: setSplit,
      onPointerDown() {},
      onPointerMove() {},
      onPointerUp() {},
      onPointerCancel() {},
    });
  }
  try {
    await ui.render(React.createElement(Probe, { orientation: "vertical", min: 0.28, max: 0.72 }));
    let divider = document.querySelector('[role="separator"]');
    assert.deepEqual([divider.getAttribute("aria-orientation"), divider.getAttribute("aria-valuemin"), divider.getAttribute("aria-valuemax"), divider.getAttribute("aria-valuenow"), divider.getAttribute("tabindex")], ["vertical", "28", "72", "50", "0"]);
    await act(async () => divider.dispatchEvent(new window.KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true })));
    assert.equal(value, 0.52);
    divider = document.querySelector('[role="separator"]');
    assert.equal(divider.getAttribute("aria-valuenow"), "52");
    await act(async () => divider.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Home", bubbles: true, cancelable: true })));
    assert.equal(value, 0.28);
    divider = document.querySelector('[role="separator"]');
    await act(async () => divider.dispatchEvent(new window.KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true, cancelable: true })));
    assert.equal(value, 0.28, "arrow adjustment remains clamped at the reported minimum");

    await ui.render(React.createElement(Probe, { key: "horizontal", orientation: "horizontal", min: 0.18, max: 0.78 }));
    divider = document.querySelector('[role="separator"]');
    assert.deepEqual([divider.getAttribute("aria-orientation"), divider.getAttribute("aria-valuemin"), divider.getAttribute("aria-valuemax")], ["horizontal", "18", "78"]);
    await act(async () => divider.dispatchEvent(new window.KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true })));
    assert.equal(value, 0.52);
    divider = document.querySelector('[role="separator"]');
    await act(async () => divider.dispatchEvent(new window.KeyboardEvent("keydown", { key: "End", bubbles: true, cancelable: true })));
    assert.equal(value, 0.78);
  } finally {
    await ui.unmount();
    ui.restore();
  }
});
