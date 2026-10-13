import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseOverviewSections } from "../../../src/ProjectDocuments/overviewSections.ts";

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
