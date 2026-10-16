import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { DesignDescription } from "../../../src/Documents/components/DesignDescription.tsx";

test("one Feature Group produces one collapsible card with a semantic list of Features", () => {
  const html = renderToStaticMarkup(React.createElement(DesignDescription, {
    reading: {
      featureGroups: [
        { title: "成功目标与实现牵引", features: ["功能 A", "功能 B"] },
        { title: "实现约束", features: ["约束 C"] },
      ],
    },
  }));
  assert.equal((html.match(/<details /g) || []).length, 2);
  assert.match(html, /data-entity-type="Feature"/);
  assert.match(html, /成功目标与实现牵引/);
  assert.match(html, /功能 A/);
  assert.match(html, /功能 B/);
  assert.match(html, /约束 C/);
  assert.match(html, /<ul class="feature-list">/);
  assert.doesNotMatch(html, /design-description__intro|>Feature</);
});

test("empty groups render safely", () => {
  const html = renderToStaticMarkup(React.createElement(DesignDescription, {
    reading: { featureGroups: [{ title: "空组", features: [] }] },
  }));
  assert.match(html, /<details /);
  assert.match(html, /<ul class="feature-list"><\/ul>/);
});

test("an empty Aspect does not add introductory text or a placeholder card", () => {
  const html = renderToStaticMarkup(React.createElement(DesignDescription, {
    reading: { featureGroups: [] },
  }));
  assert.equal(html, '<div class="design-description"></div>');
});