import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { parseFlow } = require("../../../../src/Compiler/flow/internal/parse.cjs");
const {
  resolveCrossCall,
  resolveCrossTarget,
} = require("../../../../src/Compiler/flow/internal/resolve.cjs");
const { typeKey } = require("../../../../src/Compiler/flow/internal/shared.cjs");
const loadProjectSource = require("../../../../src/ProjectDocuments/loadProjectSource.cjs").loadProjectSource;
const WORKSPACE_DOCS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../../_docs");

function crossesOf(ir, domain) {
  const out = [];
  const visit = (nodes) => {
    for (const n of nodes || []) {
      if (!n || typeof n !== "object") continue;
      if (n.kind === "cross") out.push(n);
      for (const arm of n.arms || []) visit(arm.children);
      visit(n.children);
    }
  };
  for (const kids of Object.values(ir.declaredInterfaceBodies[domain] || {})) visit(kids);
  return out;
}

test("C-06：真实 workspace 的 UI Context.updateWorkspace cross 命中 Gateway.serveProject", () => {
  const ir = parseFlow(loadProjectSource(WORKSPACE_DOCS));
  const cross = crossesOf(ir, "Context").find((c) => typeKey(c.args) === "ProjectRequest");
  assert.ok(cross, "应存在 App.In.ProjectRequest cross");
  // 修正后 resolveCrossCall 按实际声明归属解析到 Gateway（旧实现锚定 port face Workspace 会漏掉）。
  const hit = resolveCrossCall(ir, "Context", cross);
  assert.ok(hit, "应命中实际接收 Domain/Interface");
  assert.equal(hit.domain, "Gateway");
  assert.equal(hit.interface, "serveProject");
  assert.equal(hit.envName, "Backend ENV");
  assert.equal(hit.event, "App.In.ProjectRequest");
  // 诊断通道无错误（唯一有效订阅）。
  assert.deepEqual(resolveCrossTarget(ir, "Context", cross), []);
  // callStructure.cjs（C-01）源码保持不变：本卡只改 resolveCrossCall 查找语义，不改其消费者。
  const { execFileSync } = require("node:child_process");
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../../");
  const diff = execFileSync("git", ["diff", "--name-only", "--", "Backend ENV/src/Compiler/flow/internal/callStructure.cjs"], { cwd: repoRoot, encoding: "utf8" }).trim();
  assert.equal(diff, "", "callStructure.cjs 不应被本卡修改");
});

test("C-06：真实 workspace 全部 cross 在新策略下无诊断（0 或唯一有效订阅）", () => {
  const ir = parseFlow(loadProjectSource(WORKSPACE_DOCS));
  const domains = ["DesignReview", "Gateway", "Context", "Diagram", "Annotations", "Agent"];
  let total = 0;
  for (const domain of domains) {
    for (const c of crossesOf(ir, domain)) {
      total += 1;
      assert.deepEqual(resolveCrossTarget(ir, domain, c), [], `${domain} ${c.portName} ${c.args}`);
    }
  }
  assert.equal(total, 10, "现有 workspace 的 cross 节点数量应与当前已声明 Domain 流程一致");
});

test("C-06：resolveCrossCall 命中形状保持兼容（成功=同结构对象，失败=null）", () => {
  const ir = parseFlow(loadProjectSource(WORKSPACE_DOCS));
  const hit = resolveCrossCall(ir, "Context", crossesOf(ir, "Context").find((c) => typeKey(c.args) === "ProjectRequest"));
  // 成功命中仍是同一结构对象：domain/interface/envName/event 四字段。
  assert.deepEqual(Object.keys(hit).sort(), ["domain", "envName", "event", "interface"]);
  assert.equal(hit.domain, "Gateway");
  // 无订阅的 outbound-only cross 仍返回 null（Gateway.serveProject 回程 App.In.ProjectSnapshot 无 UI 订阅）。
  const outbound = crossesOf(ir, "Gateway").find((c) => typeKey(c.args) === "ProjectSnapshot");
  assert.ok(outbound, "应存在 outbound-only cross");
  assert.equal(resolveCrossCall(ir, "Gateway", outbound), null);
});

test("C-06：显式目标同一 Environment 内两个 Domain 订阅相同 Type 时歧义报错", () => {
  // 显式 => EnvB，但 EnvB 内两个 Domain 都订阅 App.In.Payload —— 目标内部歧义，必须报错。
  const ir = parseFlow("```controlled-flow\ndeclare bridge App\n  out plain({{Payload}})\ndeclare environment EnvA\n  import bridge App\n  domain A\n    send()\n      App.out Payload => EnvB\ndeclare environment EnvB\n  import bridge App\n  domain B\n    event App.In.Payload -> recvB()\n    recvB()\n      $ h\n  domain B2\n    event App.In.Payload -> recvB2()\n    recvB2()\n      $ h\nproject: reset\nbridge App EnvA to EnvB\nstage Main\n  in A.send()\n```");
  const cross = crossesOf(ir, "A")[0];
  assert.ok(cross.toEnv, "显式目标");
  assert.match(resolveCrossTarget(ir, "A", cross).join("\n"), /显式目标接收端歧义/);
});

test("C-06：隐式无订阅为合法 outbound-only，不产生诊断", () => {
  const ir = parseFlow("```controlled-flow\ndeclare bridge App\n  out plain({{Payload}})\ndeclare environment EnvA\n  import bridge App\n  domain A\n    send()\n      App.out Payload\ndeclare environment EnvB\n  import bridge App\n  domain B\n    run()\n      $ h\nproject: reset\nbridge App EnvA to EnvB\nstage Main\n  in A.send()\n```");
  const cross = crossesOf(ir, "A")[0];
  assert.deepEqual(resolveCrossTarget(ir, "A", cross), []);
});

test("C-06：源 port 未声明通过诊断通道报告", () => {
  const ir = parseFlow("```controlled-flow\ndeclare bridge App\n  out plain({{Payload}})\ndeclare environment EnvA\n  domain A\n    send()\n      App.out Payload\ndeclare environment EnvB\n  import bridge App\n  domain B\n    event App.In.Payload -> recv()\n    recv()\n      $ h\nproject: reset\nbridge App EnvA to EnvB\nstage Main\n  in A.send()\n```");
  const cross = crossesOf(ir, "A")[0];
  assert.match(resolveCrossTarget(ir, "A", cross).join("\n"), /源 Bridge\/port 未声明/);
});

test("C-06：import 不存在的 Bridge 后从它发 cross 报源 Bridge/port 未声明", () => {
  // EnvA import bridge Missing，但没有 declare bridge Missing；import 会把名字自动写入
  // env.ports，因此仅凭 env.ports 判定会漏报。必须经错误通道报“源 Bridge/port 未声明”。
  const ir = parseFlow("```controlled-flow\ndeclare environment EnvA\n  import bridge Missing\n  domain A\n    send()\n      Missing.out Payload\ndeclare environment EnvB\n  import bridge Missing\n  domain B\n    event Missing.In.Payload -> recv()\n    recv()\n      $ h\nproject: reset\nbridge Missing EnvA to EnvB\nstage Main\n  in A.send()\n```");
  assert.deepEqual((ir.bridges || []).map((b) => b.name), [], "Missing 未被 declare bridge");
  const cross = crossesOf(ir, "A")[0];
  assert.match(resolveCrossTarget(ir, "A", cross).join("\n"), /源 Bridge\/port 未声明/);
});
