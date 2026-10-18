import assert from "node:assert/strict";
import test from "node:test";
import React, { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { JSDOM } from "jsdom";
import { DesignDescription } from "../../../src/Documents/components/DesignDescription.tsx";
import { getFeatureId, readFeatureFocus, writeFeatureFocus } from "../../../src/Context/featureFocus.ts";

test("Feature open state round-trips in the URL without replacing other workbench state", () => {
  const url = new URL("http://localhost/?project=sample&compareTag=alpha-1.1.060");
  const features = [getFeatureId("第一条 Feature"), getFeatureId("第二条 Feature")];
  writeFeatureFocus(url, features);
  assert.deepEqual(readFeatureFocus(url.search), features);
  assert.ok(url.search.length < 100);
  assert.equal(url.searchParams.has("featureId"), true);
  assert.equal(url.searchParams.has("openFeature"), false);
  assert.equal(url.searchParams.get("project"), "sample");
  assert.equal(url.searchParams.get("compareTag"), "alpha-1.1.060");

  writeFeatureFocus(url, []);
  assert.deepEqual(readFeatureFocus(url.search), []);
  assert.equal(url.searchParams.has("featureId"), false);
});

test("a Feature stored in the URL opens on reload and closing it removes its URL state", async t => {
  const feature = { group: "功能分组", summary: "可恢复的 Feature" };
  const featureId = getFeatureId(feature.summary);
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
      reading: { featureGroups: [{ title: feature.group, features: [{ summary: feature.summary, descriptionMarkdown: "详情" }] }] },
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
  const group = dom.window.document.querySelector(".design-topic");
  const card = dom.window.document.querySelector(".feature-card");
  assert.equal(group.tagName, "SECTION");
  assert.equal(card.open, true);
  await act(async () => { card.querySelector(":scope > summary").click(); await flush(); });
  assert.equal(card.open, false);
  assert.equal(group.tagName, "SECTION");
  assert.equal(new URL(dom.window.location.href).searchParams.has("featureId"), false);
});

test("Feature IDs are short, deterministic, and independent of Feature Group", () => {
  assert.equal(getFeatureId("相同的 Feature"), getFeatureId("相同的 Feature"));
  assert.match(getFeatureId("相同的 Feature"), /^f[a-f0-9]{16}$/);
  assert.notEqual(getFeatureId("相同的 Feature"), getFeatureId("另一条 Feature"));
});
