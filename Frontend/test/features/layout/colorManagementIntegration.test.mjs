import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { JSDOM } from "jsdom";
import { DomainPanel } from "../../../../Frontend/src/ProjectExplorer/components/EnvironmentPanel.tsx";
import { WorkspaceLayoutProvider } from "../../../../Frontend/src/WorkspaceLayout/workspace/WorkspaceLayout.tsx";

test("Domain panel applies its assigned Domain color to the selected Domain content", () => {
  const environment = {
    id: "ui", name: "UI Environment", file: "environments/ui.json", introduction: "UI",
    domains: [{
      id: "documents", environmentId: "ui", name: "Documents", intro: "Document reading.",
      sourceInventory: [], data: [], interfaces: [],
      features: [{ id: "read-source", title: "Read source", sections: [
        { title: "Behavior", contentMarkdown: "Loads a selected source file." },
        { title: "Failure", contentMarkdown: "Shows source load errors." },
      ] }],
    }],
  };
  const projectGraph = {
    environments: [{ id: "ui", name: "UI Environment" }], externalEnvironments: [],
    domains: [{ id: "documents", environmentId: "ui", name: "Documents", accent: "#28a9a0" }],
    interfaces: [], callbackRelations: [], communications: [], domainRelations: [],
  };
  const markup = renderToStaticMarkup(React.createElement(WorkspaceLayoutProvider, null, React.createElement(DomainPanel, {
    projectGraph,
    environments: [environment],
    view: { activeName: "UI Environment", sectionId: "Documents", interfaceId: "" },
    onDocsFocus: () => {},
  })));
  const document = new JSDOM(`<main>${markup}</main>`).window.document;
  assert.match(document.querySelector(".domain-content-body").getAttribute("style"), /--domain-accent:#28a9a0/);
  assert.equal(document.querySelector('[data-entity-type="Domain"]')?.getAttribute("data-domain"), "Documents");
  assert.equal(document.querySelector('[data-entity-type="feature"] .feature-card__title')?.textContent.trim(), "Read source");
});
