import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { DesignDescription } from "../../../src/Documents/components/DesignDescription.tsx";

test("Aspect retains the original collapsible Feature cards without an introduction or Feature label", () => {
  const html = renderToStaticMarkup(React.createElement(DesignDescription, {
    reading: { features: [{ title: "成功目标与实现牵引", markdown: "卡片内容", children: [{ title: "实现约束", markdown: "嵌套内容", children: [] }] }] },
  }));
  assert.equal((html.match(/<details /g) || []).length, 2);
  assert.match(html, /data-entity-type="Feature"/);
  assert.match(html, /成功目标与实现牵引/);
  assert.match(html, /卡片内容/);
  assert.doesNotMatch(html, /design-description__intro|>Feature</);
});

test("an empty Aspect does not add introductory text or a placeholder card", () => {
  const html = renderToStaticMarkup(React.createElement(DesignDescription, { reading: { features: [] } }));
  assert.equal(html, '<div class="design-description"></div>');
});
