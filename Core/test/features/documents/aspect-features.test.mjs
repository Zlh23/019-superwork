import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { DesignDescription } from "../../../src/ProjectExplorer/components/DesignDescription.tsx";

test("Feature Groups are static headings and Feature details are not rendered inline", () => {
  const html = renderToStaticMarkup(React.createElement(DesignDescription, {
    reading: {
      featureGroups: [
        { title: "成功目标与实现牵引", features: [
          { summary: "功能 A", descriptionMarkdown: "功能 A 的详细行为。" },
          { summary: "功能 B", descriptionMarkdown: "功能 B 的开发约束。" },
        ] },
        { title: "实现约束", features: [
          { summary: "约束 C", descriptionMarkdown: "约束 C 的详细说明。" },
        ] },
      ],
    },
  }));
  assert.equal((html.match(/<section[^>]*data-entity-type="Feature"/g) || []).length, 3);
  assert.doesNotMatch(html, /<details|<summary/);
  assert.equal((html.match(/<section[^>]*data-entity-type="FeatureGroup"/g) || []).length, 2);
  assert.match(html, /data-entity-type="FeatureGroup"/);
  assert.match(html, /data-entity-type="Feature"/);
  assert.match(html, /成功目标与实现牵引/);
  assert.match(html, /功能 A/);
  assert.match(html, /功能 B/);
  assert.match(html, /约束 C/);
  assert.equal((html.match(/aria-pressed="false"/g) || []).length, 3);
  assert.doesNotMatch(html, /功能 A 的详细行为。|功能 B 的开发约束。/);
  assert.doesNotMatch(html, /<ul class="feature-list">/);
  assert.doesNotMatch(html, /design-description__intro|>Feature</);
});

test("empty groups do not render because a group must contain a Feature", () => {
  const html = renderToStaticMarkup(React.createElement(DesignDescription, {
    reading: { featureGroups: [{ title: "空组", features: [] }] },
  }));
  assert.equal(html, '<div class="design-description"></div>');
});

test("normal Feature cards use the bullet as their only marker and have no inline details", () => {
  const html = renderToStaticMarkup(React.createElement(DesignDescription, {
    reading: { featureGroups: [{ title: "目标", features: [{ summary: "功能", descriptionMarkdown: "详情" }] }] },
  }));
  assert.doesNotMatch(html, /<span class="version-change-marker[^\"]*" aria-hidden="true"><\/span>/);
  assert.match(html, /<div class="feature-card__title"[^>]*><div class="markdown-content[^\"]*"><p>功能<\/p><\/div>/);
  assert.match(html, /aria-pressed="false"/);
  assert.doesNotMatch(html, /feature-card__body|>详情/);
});

test("added and removed Features expose distinct classes for their accent strips", () => {
  const html = renderToStaticMarkup(React.createElement(DesignDescription, {
    comparisonActive: true,
    reading: { featureGroups: [{ title: "目标", features: [{ summary: "新增功能", descriptionMarkdown: "详情" }] }] },
    previousReading: { featureGroups: [{ title: "目标", features: [{ summary: "已删除功能", descriptionMarkdown: "旧详情" }] }] },
  }));
  assert.match(html, /class="feature-card has-version-change is-version-added"/);
  assert.match(html, /class="feature-card has-version-change is-version-removed"/);
});

test("an empty Aspect does not add introductory text or a placeholder card", () => {
  const html = renderToStaticMarkup(React.createElement(DesignDescription, {
    reading: { featureGroups: [] },
  }));
  assert.equal(html, '<div class="design-description"></div>');
});
