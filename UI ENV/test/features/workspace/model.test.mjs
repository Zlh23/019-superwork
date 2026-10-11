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
        interfaces: [{ sig: "renderDocs()" }],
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

test("批注导航把短内部文件 id 规范化，并补齐 Interface 所属 Stage/tab", () => {
  assert.deepEqual(resolveAnnotationNavigation(project, {
    envName: "UI ENV",
    domain: "Layout",
    internalFile: "docs-surface",
    interface: "renderDocs",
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

test("批注导航把 UI 别名解析为真实 UI ENV 身份", () => {
  const navigation = resolveAnnotationNavigation(project, {
    envName: "UI",
    domain: "Layout",
    internalFile: "docs-surface.md",
    interface: "renderDocs",
  });
  assert.equal(navigation.focus?.envName, "UI ENV");
  assert.equal(navigation.focus?.internalFile, "__document__:docs-surface");
  assert.equal(navigation.focus?.interface, "renderDocs()");
});

test("旧批注目标仅在旧 UI Domain 不存在时迁移，其他项目保留同名 Domain",()=>{
 const review={environments:[{name:"UI ENV",parts:{domains:[{name:"Review",interfaces:[],documents:[]}]}}],ir:{tabGroups:[]}};
 assert.equal(resolveAnnotationNavigation(review,{envName:"UI ENV",domain:"Annotation"}).focus.domain,"Review");
 review.environments[0].parts.domains.push({name:"Annotation",interfaces:[],documents:[]});
 assert.equal(resolveAnnotationNavigation(review,{envName:"UI ENV",domain:"Annotation"}).focus.domain,"Annotation");
});
