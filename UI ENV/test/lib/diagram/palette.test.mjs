import test from "node:test";
import assert from "node:assert/strict";

const { PROJECT_PALETTE, DOMAIN_PALETTE, SEMANTIC } = await import(
  "../../../src/Diagram/palette.ts"
);

test("全项目十六色色相拉开：Domain 十二 + 语义四，互不占用", () => {
  assert.equal(PROJECT_PALETTE.length, 16);
  assert.equal(new Set(PROJECT_PALETTE).size, 16);

  const semanticUnique = new Set([
    SEMANTIC.statusPass,
    SEMANTIC.statusFail,
    SEMANTIC.select,
    SEMANTIC.stageIn,
    SEMANTIC.stageOut,
  ]);
  assert.equal(semanticUnique.size, 4);
  assert.equal(SEMANTIC.select, SEMANTIC.stageIn);

  assert.equal(DOMAIN_PALETTE.length, 12);
  assert.equal(new Set(DOMAIN_PALETTE).size, 12);
  for (const hex of semanticUnique) {
    assert.ok(PROJECT_PALETTE.includes(hex), `${hex} 须在主表`);
    assert.equal(
      DOMAIN_PALETTE.includes(hex),
      false,
      `${hex} 不得进入 DOMAIN_PALETTE`,
    );
  }
  assert.equal(DOMAIN_PALETTE.length + semanticUnique.size, 16);
});
