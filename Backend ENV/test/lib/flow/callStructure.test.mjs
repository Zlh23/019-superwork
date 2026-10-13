import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import test from "node:test";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const Flow = require("../../../src/Compiler/flow.cjs");
const loadProjectSource = require("../../../src/ProjectDocuments/loadProjectSource.cjs").loadProjectSource;


const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../..",
);
const docsDir = path.join(root, "_docs");

test("CallStructure：项目读取入口为 Workspace.loadProject", () => {
  const source = loadProjectSource(docsDir);
  const ir = Flow.parseFlow(source);
  assert.ok(ir.hasFlow);
  assert.ok(ir.callStructure, "parse 应产出 callStructure");

  const focused = Flow.buildCallStructure(ir, {
    domain: "Workspace",
    interface: "loadProject",
  });
  const tree = Flow.callTreeSummary(focused, "Workspace", "loadProject");
  assert.ok(tree, "应有 loadProject 根");
  assert.equal(tree.interface, "loadProject");
  assert.equal(tree.domain, "Workspace");
  assert.equal(tree.children[0].domain, "ProjectDocuments");
  assert.equal(tree.children[0].interface, "readProject");
});

test("interfaceBodySteps：Workspace.loadProject 含用例步骤与跨 Domain 调用", () => {
  const source = loadProjectSource(docsDir);
  const ir = Flow.parseFlow(source);
  const steps = Flow.interfaceBodySteps(ir, "Workspace", "loadProject");
  assert.ok(steps.some((s) => s.kind === "pseudo"), "应含 $ 步");
  assert.ok(steps.some((s) => s.kind === "call" && /ProjectDocuments\.readProject/.test(s.text)));
  assert.ok(
    steps.every((s) => s.stepId && ir.callStructure.nodes[s.stepId]),
    "步骤 id 应来自 CallStructure",
  );
});

test("docs 面板：loadWorkspaceDocs 挂载 callTree", () => {
  const { loadWorkspaceDocs } = require("../../../src/ProjectDocuments/loadWorkspaceDocs.cjs");
  const { loadProjectSource } = require("../../../src/ProjectDocuments/loadProjectSource.cjs");
  const { prepareWorkspaceModel } = require("../../../src/Workspace/prepareWorkspaceModel.cjs");
  const ir = Flow.parseFlow(loadProjectSource(docsDir));
  const docs = loadWorkspaceDocs(docsDir, { ir });
  prepareWorkspaceModel(docsDir, docs, ir);
  const backend = docs.environments.find((e) => e.name === "Backend ENV");
  assert.ok(backend);
  const backendDom = backend.parts.domains.find((d) => d.name === "Workspace");
  const loadProject = backendDom.interfaces.find((i) =>
    String(i.sig || i.name || "").startsWith("loadProject"),
  );
  assert.ok(loadProject?.callTree);
  assert.equal(loadProject.callTree.interface, "loadProject");
  assert.equal(loadProject.callTree.children[0].interface, "readProject");
});

test("CallStructure：同一 Interface 的两次调用是两个独立 callSite", () => {
  const ir = {
    moduleEnv: { A: "E", B: "E" },
    declaredInterfaces: { A: ["root()"], B: ["work()"] },
    declaredInterfaceBodies: {
      A: {
        root: [
          { kind: "call", module: "B", interface: "work", args: "" },
          { kind: "call", module: "B", interface: "work", args: "" },
        ],
      },
      B: { work: [{ kind: "step", text: "do work" }] },
    },
  };
  const cs = Flow.buildCallStructure(ir, { domain: "A", interface: "root" });
  const root = cs.nodes[cs.interfaceRoots["A.root"]];
  const calls = root.ops.map((id) => cs.nodes[id]).filter((op) => op.kind === "call");

  assert.equal(calls.length, 2);
  assert.notEqual(calls[0].childCallSiteId, calls[1].childCallSiteId);
  assert.equal(cs.nodes[calls[0].childCallSiteId].interface, "work");
  assert.equal(cs.nodes[calls[1].childCallSiteId].interface, "work");
});

test("CallStructure：插入不同步骤不会改变已有步骤身份", () => {
  const makeIr = (body) => ({
    moduleEnv: { A: "E" },
    declaredInterfaces: { A: ["root()"] },
    declaredInterfaceBodies: { A: { root: body } },
  });
  const before = Flow.interfaceBodySteps(makeIr([
    { kind: "step", text: "first" },
    { kind: "step", text: "second" },
  ]), "A", "root");
  const after = Flow.interfaceBodySteps(makeIr([
    { kind: "step", text: "new independent step" },
    { kind: "step", text: "first" },
    { kind: "step", text: "second" },
  ]), "A", "root");
  assert.deepEqual(after.slice(1).map((step) => step.stepId), before.map((step) => step.stepId));
});

test("CallStructure：Event 是通信输入输出，不在接口体内冒充 Call", () => {
  const ir = {
    moduleEnv: { A: "E" },
    declaredInterfaces: { A: ["root()", "other()"] },
    declaredEventBind: { A: { Done: "other" } },
    declaredInterfaceBodies: {
      A: {
        root: [{ kind: "event", domain: "A", event: "Done", children: [] }],
        other: [{ kind: "step", text: "other work" }],
      },
    },
  };
  const cs = Flow.buildCallStructure(ir, { domain: "A", interface: "root" });
  const root = cs.nodes[cs.interfaceRoots["A.root"]];
  assert.deepEqual(root.children, []);
});

test("CallStructure：项目回程不凭空建立独立接纳 Interface", () => {
  const source = loadProjectSource(docsDir);
  const ir = Flow.parseFlow(source);
  const root = ir.callStructure.nodes[ir.callStructure.interfaceRoots["Gateway.serveProject"]];
  const cross = root.ops
    .map((id) => ir.callStructure.nodes[id])
    .find((op) => op.kind === "cross" && op.type === "ProjectSnapshot");

  assert.equal(cross.outboundEvent, "App.Out.ProjectSnapshot");
  assert.equal(cross.inboundEvent, "", "回程处理属于调用者 await 续体，不绑定独立接纳接口");
  assert.equal(Boolean(cross.childCallSiteId), false);
  assert.equal(ir.declaredEventBind.Layout["App.In.ProjectSnapshot"], undefined);
});
