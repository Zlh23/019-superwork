import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { DesignDescription } from "../../../../Frontend/src/ProjectExplorer/components/DesignDescription.tsx";

const feature = (id, title) => ({ id, title, sections: [{ title: "行为", contentMarkdown: `${title} 的详细行为。` }] });

test("Feature 列表只呈现标题，选择后由详情阅读器承载正文", () => {
  const html = renderToStaticMarkup(React.createElement(DesignDescription, {
    entities: [feature("feature-a", "功能 A"), feature("feature-b", "功能 B")],
    entityKind: "feature",
    collectionTitle: "Feature",
  }));
  assert.equal((html.match(/data-entity-type="feature"/g) || []).length, 2);
  assert.match(html, /功能 A/);
  assert.match(html, /功能 B/);
  assert.doesNotMatch(html, /详细行为|<details|<summary/);
});

test("空 Feature 列表不创建占位卡片", () => {
  const html = renderToStaticMarkup(React.createElement(DesignDescription, {
    entities: [], entityKind: "feature", collectionTitle: "Feature", showHeading: false,
  }));
  assert.doesNotMatch(html, /data-entity-type="feature"/);
  assert.doesNotMatch(html, /Feature，0 项/);
});

test("Feature 标题支持选择，但不直接显示详情正文", () => {
  const html = renderToStaticMarkup(React.createElement(DesignDescription, {
    entities: [feature("feature-a", "可选择功能")], entityKind: "feature", collectionTitle: "Feature",
  }));
  assert.match(html, /aria-pressed="false"/);
  assert.match(html, /可选择功能/);
  assert.doesNotMatch(html, /可选择功能 的详细行为/);
});

test("Data 和 Feature 集合可分别渲染，不依赖旧 Aspect 分组结构", () => {
  const html = renderToStaticMarkup(React.createElement(DesignDescription, {
    entities: [feature("feature-a", "当前 Feature")], entityKind: "feature", collectionTitle: "Feature", showHeading: false,
  }));
  assert.match(html, /data-entity-type-section="Feature"/);
  assert.doesNotMatch(html, /Aspect|暂无/);
});
