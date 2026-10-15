import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const {
  SOURCE_RANGE,
  createSequenceRecorder,
  projectSequenceModel,
} = require("../../../src/Compiler/flow/internal/sequenceModel.cjs");
const { projectSourceAnnotations } = require("../../../src/Compiler/flow/internal/sourceAnnotationProjection.cjs");
const { parseFlow } = require("../../../src/Compiler/flow/internal/parse.cjs");
const { emitGraph } = require("../../../src/Compiler/flow/internal/index.cjs");

const bytes = (text) => Buffer.byteLength(text, "utf8");

/** 行 sidecar 读取（仅 Compiler 内部可见）。 */
function sidecarOf(row) {
  return row[SOURCE_RANGE] || null;
}

function rowRef(row) {
  return (row.message || row.note || row.decision || {}).annotationId;
}

const MAPPED_KINDS = new Set(["message", "note", "switch"]);

/** 手工构造 recorder 行：message/note/switch 各一，带直接来源 sidecar。 */
function manualModel() {
  const rec = createSequenceRecorder();
  const scope = { stage: "S", eventKey: "E" };
  rec.addMessage("A", "B", "hello", false, scope, { sourceRange: { startByte: 0, endByte: 20 } });
  rec.addNote(["A"], "note text", scope, { sourceRange: { startByte: 20, endByte: 30 } });
  rec.addSwitch("A", "ok", [{ label: "go", target: "T" }], scope, { sourceRange: { startByte: 30, endByte: 40 } });
  return rec.snapshot();
}

const MANUAL_SEGMENT = {
  sourceFile: "a.md",
  sourceRange: { startByte: 0, endByte: 40 },
  compiledRange: { startByte: 0, endByte: 40 },
};

test("唯一映射：message/note/switch 各产出 {annotationKey, elementRef=行 annotationId}", () => {
  const model = manualModel();
  const records = [
    { sourceFile: "a.md", key: "k-msg", anchorRange: { startByte: 2, endByte: 10 } },
    { sourceFile: "a.md", key: "k-note", anchorRange: { startByte: 22, endByte: 28 } },
    { sourceFile: "a.md", key: "k-switch", anchorRange: { startByte: 32, endByte: 38 } },
  ];
  const out = projectSourceAnnotations(model, [MANUAL_SEGMENT], records);
  assert.equal(out.length, 3);
  const byKey = Object.fromEntries(out.map((t) => [t.annotationKey, t.elementRef]));
  const rowsByKey = { "k-msg": model.rows[0], "k-note": model.rows[1], "k-switch": model.rows[2] };
  for (const [key, row] of Object.entries(rowsByKey)) {
    assert.equal(byKey[key], rowRef(row), `${key} 应映射到该行现有 annotationId`);
  }
});

test("零匹配不产出 Flow target（无覆盖行 / 无 segment / 未进入编译输入）", () => {
  const model = manualModel();
  // anchor 落在 segment 内但落在 stage/execution-step 等非映射行区域之外无覆盖：
  // 用一个不重叠任何行 sidecar 范围的 segment 表达“未进入编译输入”的文档正文
  const docOnlySegment = {
    sourceFile: "a.md",
    sourceRange: { startByte: 100, endByte: 120 },
    compiledRange: { startByte: 100, endByte: 120 },
  };
  const records = [
    { sourceFile: "a.md", key: "k-doc-only", anchorRange: { startByte: 102, endByte: 110 } },
    { sourceFile: "b.md", key: "k-no-seg", anchorRange: { startByte: 2, endByte: 10 } },
  ];
  assert.deepEqual(projectSourceAnnotations(model, [MANUAL_SEGMENT, docOnlySegment], records), []);
});

test("多匹配歧义：一个来源节点发射多行时不产出 Flow target", () => {
  const rec = createSequenceRecorder();
  const scope = { stage: "S", eventKey: "E" };
  const sharedRange = { startByte: 0, endByte: 20 };
  // 同一 sourceRange（同一来源节点）发射两条消息行
  rec.addMessage("A", "B", "first", false, scope, { sourceRange: sharedRange });
  rec.addMessage("B", "A", "second", true, scope, { sourceRange: sharedRange });
  const model = rec.snapshot();
  const records = [{ sourceFile: "a.md", key: "k-amb", anchorRange: { startByte: 4, endByte: 12 } }];
  assert.deepEqual(projectSourceAnnotations(model, [MANUAL_SEGMENT], records), []);
});

test("Unicode UTF-8 字节偏移：anchor 经等长 segment 线性平移到编译坐标", () => {
  const rec = createSequenceRecorder();
  const scope = { stage: "S", eventKey: "E" };
  const compiledText = "你好世界 note";
  rec.addNote(["A"], compiledText, scope, { sourceRange: { startByte: 0, endByte: bytes(compiledText) } });
  const model = rec.snapshot();
  // 源文件前面多一段 ASCII 前缀；segment 两端字节内容相同且等长
  const prefix = "prefix\n";
  const segment = {
    sourceFile: "u.md",
    sourceRange: { startByte: bytes(prefix), endByte: bytes(prefix) + bytes(compiledText) },
    compiledRange: { startByte: 0, endByte: bytes(compiledText) },
  };
  const anchorText = "你好";
  const records = [
    {
      sourceFile: "u.md",
      key: "k-unicode",
      anchorRange: { startByte: bytes(prefix), endByte: bytes(prefix) + bytes(anchorText) },
    },
  ];
  const out = projectSourceAnnotations(model, [segment], records);
  assert.equal(out.length, 1);
  assert.equal(out[0].annotationKey, "k-unicode");
  assert.equal(out[0].elementRef, rowRef(model.rows[0]));
});

test("折叠投影保留 sidecar Symbol，公开行不出现 sourceRange 属性，JSON 忽略", () => {
  const rec = createSequenceRecorder();
  const scope = { stage: "S", eventKey: "E" };
  rec.addMessage("DomA", "DomB", "·", false, scope, { sourceRange: { startByte: 0, endByte: 10 } });
  rec.addNote(["DomA"], "interface run", scope, { sourceRange: { startByte: 10, endByte: 20 } });
  const model = rec.snapshot();
  const collapsed = projectSequenceModel(model, {
    collapsedEnvs: new Set(["EnvB"]),
    moduleEnv: { DomA: "EnvA", DomB: "EnvB" },
    collapsedStubs: { EnvB: "_E0" },
  });
  const mapped = collapsed.rows.filter((row) => MAPPED_KINDS.has(row.kind));
  assert.equal(mapped.length, 2);
  for (const row of mapped) {
    assert.ok(sidecarOf(row), "折叠展开复制必须保留 Symbol sidecar");
    assert.equal(Object.prototype.hasOwnProperty.call(row, "sourceRange"), false, "公开行不得出现 sourceRange 属性");
    assert.equal(JSON.stringify(row).includes("sourceRange"), false, "JSON 序列化必须忽略 sidecar");
  }
  // 折叠后仍可完成同一映射
  const records = [{ sourceFile: "a.md", key: "k-collapsed", anchorRange: { startByte: 2, endByte: 6 } }];
  const out = projectSourceAnnotations(collapsed, [MANUAL_SEGMENT], records);
  assert.equal(out.length, 1);
  assert.equal(out[0].elementRef, rowRef(mapped[0]));
});

// —— 真实生产路径：parseFlow → emitGraph（C-06 Parser sourceRange → sidecar）——

// 多行 fixture：入口 interface note 由 stage 输入行发射，call 由 Interface 体行发射。
const SOURCE = "```controlled-flow\ndeclare environment Front\n  domain Client\n    greet()\n      call Server.handle()\n\ndeclare environment Back\n  domain Server\n    handle()\n\nstage Main\n  in Client.greet()\n```";

function emittedRows(source) {
  const ir = parseFlow(source);
  assert.deepEqual(ir.resolveErrors, []);
  assert.deepEqual(ir.warnings, []);
  const emitted = emitGraph(ir, new Set(["Main"]), null, new Set());
  return emitted.sequenceModel.rows.filter((row) => MAPPED_KINDS.has(row.kind));
}

test("生产路径：Parser sourceRange 经 sidecar 落到发射行，JSON 不泄漏", () => {
  const rows = emittedRows(SOURCE);
  assert.ok(rows.length >= 2, "fixture 应发射多行");
  for (const row of rows) {
    const range = sidecarOf(row);
    assert.ok(range, "真实发射行应带 Parser 来源范围 sidecar");
    assert.equal(Object.prototype.hasOwnProperty.call(row, "sourceRange"), false);
    assert.equal(JSON.stringify(row).includes("sourceRange"), false);
  }
});

test("生产路径：Unicode anchor 经等长 segment 唯一映射到发射行", () => {
  // 源文件前面带 ASCII 前缀，segment 两端字节内容相同且等长；anchor 为产生该行的源码行
  const prefix = "prefix\n";
  const rows = emittedRows(SOURCE);
  const entryRow = rows.find((row) => row.kind === "note" && row.note.role === "interface");
  assert.ok(entryRow, "应发射入口 interface note 行");
  const anchorText = "in Client.greet()";
  const segment = {
    sourceFile: "src.md",
    sourceRange: { startByte: bytes(prefix), endByte: bytes(prefix) + bytes(anchorText) },
    compiledRange: sidecarOf(entryRow),
  };
  const records = [
    { sourceFile: "src.md", key: "stable-key", anchorRange: { startByte: bytes(prefix), endByte: bytes(prefix) + bytes(anchorText) } },
  ];
  const out = projectSourceAnnotations({ rows }, [segment], records);
  assert.equal(out.length, 1);
  assert.equal(out[0].annotationKey, "stable-key");
  assert.equal(out[0].elementRef, rowRef(entryRow));
});

test("生产路径：重编译后 annotationKey 稳定而 elementRef 可变", () => {
  // 同一源码 key，两次编译的语义内容不同（interface 名变化），行身份随之变化
  const fixture = (name) => "```controlled-flow\ndeclare environment Front\n  domain Client\n    " + name + "()\n\nstage Main\n  in Client." + name + "()\n```";
  const segmentFor = (src) => ({
    sourceFile: "src.md",
    sourceRange: { startByte: 0, endByte: bytes(src) },
    compiledRange: { startByte: 0, endByte: bytes(src) },
  });
  const mapOnce = (src, anchorLine) => {
    const rows = emittedRows(src);
    const anchorStartByte = bytes(src.slice(0, src.indexOf(anchorLine)));
    const records = [
      { sourceFile: "src.md", key: "stable-key", anchorRange: { startByte: anchorStartByte, endByte: anchorStartByte + bytes(anchorLine) } },
    ];
    return projectSourceAnnotations({ rows }, [segmentFor(src)], records);
  };
  const first = mapOnce(fixture("greet"), "in Client.greet()");
  const second = mapOnce(fixture("run"), "in Client.run()");
  assert.equal(first.length, 1);
  assert.equal(second.length, 1);
  assert.equal(first[0].annotationKey, "stable-key");
  assert.equal(second[0].annotationKey, "stable-key", "annotationKey 始终来自源码，重编译后不变");
  assert.notEqual(first[0].elementRef, second[0].elementRef, "语义内容变化后 elementRef 应可变");
});
