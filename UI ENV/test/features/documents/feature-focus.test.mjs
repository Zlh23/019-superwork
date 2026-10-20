import assert from "node:assert/strict";
import test from "node:test";
import React, { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { JSDOM } from "jsdom";
import { DesignDescription } from "../../../src/Documents/components/DesignDescription.tsx";
import { getFeatureId, readFeatureFocus, writeFeatureFocus } from "../../../src/Context/featureFocus.ts";

test("Feature open state round-trips in the URL without replacing other workbench state", () => {
  const url = new URL("http://localhost/?project=sample&compareTag=alpha-1.1.060");
  const features = [getFeatureId("第一条 Feature")];
  writeFeatureFocus(url, features);
  assert.deepEqual(readFeatureFocus(url.search), features);
  assert.ok(url.search.length < 100);
  assert.equal(url.searchParams.has("featureId"), true);
  assert.equal(url.searchParams.has("openFeature"), false);
  assert.equal(url.searchParams.get("project"), "sample");
  assert.equal(url.searchParams.get("compareTag"), "alpha-1.1.060");
  assert.deepEqual(readFeatureFocus(`?featureId=${features[0]}&featureId=invalid&featureId=${getFeatureId("第二条 Feature")}`), [getFeatureId("第二条 Feature")]);

  writeFeatureFocus(url, []);
  assert.deepEqual(readFeatureFocus(url.search), []);
  assert.equal(url.searchParams.has("featureId"), false);
});

test("only one Feature focus is selected at a time and selection never opens inline details", async t => {
  const first = { group: "功能分组 A", summary: "可恢复的 Feature" };
  const second = { group: "功能分组 B", summary: "另一条 Feature" };
  const featureId = getFeatureId(first.summary);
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
      openFeatures,
      onOpenFeaturesChange: update,
      reading: { featureGroups: [
        { title: first.group, features: [{ summary: first.summary, descriptionMarkdown: "详情 A" }] },
        { title: second.group, features: [{ summary: second.summary, descriptionMarkdown: "详情 B" }] },
      ] },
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
  assert.deepEqual(readFeatureFocus(dom.window.location.search), [getFeatureId(second.summary)]);
  assert.equal(new URL(dom.window.location.href).searchParams.getAll("featureId").length, 1);
  await act(async () => { cards[1].querySelector(":scope > .feature-card__title").click(); await flush(); });
  assert.equal(cards[1].querySelector(":scope > .feature-card__title").getAttribute("aria-pressed"), "true");
  assert.equal(cards[1].querySelector(".feature-card__body"), null);
  assert.deepEqual(readFeatureFocus(dom.window.location.search), [getFeatureId(second.summary)]);
});

test("Feature IDs are short, deterministic, and independent of Feature Group", () => {
  assert.equal(getFeatureId("相同的 Feature"), getFeatureId("相同的 Feature"));
  assert.match(getFeatureId("相同的 Feature"), /^f[a-f0-9]{16}$/);
  assert.notEqual(getFeatureId("相同的 Feature"), getFeatureId("另一条 Feature"));
});
