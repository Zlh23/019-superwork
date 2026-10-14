import test from "node:test";
import assert from "node:assert/strict";
import { validateSourceAnnotations, validateAnnotationSelection } from "../../src/DesignReview/sourceRules.ts";

// 有效基线：debug 批注带一个合法 solution，selectedSolutionId 为 null。
const validRecord = () => ({
  title: "标题",
  message: "正文",
  kind: "debug",
  severity: "note",
  placement: "auto",
  solutions: [{ id: "s1", title: "方案一", description: "说明一" }],
  selectedSolutionId: null,
});

const validInput = (over = {}, recordOver = null) => ({
  sourceFile: "a.md",
  key: "k1",
  markerRange: { startByte: 0, endByte: 10 },
  anchorRange: { startByte: 11, endByte: 20 },
  anchorText: "anchor",
  record: recordOver ? { ...validRecord(), ...recordOver } : validRecord(),
  ...over,
});

test("validateSourceAnnotations：有效记录通过，无诊断", () => {
  const result = validateSourceAnnotations([validInput()]);
  assert.equal(result.ok, true);
  assert.deepEqual(result.diagnostics, []);
});

test("validateSourceAnnotations：可选 title 缺省合法，提供则须非空", () => {
  const noTitle = validInput({}, { title: undefined });
  delete noTitle.record.title;
  assert.equal(validateSourceAnnotations([noTitle]).ok, true);
  assert.match(validateSourceAnnotations([validInput({}, { title: "   " })]).diagnostics.join("\n"), /title/);
});

test("validateSourceAnnotations：kind 枚举", () => {
  for (const kind of ["debug", "description"]) {
    const rec = kind === "description" ? { kind, solutions: [] } : { kind };
    assert.equal(validateSourceAnnotations([validInput({}, rec)]).ok, true, `kind=${kind} 应合法`);
  }
  assert.match(validateSourceAnnotations([validInput({}, { kind: "other" })]).diagnostics.join("\n"), /kind/);
});

test("validateSourceAnnotations：severity 枚举", () => {
  for (const severity of ["note", "suggestion", "warning"]) {
    assert.equal(validateSourceAnnotations([validInput({}, { severity })]).ok, true, `severity=${severity} 应合法`);
  }
  assert.match(validateSourceAnnotations([validInput({}, { severity: "critical" })]).diagnostics.join("\n"), /severity/);
});

test("validateSourceAnnotations：placement 枚举", () => {
  for (const placement of ["auto", "top", "right", "bottom", "left"]) {
    assert.equal(validateSourceAnnotations([validInput({}, { placement })]).ok, true, `placement=${placement} 应合法`);
  }
  assert.match(validateSourceAnnotations([validInput({}, { placement: "center" })]).diagnostics.join("\n"), /placement/);
});

test("validateSourceAnnotations：message 非空（trim 后）", () => {
  assert.equal(validateSourceAnnotations([validInput({}, { message: "  有内容  " })]).ok, true);
  assert.match(validateSourceAnnotations([validInput({}, { message: "   " })]).diagnostics.join("\n"), /message/);
  assert.match(validateSourceAnnotations([validInput({}, { message: "" })]).diagnostics.join("\n"), /message/);
});

test("validateSourceAnnotations：solution id/title 非空、可选 description 非空", () => {
  assert.equal(validateSourceAnnotations([validInput({}, {
    solutions: [{ id: "s1", title: "t" }],
  })]).ok, true);
  assert.match(validateSourceAnnotations([validInput({}, {
    solutions: [{ id: "  ", title: "t" }],
  })]).diagnostics.join("\n"), /solutions\[0\] id/);
  assert.match(validateSourceAnnotations([validInput({}, {
    solutions: [{ id: "s1", title: "  " }],
  })]).diagnostics.join("\n"), /solutions\[0\] title/);
  assert.match(validateSourceAnnotations([validInput({}, {
    solutions: [{ id: "s1", title: "t", description: "  " }],
  })]).diagnostics.join("\n"), /solutions\[0\] .*description/);
});

test("validateSourceAnnotations：solution id 在批注内唯一", () => {
  const result = validateSourceAnnotations([validInput({}, {
    solutions: [
      { id: "dup", title: "A" },
      { id: "dup", title: "B" },
    ],
  })]);
  assert.equal(result.ok, false);
  assert.match(result.diagnostics.join("\n"), /solutions\[1\] id .*重复/);
});

test("validateSourceAnnotations：description 批注不得含 solutions", () => {
  const result = validateSourceAnnotations([validInput({}, {
    kind: "description",
    solutions: [{ id: "s1", title: "t" }],
  })]);
  assert.equal(result.ok, false);
  assert.match(result.diagnostics.join("\n"), /description 批注不得包含 solutions/);
  // description 无 solutions 合法
  assert.equal(validateSourceAnnotations([validInput({}, { kind: "description", solutions: [] })]).ok, true);
});

test("validateSourceAnnotations：selectedSolutionId 为 null 或引用现有 solution id", () => {
  assert.equal(validateSourceAnnotations([validInput({}, {
    solutions: [{ id: "s1", title: "t" }],
    selectedSolutionId: "s1",
  })]).ok, true);
  assert.match(validateSourceAnnotations([validInput({}, {
    solutions: [{ id: "s1", title: "t" }],
    selectedSolutionId: "missing",
  })]).diagnostics.join("\n"), /selectedSolutionId 引用不存在/);
});

test("validateSourceAnnotations：累计多条诊断且带 sourceFile 与 key", () => {
  const result = validateSourceAnnotations([
    validInput({ sourceFile: "x.md", key: "kx" }, { kind: "bad", severity: "bad", placement: "bad", message: "" }),
  ]);
  assert.equal(result.ok, false);
  // kind + severity + placement + message = 4 条，均须可按 sourceFile/key 定位
  assert.equal(result.diagnostics.length, 4);
  for (const diag of result.diagnostics) {
    assert.ok(diag.includes("x.md"), `诊断须含 sourceFile: ${diag}`);
    assert.ok(diag.includes("kx"), `诊断须含 key: ${diag}`);
  }
});

test("validateSourceAnnotations：跨记录累计诊断", () => {
  const result = validateSourceAnnotations([
    validInput({ sourceFile: "one.md", key: "k1" }, { kind: "bad" }),
    validInput({ sourceFile: "two.md", key: "k2" }, { severity: "bad" }),
  ]);
  assert.equal(result.ok, false);
  assert.equal(result.diagnostics.length, 2);
  assert.ok(result.diagnostics.some((d) => d.includes("one.md") && d.includes("k1")));
  assert.ok(result.diagnostics.some((d) => d.includes("two.md") && d.includes("k2")));
});

test("validateSourceAnnotations：畸形输入返回失败结果，不抛异常", () => {
  assert.doesNotThrow(() => {
    const result = validateSourceAnnotations([null, { sourceFile: "a.md", key: "k", record: null }]);
    assert.equal(result.ok, false);
    assert.ok(result.diagnostics.length >= 2);
  });
  // solutions 非数组
  const nonArray = validateSourceAnnotations([validInput({}, { solutions: "notarray" })]);
  assert.equal(nonArray.ok, false);
  assert.match(nonArray.diagnostics.join("\n"), /solutions 必须是数组/);
  // solution 元素非对象
  const badElem = validateSourceAnnotations([validInput({}, { solutions: [null] })]);
  assert.equal(badElem.ok, false);
  assert.match(badElem.diagnostics.join("\n"), /solutions\[0\] 必须是对象/);
});

test("validateSourceAnnotations：不改动输入（immutability）", () => {
  const input = validInput({}, { solutions: [{ id: "s1", title: "t", description: "d" }], selectedSolutionId: "s1" });
  const snapshot = JSON.parse(JSON.stringify(input));
  validateSourceAnnotations([input]);
  assert.deepEqual(JSON.parse(JSON.stringify(input)), snapshot);
});

test("validateAnnotationSelection：唯一 key + 匹配 solution 合法", () => {
  const records = [validInput({ key: "k1" }, { solutions: [{ id: "s1", title: "t" }] })];
  assert.deepEqual(validateAnnotationSelection(records, "k1", "s1"), { ok: true, diagnostics: [] });
});

test("validateAnnotationSelection：null 清除对唯一存在的任意 kind 均有效", () => {
  const debug = [validInput({ key: "k1" })];
  assert.deepEqual(validateAnnotationSelection(debug, "k1", null), { ok: true, diagnostics: [] });
  const description = [validInput({ key: "k1" }, { kind: "description", solutions: [] })];
  assert.deepEqual(validateAnnotationSelection(description, "k1", null), { ok: true, diagnostics: [] });
});

test("validateAnnotationSelection：缺失 key 失败", () => {
  const records = [validInput({ key: "k1" })];
  const result = validateAnnotationSelection(records, "missing", "s1");
  assert.equal(result.ok, false);
  assert.match(result.diagnostics.join("\n"), /必须唯一存在，实际 0 个/);
});

test("validateAnnotationSelection：歧义 key 失败", () => {
  const records = [validInput({ key: "dup" }), validInput({ key: "dup" })];
  const result = validateAnnotationSelection(records, "dup", "s1");
  assert.equal(result.ok, false);
  assert.match(result.diagnostics.join("\n"), /必须唯一存在，实际 2 个/);
});

test("validateAnnotationSelection：非 null 选择只允许 debug 且须匹配 solution id", () => {
  const debug = [validInput({ key: "k1" }, { solutions: [{ id: "s1", title: "t" }] })];
  // 不匹配 solution id
  assert.match(validateAnnotationSelection(debug, "k1", "nope").diagnostics.join("\n"), /不属于该批注的 solution id/);
  // description 批注非 null 选择失败
  const description = [validInput({ key: "k1" }, { kind: "description", solutions: [] })];
  const result = validateAnnotationSelection(description, "k1", "s1");
  assert.equal(result.ok, false);
  assert.match(result.diagnostics.join("\n"), /只允许 debug/);
});

test("validateAnnotationSelection：不改动输入（immutability）", () => {
  const records = [validInput({ key: "k1" }, { solutions: [{ id: "s1", title: "t" }] })];
  const snapshot = JSON.parse(JSON.stringify(records));
  validateAnnotationSelection(records, "k1", "s1");
  assert.deepEqual(JSON.parse(JSON.stringify(records)), snapshot);
});
