import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToString } from "react-dom/server";
import { ProjectDockBar } from "../../../src/Context/ProjectDockBar.tsx";

const projects = ["alpha", "beta", "gamma"];

test("ProjectDockBar: renders native select with label and options", () => {
  const html = renderToString(
    React.createElement(ProjectDockBar, { projects: projects, selected: "", loading: false, onSelect: () => {} })
  );
  assert.ok(html.includes('<select'), "must render a native <select> element");
  assert.ok(html.includes('aria-label="项目"'), "select must have accessible label");
  assert.ok(html.includes('value="alpha"'), "must render option for alpha");
  assert.ok(html.includes('value="beta"'), "must render option for beta");
  assert.ok(html.includes('value="gamma"'), "must render option for gamma");
  assert.ok(html.includes("选择项目"), "must have placeholder option");
});

test("ProjectDockBar: reflects current selected project", () => {
  const html = renderToString(
    React.createElement(ProjectDockBar, { projects: projects, selected: "beta", loading: false, onSelect: () => {} })
  );
  assert.ok(html.includes('value="beta" selected'), "beta option must be marked selected");
});

test("ProjectDockBar: shows loading status", () => {
  const html = renderToString(
    React.createElement(ProjectDockBar, { projects: projects, selected: "", loading: true, onSelect: () => {} })
  );
  assert.ok(html.includes("加载中"), "must show loading status text when loading");
  assert.ok(html.includes('role="status"'), "loading text must have role=\"status\" for polite announcement");
  assert.ok(html.includes('aria-busy="true"'), "must have aria-busy=\"true\" when loading");
});

test("ProjectDockBar: hides loading status when not loading", () => {
  const html = renderToString(
    React.createElement(ProjectDockBar, { projects: projects, selected: "", loading: false, onSelect: () => {} })
  );
  assert.ok(!html.includes("加载中"), "must not show loading text when not loading");
});

test("ProjectDockBar: shows list error", () => {
  const html = renderToString(
    React.createElement(ProjectDockBar, {
      projects: projects,
      selected: "",
      loading: false,
      listError: "项目列表读取失败",
      onSelect: () => {},
    })
  );
  assert.ok(html.includes("项目列表读取失败"), "must show list error text");
  assert.ok(html.includes('role="alert"'), "error text must have role=\"alert\" for immediate announcement");
  assert.ok(html.includes('class="project-dock-error"'), "error must use error style class");
});

test("ProjectDockBar: hides error when none", () => {
  const html = renderToString(
    React.createElement(ProjectDockBar, { projects: projects, selected: "", loading: false, onSelect: () => {} })
  );
  assert.ok(!html.includes('class="project-dock-error"'), "must not render error span when no error");
});

test("ProjectDockBar: forwards selected name to onSelect callback", () => {
  let received = null;
  const onSelect = (name) => { received = name; };
  // For hook-free function component, invoke directly to get returned element tree
  const tree = ProjectDockBar({ projects: projects, selected: "", loading: false, onSelect: onSelect });
  // children is [select, loading-or-null, error-or-null]; select is first child
  const select = tree.props.children[0];
  assert.equal(select.type, "select", "first child must be native <select>");
  // call the actual onChange prop with a synthetic event object
  select.props.onChange({ target: { value: "beta" } });
  assert.equal(received, "beta", "onSelect must receive exactly the selected project name");
});

test("ProjectDockBar: renders with empty projects list", () => {
  const html = renderToString(
    React.createElement(ProjectDockBar, { projects: [], selected: "", loading: false, onSelect: () => {} })
  );
  assert.ok(html.includes('<select'), "must render select even with empty projects");
  assert.ok(html.includes("选择项目"), "must still show placeholder option");
});

test("ProjectDockBar: container has accessible label", () => {
  const html = renderToString(
    React.createElement(ProjectDockBar, { projects: projects, selected: "", loading: false, onSelect: () => {} })
  );
  assert.ok(html.includes('role="group"'), "wrapper must have role=\"group\"");
  assert.ok(html.includes('aria-busy="false"'), "must have aria-busy=\"false\" when not loading");
});