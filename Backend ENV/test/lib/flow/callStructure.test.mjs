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
  "../../../..",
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

test("CallStructure：相同内容兄弟按遍历序号获得互异身份，前插会漂移后续身份（编译内引用，不承诺跨修改稳定）", () => {
  const makeIr = (body) => ({
    moduleEnv: { A: "E" },
    declaredInterfaces: { A: ["root()"] },
    declaredInterfaceBodies: { A: { root: body } },
  });
  const steps = (body) => {
    const cs = Flow.buildCallStructure(makeIr(body), { domain: "A", interface: "root" });
    return Flow.interfaceOps(cs, "A", "root");
  };
  const before = steps([
    { kind: "step", text: "same" },
    { kind: "step", text: "same" },
  ]);
  assert.equal(new Set(before.map((step) => step.stepId)).size, 2, "同一编译内重复内容仍须互异");
  const after = steps([
    { kind: "step", text: "same" },
    { kind: "step", text: "same" },
    { kind: "step", text: "same" },
  ]);
  assert.notEqual(after[1].stepId, before[0].stepId, "相同内容前插入会改变后续 occurrence 身份");
  assert.notEqual(after[2].stepId, before[1].stepId);
});

test("CallStructure：递归循环由声明栈拒绝并产出错误，不展开调用子实例", () => {
  const ir = {
    moduleEnv: { A: "E" },
    declaredInterfaces: { A: ["root()"] },
    declaredCallables: { A: ["root()"] },
    declaredInterfaceBodies: {
      A: {
        root: [
          { kind: "step", text: "before" },
          { kind: "call", module: "A", interface: "root", args: "" },
        ],
      },
    },
  };
  const cs = Flow.buildCallStructure(ir, { domain: "A", interface: "root" });
  const root = cs.nodes[cs.interfaceRoots["A.root"]];
  const callOps = root.ops.map((id) => cs.nodes[id]).filter((op) => op.kind === "call");
  assert.equal(callOps.length, 1);
  assert.equal(callOps[0].childCallSiteId, null, "循环路径不得展开新调用实例");
  assert.deepEqual(root.children, []);
  assert.deepEqual(cs.errors, ["循环调用：A.root → A.root"]);
});

test("CallStructure：分支臂身份由 label 与遍历序号决定（localId 无 Parser 生产路径）", () => {
  const makeIr = (arms) => ({
    moduleEnv: { A: "E" },
    declaredInterfaces: { A: ["root()"] },
    declaredInterfaceBodies: {
      A: { root: [{ kind: "alt", arms }] },
    },
  });
  const arm = (label, text) => ({ label, children: [{ kind: "step", text }] });
  const before = Flow.buildCallStructure(makeIr([arm("yes", "x"), arm("yes", "y")]), {
    domain: "A",
    interface: "root",
  });
  const root = before.nodes[before.interfaceRoots["A.root"]];
  const branch = root.ops.map((id) => before.nodes[id]).find((op) => op.kind === "branch");
  assert.ok(branch, "应产出 branch 节点");
  assert.equal(branch.children.length, 2);
  const armNodes = branch.children.map((id) => before.nodes[id]);
  assert.deepEqual(armNodes.map((n) => n.kind), ["branchArm", "branchArm"]);
  assert.notEqual(armNodes[0].id, armNodes[1].id, "同名 arm 由 occurrence 区分");
  const after = Flow.buildCallStructure(makeIr([arm("yes", "z"), arm("yes", "x"), arm("yes", "y")]), {
    domain: "A",
    interface: "root",
  });
  const afterRoot = after.nodes[after.interfaceRoots["A.root"]];
  const afterBranch = afterRoot.ops.map((id) => after.nodes[id]).find((op) => op.kind === "branch");
  assert.notEqual(afterBranch.children[1], armNodes[0].id, "同名 arm 前插入会改变后续 occurrence 身份");
  assert.notEqual(afterBranch.children[2], armNodes[1].id);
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
