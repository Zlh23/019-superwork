import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const skills = [
  ["Main Agent", "alpha-workspace-create"],
  ["Main Agent", "alpha-workspace-adopt"],
  ["Main Agent", "alpha-workspace-delivery"],
  ["Main Agent", "alpha-workspace-design"],
  ["Main Agent", "alpha-workspace-explain"],
  ["Main Agent", "alpha-workspace-flow"],
  ["Main Agent", "alpha-workspace-intake"],
  ["Main Agent", "alpha-workspace-reference"],
  ["Main Agent", "alpha-workspace-validation"],
  ["Sub Agent", "alpha-workspace-refactor"],
  ["Sub Agent", "alpha-workspace-review"],
  ["Sub Agent", "alpha-workspace-testing"],
  ["Shared", "alpha-workspace-change"],
  ["Shared", "alpha-workspace-context"],
];

function assertSkillContract(agentGroup, name) {
  const skillPath = path.join(root, "src", agentGroup, name, "SKILL.md");
  assert.ok(fs.existsSync(skillPath), `${name} must have a SKILL.md file`);

  const markdown = fs.readFileSync(skillPath, "utf8");
  const frontmatter = markdown.match(/^---\n([\s\S]*?)\n---/);
  assert.ok(frontmatter, `${name} must declare frontmatter`);
  assert.match(frontmatter[1], new RegExp(`^name: ${name}$`, "m"));
  assert.match(frontmatter[1], /^description:\s*\S/m);
  assert.match(markdown, /^## Interface\s*$/m);
  assert.match(markdown, /^\*\*Input:\*\*\s*\S/m);
  assert.match(markdown, /^\*\*Output:\*\*\s*\S/m);
  assert.match(markdown, /^## (?:Workflow|Routing)\s*$/m);
  if (name === "alpha-workspace-delivery") {
    assert.match(markdown, /already-published baseline/);
    assert.match(markdown, /versionHistory.*project display label through Alpha Workspace MCP/);
    assert.match(markdown, /API\/OpenAPI contract and runtime version constants/);
    assert.match(markdown, /existing version tags/);
    assert.match(markdown, /Demo delivery under Demo Agent ownership/);
  }
}

test("alpha-workspace-create exposes a complete Agent Skill contract", () => assertSkillContract("Main Agent", "alpha-workspace-create"));
test("alpha-workspace-adopt exposes a complete Agent Skill contract", () => assertSkillContract("Main Agent", "alpha-workspace-adopt"));
test("alpha-workspace-delivery exposes a complete Agent Skill contract", () => assertSkillContract("Main Agent", "alpha-workspace-delivery"));
test("alpha-workspace-design exposes a complete Agent Skill contract", () => assertSkillContract("Main Agent", "alpha-workspace-design"));
test("alpha-workspace-explain exposes a complete Agent Skill contract", () => assertSkillContract("Main Agent", "alpha-workspace-explain"));
test("alpha-workspace-flow exposes a complete Agent Skill contract", () => assertSkillContract("Main Agent", "alpha-workspace-flow"));
test("alpha-workspace-intake exposes a complete Agent Skill contract", () => assertSkillContract("Main Agent", "alpha-workspace-intake"));
test("alpha-workspace-reference exposes a complete Agent Skill contract", () => assertSkillContract("Main Agent", "alpha-workspace-reference"));
test("alpha-workspace-validation exposes a complete Agent Skill contract", () => assertSkillContract("Main Agent", "alpha-workspace-validation"));
test("alpha-workspace-refactor exposes a complete Agent Skill contract", () => assertSkillContract("Sub Agent", "alpha-workspace-refactor"));
test("alpha-workspace-review exposes a complete Agent Skill contract", () => assertSkillContract("Sub Agent", "alpha-workspace-review"));
test("alpha-workspace-testing exposes a complete Agent Skill contract", () => assertSkillContract("Sub Agent", "alpha-workspace-testing"));
test("alpha-workspace-change exposes a complete Agent Skill contract", () => assertSkillContract("Shared", "alpha-workspace-change"));
test("alpha-workspace-context exposes a complete Agent Skill contract", () => assertSkillContract("Shared", "alpha-workspace-context"));
