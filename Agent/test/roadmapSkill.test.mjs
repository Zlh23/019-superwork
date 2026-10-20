import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("项目路线图 Skill 为现有项目提供只读且有证据的优先级计划", () => {
  const skillPath = path.join(root, "src", "Main Agent", "alpha-workspace-roadmap", "SKILL.md");
  assert.ok(fs.existsSync(skillPath), "Roadmap Skill 文件存在");

  const markdown = fs.readFileSync(skillPath, "utf8");
  assert.match(markdown, /^name: alpha-workspace-roadmap$/m);
  assert.match(markdown, /target=main/);
  assert.match(markdown, /alpha-workspace-context/);
  assert.match(markdown, /alpha-workspace-validation/);
  assert.match(markdown, /alpha-workspace-review/);
  assert.match(markdown, /evidence/i);
  assert.match(markdown, /acceptance/i);
  assert.match(markdown, /read-only/i);
  assert.match(markdown, /Do not modify Feature records/);
});
