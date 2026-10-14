import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseOverviewSections } from "../../../src/ProjectDocuments/overviewSections.ts";
import { parseOverviewSections as uiParseOverviewSections } from "../../../../UI ENV/src/shared/bridge/ProjectDocuments/overviewSections.ts";

describe("parseOverviewSections", () => {
  it("parses 简介 / 测试 and excludes unsupported planning/history sections", () => {
    const out = parseOverviewSections(`# X

## 简介

hello

## 待办

- a

## 旧记录

old

## 测试

note
`);
    assert.equal(out.structured, true);
    assert.match(out.intro, /hello/);
    assert.doesNotMatch(out.intro, /a|old/);
    assert.match(out.tests, /note/);
  });

  it("does not project 状态 into the overview", () => {
    const out = parseOverviewSections(`## 简介\n\ni\n\n## 状态\n\ns\n`);
    assert.equal(out.structured, true);
    assert.equal(out.intro, "i");
  });

  it("falls back whole body to intro when unstructured", () => {
    const out = parseOverviewSections(`# Title\n\nplain body\n`);
    assert.equal(out.structured, false);
    assert.match(out.intro, /plain body/);
  });
});

describe("Backend/UI 标题解析契约精确对照", () => {
  // 主 Agent 决定的受支持集合：intro = 简介/introduction/intro；tests = 测试/tests/Tests/验证。
  // 两侧必须对同一输入返回一致结果；不做大小写猜测，不扩大集合。
  const cases = [
    ["## 简介\n\nA\n", "intro", "A"],
    ["## introduction\n\nA\n", "intro", "A"],
    ["## intro\n\nA\n", "intro", "A"],
    ["## 测试\n\nB\n", "tests", "B"],
    ["## tests\n\nB\n", "tests", "B"],
    ["## Tests\n\nB\n", "tests", "B"],
    ["## 验证\n\nB\n", "tests", "B"],
  ];
  for (const [markdown, bucket, expected] of cases) {
    it(`Backend 与 UI 对 ${markdown.trim()} 返回一致`, () => {
      const backend = parseOverviewSections(markdown);
      const ui = uiParseOverviewSections(markdown);
      assert.deepEqual(backend, ui);
      assert.equal(backend.structured, true);
      assert.equal(backend[bucket], expected);
    });
  }

  it("未列入受支持集合的标题不进入概览（两侧一致）", () => {
    const markdown = "## Introduction\n\nX\n";
    assert.deepEqual(parseOverviewSections(markdown), uiParseOverviewSections(markdown));
    assert.equal(parseOverviewSections(markdown).structured, false);
  });
});
