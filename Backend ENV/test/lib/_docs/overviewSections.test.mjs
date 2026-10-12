import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseOverviewSections } from "../../../src/ProjectDocuments/overviewSections.ts";

describe("parseOverviewSections", () => {
  it("parses 简介 / to do / 历史 / 测试", () => {
    const out = parseOverviewSections(`# X

## 简介

hello

## to do

- a

## 历史

old

## 测试

note
`);
    assert.equal(out.structured, true);
    assert.match(out.intro, /hello/);
    assert.match(out.todo, /a/);
    assert.match(out.history, /old/);
    assert.match(out.tests, /note/);
  });

  it("does not treat 状态 as an alias for to do", () => {
    const out = parseOverviewSections(`## 简介\n\ni\n\n## 状态\n\ns\n`);
    assert.equal(out.structured, true);
    assert.equal(out.todo, "");
  });

  it("falls back whole body to intro when unstructured", () => {
    const out = parseOverviewSections(`# Title\n\nplain body\n`);
    assert.equal(out.structured, false);
    assert.match(out.intro, /plain body/);
  });
});
