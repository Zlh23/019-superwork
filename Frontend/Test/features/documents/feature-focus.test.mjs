import assert from "node:assert/strict";
import test from "node:test";
import React, { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { JSDOM } from "jsdom";
import { DesignDescription } from "../../../../Frontend/src/ProjectExplorer/components/DesignDescription.tsx";
import { readFeatureFocus, writeFeatureFocus } from "../../../../Frontend/src/WorkspaceLayout/navigation/focusModel.ts";

test("Feature open state round-trips in the URL without replacing other workbench state", () => {
  const url = new URL("http://localhost/?project=sample&theme=dark");
  const features = ["feature-first"];
  writeFeatureFocus(url, features);
  assert.deepEqual(readFeatureFocus(url.search), features);
  assert.ok(url.search.length < 100);
  assert.equal(url.searchParams.has("featureId"), true);
  assert.equal(url.searchParams.has("openFeature"), false);
  assert.equal(url.searchParams.get("project"), "sample");
  assert.equal(url.searchParams.get("theme"), "dark");
  assert.deepEqual(readFeatureFocus(`?featureId=${features[0]}&featureId=invalid&featureId=feature-second`), ["feature-second"]);

  writeFeatureFocus(url, []);
  assert.deepEqual(readFeatureFocus(url.search), []);
  assert.equal(url.searchParams.has("featureId"), false);
});

test("only one Feature focus is selected at a time and selection never opens inline details", async t => {
  const first = { id: "feature-first", title: "可恢复的 Feature", sections: [{ title: "说明", contentMarkdown: "详情 A" }] };
  const second = { id: "feature-second", title: "另一条 Feature", sections: [{ title: "说明", contentMarkdown: "详情 B" }] };
  const featureId = "feature-first";
  const dom = new JSDOM(`<div id="root"></div>`, { url: `http://localhost/?featureId=${featureId}` });
  const saved = { window: globalThis.window, document: globalThis.document, act: globalThis.IS_REACT_ACT_ENVIRONMENT };
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const root = createRoot(dom.window.document.getElementById("root"));
  function Probe() {
    const [openFeatures, setOpenFeatures] = useState(() => readFeatureFocus(window.location.search));
    const update = features => {
      setOpenFeatures(features);
      const url = new URL(window.location.href);
      writeFeatureFocus(url, features);
      window.history.replaceState(null, "", url.pathname + url.search);
    };
    return React.createElement(DesignDescription, {
      entities: [first, second],
      collectionTitle: "Feature",
      entityKind: "feature",
      openFeatures,
      onOpenFeaturesChange: update,
      onSelectFeature: () => {},
    });
  }
  const flush = () => new Promise(resolve => setTimeout(resolve, 0));
  t.after(async () => {
    await act(() => root.unmount());
    dom.window.close();
    globalThis.window = saved.window;
    globalThis.document = saved.document;
    globalThis.IS_REACT_ACT_ENVIRONMENT = saved.act;
  });
  await act(async () => { root.render(React.createElement(Probe)); await flush(); });
  const groups = dom.window.document.querySelectorAll(".design-topic");
  const cards = dom.window.document.querySelectorAll(".feature-card");
  assert.equal(groups[0].tagName, "SECTION");
  assert.equal(cards[0].querySelector(".feature-card__body"), null);
  assert.equal(cards[1].querySelector(".feature-card__body"), null);
  assert.equal(cards[0].querySelector(":scope > .feature-card__title").getAttribute("aria-pressed"), "true");
  assert.equal(cards[1].querySelector(":scope > .feature-card__title").getAttribute("aria-pressed"), "false");
  await act(async () => { cards[1].querySelector(":scope > .feature-card__title").click(); await flush(); });
  assert.equal(cards[0].querySelector(":scope > .feature-card__title").getAttribute("aria-pressed"), "false");
  assert.equal(cards[1].querySelector(":scope > .feature-card__title").getAttribute("aria-pressed"), "true");
  assert.deepEqual(readFeatureFocus(dom.window.location.search), ["feature-second"]);
  assert.equal(new URL(dom.window.location.href).searchParams.getAll("featureId").length, 1);
  await act(async () => { cards[1].querySelector(":scope > .feature-card__title").click(); await flush(); });
  assert.equal(cards[1].querySelector(":scope > .feature-card__title").getAttribute("aria-pressed"), "true");
  assert.equal(cards[1].querySelector(".feature-card__body"), null);
  assert.deepEqual(readFeatureFocus(dom.window.location.search), ["feature-second"]);
});

test("Feature focus preserves stable IDs instead of deriving them from display text", () => {
  assert.deepEqual(readFeatureFocus("?featureId=snake-ui-controls"), ["snake-ui-controls"]);
});
