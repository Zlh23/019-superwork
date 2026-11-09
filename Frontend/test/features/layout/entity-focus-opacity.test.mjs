import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { JSDOM } from "jsdom";
import { DomainPanel } from "../../../../Frontend/src/ProjectExplorer/components/EnvironmentPanel.tsx";
import { WorkspaceLayoutProvider } from "../../../../Frontend/src/WorkspaceLayout/workspace/WorkspaceLayout.tsx";
import { superworkTest } from "../../testKit.mjs";

function projectExplorerTest(title, fn) {
  return superworkTest({
    testId: `test/features/layout/entity-focus-opacity.test.mjs#${title}`,
    targetIds: ["project-explorer"],
    requiresReview: false,
    expectedOutput: "只有当前类别中未选中的实体变淡；其他类别保持正常显示，跨类别重复 ID 不造成误选。",
  }, import.meta.url, title, fn);
}

const environment = {
  id: "core", name: "Core", file: "environments/core.json", introduction: "Core",
  domains: [{
    id: "sample-domain", environmentId: "core", name: "Sample", intro: "Sample domain.", sourceInventory: [],
    data: [
      { id: "shared", title: "Data A", subtitle: "DataA", fields: [], descriptionMarkdown: "" },
      { id: "data-b", title: "Data B", subtitle: "DataB", fields: [], descriptionMarkdown: "" },
    ],
    features: [
      { id: "shared", title: "Feature A", sections: [] },
      { id: "feature-b", title: "Feature B", sections: [] },
    ],
    interfaces: [
      { id: "shared", title: "Interface A", subtitle: "interfaceA", descriptionMarkdown: "", scope: "internal" },
      { id: "interface-b", title: "Interface B", subtitle: "interfaceB", descriptionMarkdown: "", scope: "internal" },
    ],
  }],
};

const projectGraph = {
  environments: [{ id: "core", name: "Core" }], externalEnvironments: [],
  domains: [{ id: "sample-domain", environmentId: "core", name: "Sample", accent: "#28a9a0" }],
  interfaces: [], callbackRelations: [], communications: [], domainRelations: [],
};

function renderDomainPanel(selectedEntity, openFeatures = [selectedEntity.featureId], interfaceId = "") {
  const props = {
    projectGraph,
    environments: [environment],
    view: { activeName: "Core", sectionId: "Sample", interfaceId },
    openFeatures,
    selectedEntity,
    onDocsFocus: () => {},
  };
  const markup = renderToStaticMarkup(React.createElement(WorkspaceLayoutProvider, null,
    React.createElement(React.Fragment, null,
      React.createElement(DomainPanel, props),
      React.createElement(DomainPanel, { ...props, part: "interfaces" }),
    ),
  ));
  return new JSDOM(`<main>${markup}</main>`).window.document;
}

function cards(document, kind) {
  return [...document.querySelectorAll(`.domain-${kind}-pane .feature-card`)];
}

projectExplorerTest("选中 Feature 只淡化同类其他项，Data 和 Interface 保持原样", () => {
  const document = renderDomainPanel({ domainId: "sample-domain", entityType: "Feature", featureId: "shared" });
  const [featureA, featureB] = cards(document, "features");
  const [dataA, dataB] = cards(document, "data");
  const interfaces = [...document.querySelectorAll(".interface-feature-pane .feature-card")];

  assert.equal(featureA.getAttribute("data-selected"), "true");
  assert.equal(featureA.hasAttribute("data-focus-muted"), false);
  assert.equal(featureB.getAttribute("data-focus-muted"), "1");
  assert.deepEqual([dataA, dataB, ...interfaces].map(card => card.hasAttribute("data-focus-muted")), [false, false, false, false]);
  assert.equal(dataA.getAttribute("data-selected"), "false");
  assert.equal(interfaces[0].getAttribute("data-selected"), "false");
});

projectExplorerTest("选中 Data 只淡化同类其他项，Feature 和 Interface 保持原样", () => {
  const document = renderDomainPanel({ domainId: "sample-domain", entityType: "Data", featureId: "shared" });
  const [dataA, dataB] = cards(document, "data");
  const features = cards(document, "features");
  const interfaces = [...document.querySelectorAll(".interface-feature-pane .feature-card")];

  assert.equal(dataA.getAttribute("data-selected"), "true");
  assert.equal(dataA.hasAttribute("data-focus-muted"), false);
  assert.equal(dataB.getAttribute("data-focus-muted"), "1");
  assert.deepEqual([...features, ...interfaces].map(card => card.hasAttribute("data-focus-muted")), [false, false, false, false]);
  assert.equal(features[0].getAttribute("data-selected"), "false");
  assert.equal(interfaces[0].getAttribute("data-selected"), "false");
});

projectExplorerTest("选中 Interface 不会误选或淡化同 ID 的 Data 与 Feature", () => {
  const document = renderDomainPanel({ domainId: "sample-domain", entityType: "Interface", featureId: "shared" }, ["shared"], "shared");
  const data = cards(document, "data");
  const features = cards(document, "features");
  const interfaces = [...document.querySelectorAll(".interface-feature-pane .feature-card")];

  assert.deepEqual([...data, ...features].map(card => card.getAttribute("data-selected")), ["false", "false", "false", "false"]);
  assert.deepEqual([...data, ...features].map(card => card.hasAttribute("data-focus-muted")), [false, false, false, false]);
  assert.equal(interfaces[0].getAttribute("data-selected"), "true");
});

projectExplorerTest("URL 焦点 ID 同时命中多个类别时不跨类误选", () => {
  const document = renderDomainPanel(null, ["shared"]);
  const allCards = [
    ...cards(document, "data"),
    ...cards(document, "features"),
    ...document.querySelectorAll(".interface-feature-pane .feature-card"),
  ];

  assert.deepEqual(allCards.map(card => card.getAttribute("data-selected")), ["false", "false", "false", "false", "false", "false"]);
  assert.deepEqual(allCards.map(card => card.hasAttribute("data-focus-muted")), [false, false, false, false, false, false]);
});
