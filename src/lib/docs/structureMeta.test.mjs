import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const {
  extractStructureMeta,
  phasesToDocPhases,
} = require("./structureMeta.cjs");

const __dirname = path.dirname(fileURLToPath(import.meta.url));

test("extractStructureMeta：docs/test/ 整文件；[x]/[ ] 成功勾选", () => {
  const src = [
    "project",
    "  [ ] ClickStart → ok",
    "  [x] {{String}} → out_buf[-1]={{String}}",
    "  [ ] Tick → {{Snapshot}}",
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
  assert.equal(meta.projectPhases[0].rows[0].pass, false);
  assert.equal(meta.projectPhases[0].rows[1].pass, true);
  assert.equal(meta.projectPhases[0].rows[1].in, "{{String}}");
  assert.equal(meta.projectPhases[0].rows[2].note, "stub");
  assert.equal(meta.methodPhases["Client.start"].length, 1);
  assert.equal(meta.methodPhases["Client.start"][0].rows[0].pass, false);
  assert.equal(meta.methodPhases["Client.start"][0].rows[1].pass, true);
  const md = phasesToDocPhases(meta.projectPhases);
  assert.equal(md[0].rows[1].pass, true);
});

test("T004：从 docs/test/ 加载；out 皆可观测", () => {
  const docs = path.resolve(__dirname, "../../../../T004/docs");
  const { loadWorkspaceDocs } = require("./loadWorkspaceDocs.cjs");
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
