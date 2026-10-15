import test from "node:test";
import assert from "node:assert/strict";
import { interfaceSelectionFromFocus, resolveAnnotationNavigation } from "../../../src/Context/model.ts";

const expanded = {
  envName: "UI ENV",
  domain: "Layout",
  interface: "renderDocs()",
};

test("唯一 Focus 只有到达 Interface 层时才投影图展开", () => {
  assert.deepEqual(interfaceSelectionFromFocus({
    envName: "UI ENV",
    domain: "Layout",
    internalFile: "__document__:workbench",
    interface: "renderDocs()",
    rev: 1,
  }), expanded);

  assert.deepEqual(interfaceSelectionFromFocus({
    envName: "UI ENV",
    domain: "Diagram",
    rev: 2,
  }), null);

  assert.deepEqual(interfaceSelectionFromFocus({
    envName: "UI ENV",
    domain: "Layout",
    internalFile: "__document__:workbench",
    rev: 3,
  }), null);
});

const project = {
  ir: {
    tabGroups: [{
      stage: "Plan",
      tabs: [{ id: "plan-entry", label: "renderDocs()", anchorDomain: "Layout" }],
    }],
  },
  environments: [{
    name: "UI ENV",
    parts: {
      domains: [{
        name: "Layout",
        interfaces: [{ sig: "renderDocs()", steps: [{ sourceFile: "UI ENV/Layout/docs-surface.ts" }] }],
        documents: [{
          id: "docs-surface",
          title: "文档阅读界面",
          path: "Layout/docs-surface.md",
          implementedInterfaces: ["renderDocs()"],
        }],
      }],
    },
  }],
};

test("批注源码路径精确映射到 Interface 所属 Stage/tab", () => {
  assert.deepEqual(resolveAnnotationNavigation(project, {
    project: "010-my-ai-workspace",
    sourceRevision: "revision-1",
    sourceFile: "UI ENV/Layout/docs-surface.ts",
    annotationKey: "annotation-1",
  }), {
    stage: "Plan",
    stageTabId: "plan-entry",
    focus: {
      envName: "UI ENV",
      domain: "Layout",
      internalFile: "__document__:docs-surface",
      interface: "renderDocs()",
    },
  });
});

test("批注导航拒绝非精确源码路径别名", () => {
  const navigation = resolveAnnotationNavigation(project, {
    project: "010-my-ai-workspace",
    sourceRevision: "revision-1",
    sourceFile: "UI/Layout/docs-surface.ts",
    annotationKey: "annotation-1",
  });
  assert.equal(navigation.focus, null, "源码路径必须精确匹配，不对 UI 环境别名做猜测");
});

test("旧批注目标不再根据 Domain 名称生成导航", () => {
  const legacyProject = { environments: [{ name: "UI ENV", parts: { domains: [
    { name: "Review", interfaces: [], documents: [] },
    { name: "Annotations", interfaces: [], documents: [] },
  ] } }], ir: { tabGroups: [] } };
  const legacyTarget = { envName: "UI ENV", domain: "Annotations" };
  assert.deepEqual(resolveAnnotationNavigation(legacyProject, legacyTarget), { focus: null });
});
