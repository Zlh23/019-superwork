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

test("T004：从 docs/test/ 加载；out 皆可观测", () => {
  const docs = path.resolve(__dirname, "../../../../../T004/docs");
  const { loadWorkspaceDocs } = require("../../../src/ProjectDocuments/loadWorkspaceDocs.cjs");
  const { projectDoc, environments } = loadWorkspaceDocs(docs);
  assert.match(projectDoc.testPath || "", /docs\/test\/__Project/);
  assert.ok(projectDoc.phases[0].rows.length >= 1);
  assert.equal(typeof projectDoc.phases[0].rows[0].pass, "boolean");
  for (const env of environments) {
    assert.match(env.testPath || "", /docs\/test\//);
  }
  const phases = [
    ...projectDoc.phases,
    ...environments.flatMap((e) => [
      ...e.parts.phases,
      ...e.parts.domains.flatMap((d) =>
        d.interfaces.flatMap((i) => i.phases),
      ),
    ]),
  ];
  for (const p of phases) {
    for (const r of p.rows || p.aiRows || []) {
      assert.notEqual(
        (r.out || "").trim(),
        "None",
        `${p.title || "tests"} out 不可为裸 None：in=${r.in} note=${r.note}`,
      );
    }
  }
});
