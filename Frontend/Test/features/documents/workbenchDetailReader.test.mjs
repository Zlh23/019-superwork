import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { JSDOM } from "jsdom";
import { DocumentWorkbench } from "../../../../Frontend/src/WorkspaceLayout/components/DocumentWorkbench.tsx";
import { parseInterfaceContractMarkdown } from "../../../../Backend/src/ProjectData/interfaceContract.ts";
import { focusToken } from "../../../../Frontend/src/WorkspaceLayout/navigation/focusModel.ts";

const projectName = "sample";
const layoutStyles = readFileSync(new URL("../../../../Frontend/src/WorkspaceLayout/layout.css", import.meta.url), "utf8");
const documentStyles = readFileSync(new URL("../../../../Frontend/src/ProjectExplorer/documents.css", import.meta.url), "utf8");

function makeSnapshot() {
  const domainId = "workspace-domain";
  const environmentId = "workspace-environment";
  const feature = { id: "feature-a", title: "项目选择行为", prototype: "## 独立验证\n用最小输入验证行为。", prototypeDirectory: ".prototype/workspace-domain/feature-a", prototypeDirectoryExists: false, sections: [
    { title: "行为", contentMarkdown: "选择项目后加载完整快照。" },
    { title: "失败处理", contentMarkdown: "失败时保留可重试入口。" },
  ] };
  const descriptionMarkdown = "## 描述\n读取指定项目的完整快照。\n\n## 输入\nname: string\n\n## 输出\nProjectSnapshot\n\n## 输入示例\n```json\n{\"name\":\"sample\"}\n```\n\n## 输出示例\n```json\n{\"project\":{}}\n```";
  const iface = { id: "read-project", title: "读取项目", subtitle: "GET /api/project", descriptionMarkdown, parsedContract: parseInterfaceContractMarkdown(descriptionMarkdown), scope: "internal" };
  return {
    project: {
      id: projectName,
      name: "Sample Project",
      purposeMarkdown: "A sample workbench.",
      startupInstructionsMarkdown: "npm run dev",
      projectGraph: {
        environments: [{ id: environmentId, name: "Sample Environment" }],
        externalEnvironments: [{ id: "agent", name: "Agent" }],
        domains: [{ id: domainId, environmentId, name: "Workspace", accent: "#28a9a0" }],
        interfaces: [{ interfaceId: iface.id, definitionDomainId: domainId, callers: [{ externalEnvironmentId: "agent" }], title: iface.title, name: iface.subtitle }],
        callbackRelations: [], communications: [], domainRelations: [],
      },
    },
    environments: [{
      id: environmentId,
      name: "Sample Environment",
      file: "environments/sample-environment.json",
      introduction: "Environment 简介。",
      domains: [{
        id: domainId,
        environmentId,
        name: "Workspace",
        intro: "Domain 简介。",
        sourceInventory: [{ path: "Sample Environment/src/Workspace/index.ts", lineCount: 8 }],
        data: [],
        features: [feature],
        interfaces: [iface],
      }],
    }],
    rootErrors: [],
    rootWarnings: [],
  };
}

async function mountWorkbench(t, query = "") {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: `http://localhost/?project=sample${query}` });
  const style = dom.window.document.createElement("style");
  style.textContent = `${layoutStyles}\n${documentStyles}`;
  dom.window.document.head.append(style);
  const eventSources = [];
  class TestEventSource {
    constructor(url) { this.url = String(url); this.listeners = new Map(); eventSources.push(this); }
    addEventListener(type, listener) { this.listeners.set(type, listener); }
    close() {}
  }
  const names = ["window", "document", "localStorage", "fetch", "Element", "HTMLElement", "MutationObserver", "ResizeObserver", "Event", "CustomEvent", "EventSource", "getComputedStyle", "requestAnimationFrame", "cancelAnimationFrame", "IS_REACT_ACT_ENVIRONMENT"];
  const saved = Object.fromEntries(names.map(name => [name, globalThis[name]]));
  Object.assign(globalThis, {
    window: dom.window,
    document: dom.window.document,
    localStorage: dom.window.localStorage,
    Element: dom.window.Element,
    HTMLElement: dom.window.HTMLElement,
    MutationObserver: dom.window.MutationObserver,
    ResizeObserver: class { observe() {} unobserve() {} disconnect() {} },
    Event: dom.window.Event,
    CustomEvent: dom.window.CustomEvent,
    EventSource: TestEventSource,
    getComputedStyle: dom.window.getComputedStyle.bind(dom.window),
    requestAnimationFrame: callback => setTimeout(() => callback(0), 0),
    cancelAnimationFrame: clearTimeout,
    IS_REACT_ACT_ENVIRONMENT: true,
  });
  globalThis.fetch = async input => {
    const url = new URL(String(input), "http://localhost/");
    if (url.pathname === "/api/project") return Response.json(makeSnapshot());
    if (url.pathname === "/api/projects") return Response.json({ projects: [{ id: projectName, name: "Sample Project" }] });
    if (url.pathname === "/api/roadmap" && url.searchParams.has("versions")) return Response.json({ versions: [] });
    if (url.pathname === "/api/roadmap" && url.searchParams.has("tag")) return Response.json({ tag: url.searchParams.get("tag"), commit: "", launchPlan: null, hasSnapshot: false, hasLaunchPlan: false });
    if (url.pathname === "/api/roadmap") return Response.json({
      projectKey: projectName,
      path: ".Superwork/roadmap.json",
      document: { schemaVersion: 6, roadmap: { milestones: [] }, launchPlans: { current: { summary: "测试计划", overview: "", milestoneIds: [], tasks: [] } } },
    });
    if (url.pathname === "/api/test-runs") return Response.json({ runs: [] });
    return Response.json({ error: "Not found" }, { status: 404 });
  };
  const root = createRoot(dom.window.document.getElementById("root"));
  const flush = () => new Promise(resolve => setTimeout(resolve, 0));
  t.after(async () => {
    await act(() => root.unmount());
    dom.window.close();
    Object.assign(globalThis, saved);
  });
  await act(async () => { root.render(React.createElement(DocumentWorkbench, { initialProjects: [{ id: projectName, name: "Sample Project" }] })); await flush(); await flush(); });
  return { dom, flush, eventSources };
}

test("Selecting a Feature renders its structured details in the reader", async t => {
  const { dom, flush } = await mountWorkbench(t);
  const feature = [...dom.window.document.querySelectorAll(".feature-card")].find(card => card.textContent.includes("项目选择行为"));
  assert.ok(feature, "Feature card is rendered from the Environment snapshot");
  await act(async () => { feature.querySelector(".feature-card__title").click(); await flush(); });
  assert.match(dom.window.document.querySelector(".feature-details")?.textContent || "", /行为/);
  assert.match(dom.window.document.querySelector(".feature-details")?.textContent || "", /失败处理/);
  assert.match(dom.window.document.querySelector(".feature-details")?.textContent || "", /保留可重试入口/);
});

test("A focused Interface opens its shared detail reader", async t => {
  const focus = focusToken("f", JSON.stringify(["Sample Environment", "Workspace", "read-project"]));
  const { dom } = await mountWorkbench(t, `&focus=${focus}`);
  assert.match(dom.window.document.querySelector(".interface-feature-details")?.textContent || "", /读取指定项目的完整快照/);
  assert.match(dom.window.document.querySelector(".interface-feature-details")?.textContent || "", /ProjectSnapshot/);
});

test("Reader mode toggles between details and selected source", async t => {
  const { dom, flush } = await mountWorkbench(t);
  await act(async () => { dom.window.document.querySelector("#workbench-reading-tab-source").click(); await flush(); });
  assert.equal(new URL(dom.window.location.href).searchParams.get("reader"), "source");
  await act(async () => { dom.window.document.querySelector("#workbench-reading-tab-details").click(); await flush(); });
  assert.equal(new URL(dom.window.location.href).searchParams.get("reader"), "details");
});

test("Feature prototype has its own reader tab and keeps the selected Feature", async t => {
  const { dom, flush } = await mountWorkbench(t);
  const feature = [...dom.window.document.querySelectorAll(".feature-card")].find(card => card.textContent.includes("项目选择行为"));
  await act(async () => { feature.querySelector(".feature-card__title").click(); await flush(); });
  const prototypeTab = dom.window.document.querySelector("#workbench-reading-tab-prototype");
  assert.ok(prototypeTab);
  assert.equal(dom.window.document.querySelector(".feature-details")?.textContent.includes("原型制作说明") || false, false);
  await act(async () => { prototypeTab.click(); await flush(); });
  assert.equal(new URL(dom.window.location.href).searchParams.get("reader"), "prototype");
  assert.equal(prototypeTab.getAttribute("aria-selected"), "true");
  assert.match(dom.window.document.querySelector(".feature-prototype-panel")?.textContent || "", /独立验证/u);
  assert.match(dom.window.document.querySelector(".feature-prototype-panel")?.textContent || "", /尚未创建/u);
  assert.match(dom.window.document.querySelector(".feature-card__title")?.textContent || "", /项目选择行为/u);
});

test("Roadmap and document reader remain mounted in resizable stacked panes", async t => {
  const { dom, flush } = await mountWorkbench(t);
  const document = dom.window.document;
  const content = document.querySelector(".workbench-primary-pane__content");
  assert.ok(content);
  const roadmap = document.querySelector(".workbench-roadmap-pane");
  const reader = document.querySelector(".workbench-reader-pane");
  assert.ok(roadmap, "the roadmap is mounted in the upper region");
  assert.ok(reader, "the document reader is mounted in the lower region");
  assert.ok(roadmap.compareDocumentPosition(reader) & dom.window.Node.DOCUMENT_POSITION_FOLLOWING, "the document reader follows the roadmap in DOM order");
  assert.equal(document.querySelector("#workbench-right-tab-roadmap"), null, "the old outer roadmap tab is removed");
  assert.equal(document.querySelector("#workbench-right-tab-reader"), null, "the old outer reader tab is removed");
  assert.match(content.style.gridTemplateRows, /minmax\(0,0\.56fr\) 8px minmax\(0,0\.44fr\)/);
  const divider = [...content.querySelectorAll('[role="separator"]')].find(item => item.getAttribute("aria-label") === "调整项目里程与文档阅读器区域");
  assert.ok(divider, "the stacked regions have an accessible resize divider");
  assert.equal(divider.getAttribute("aria-orientation"), "horizontal");
  const feature = [...document.querySelectorAll(".feature-card")].find(card => card.textContent.includes("项目选择行为"));
  assert.ok(feature);
  await act(async () => { feature.querySelector(".feature-card__title").click(); await flush(); });

  assert.equal(dom.window.getComputedStyle(content).display, "grid");
  assert.equal(dom.window.getComputedStyle(reader).flexGrow, "1", "the reader grows into the parent's available width");
  assert.equal(dom.window.getComputedStyle(reader).flexBasis, "0px", "the reader does not size its parent from intrinsic content width");
  assert.equal(dom.window.getComputedStyle(reader).width, "100%", "the reader root explicitly fills the content pane width");
  assert.equal(dom.window.getComputedStyle(reader).minHeight, "0px", "the reader can shrink within the stacked pane");
  assert.equal(dom.window.getComputedStyle(reader).minWidth, "0px");
  assert.equal(dom.window.getComputedStyle(roadmap).minHeight, "0px");
  assert.equal(dom.window.getComputedStyle(roadmap).display, "flex");
  assert.equal(dom.window.getComputedStyle(document.querySelector(".workbench-interface-reading")).flexGrow, "1");
  assert.equal(dom.window.getComputedStyle(document.querySelector(".workbench-reading-panel")).flexGrow, "1");

  const detailScroller = document.querySelector(".feature-details");
  assert.ok(detailScroller, "the default details mode renders its scrollable root");
  assert.match(layoutStyles, /\.feature-details\s*\{[^}]*overflow:auto/s, "details mode keeps scrolling inside the detail root");
  await act(async () => { document.querySelector("#workbench-reading-tab-source").click(); await flush(); });
  assert.equal(document.querySelector("#workbench-reading-tab-source").getAttribute("aria-selected"), "true");
  assert.equal(document.querySelector(".workbench-reader-pane"), reader, "reader mode changes do not unmount either region");
  assert.equal(dom.window.getComputedStyle(reader).flexGrow, "1");
  assert.equal(dom.window.getComputedStyle(reader).width, "100%");
  assert.equal(dom.window.getComputedStyle(document.querySelector(".workbench-reading-panel")).flexGrow, "1");
  assert.match(documentStyles, /\.source-reader-body\s*\{[^}]*overflow-y:auto/s, "source mode keeps vertical scrolling inside its source body");
});

test("Project events connect using the selected directory identifier", async t => {
  const { eventSources } = await mountWorkbench(t);
  assert.equal(eventSources.length, 2);
  assert.ok(eventSources.some(source => /\/api\/project\/events\?name=sample/.test(source.url)));
  assert.ok(eventSources.some(source => /\/api\/project\/events\?catalog=1/.test(source.url)));
});
