import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const {
  extractStructureMeta,
  phasesToDocPhases,
} = require("../../../src/ProjectDocuments/structureMeta.cjs");

const __dirname = path.dirname(fileURLToPath(import.meta.url));

test("extractStructureMeta：_docs/test/ 整文件；[x]/[ ]/[!] 三态", () => {
  const src = [
    "project",
    "  [ ] 未测标题",
    "    in: ClickStart",
    "    out: ok",
    "    note: 说明甲",
    "  [x] {{String}} → out_buf[-1]={{String}}",
    "  [!] Tick → {{Snapshot}}",
    "  note: stub",
    "environment X",
    "  domain Client",
    "    start()",
    "      [ ] None → next=FrontNet.connect",
    "      [x] None → FrontNet.connect.calls=1",
  ].join("\n");
  const meta = extractStructureMeta(src);
  assert.equal(meta.projectPhases.length, 1);
  assert.equal(meta.projectPhases[0].rows.length, 3);
  assert.equal(meta.projectPhases[0].rows[0].status, "pending");
  assert.equal(meta.projectPhases[0].rows[0].title, "未测标题");
  assert.equal(meta.projectPhases[0].rows[0].in, "ClickStart");
  assert.equal(meta.projectPhases[0].rows[0].note, "说明甲");
  assert.equal(meta.projectPhases[0].rows[1].status, "pass");
  assert.equal(meta.projectPhases[0].rows[1].pass, true);
  assert.equal(meta.projectPhases[0].rows[1].in, "{{String}}");
  assert.equal(meta.projectPhases[0].rows[2].status, "fail");
  assert.equal(meta.projectPhases[0].rows[2].pass, false);
  assert.equal(meta.projectPhases[0].rows[2].note, "stub");
  assert.equal(meta.interfacePhases["Client.start"].length, 1);
  assert.equal(meta.interfacePhases["Client.start"][0].rows[0].pass, false);
  assert.equal(meta.interfacePhases["Client.start"][0].rows[1].pass, true);
  const md = phasesToDocPhases(meta.projectPhases);
  assert.equal(md[0].rows[1].pass, true);
  assert.equal(md[0].rows[2].status, "fail");
});

test("extractStructureMeta：标题状态不被后续 in/out 字段覆盖", () => {
  const meta = extractStructureMeta(`project
  [x] 解析 stage
    in: Backend.loadProject
    out: UI.renderWorkspace
    note: 已真实执行
`);
  const row = meta.projectPhases[0].rows[0];
  assert.equal(row.status, "pass");
  assert.equal(row.pass, true);
  assert.equal(row.in, "Backend.loadProject");
  assert.equal(row.out, "UI.renderWorkspace");
});
