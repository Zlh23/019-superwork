import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const skills = [
  ["Sub Agent", "alpha-workspace-create"],
  ["Sub Agent", "alpha-workspace-adopt"],
  ["Sub Agent", "alpha-workspace-delivery"],
  ["Sub Agent", "alpha-workspace-design"],
  ["Sub Agent", "alpha-workspace-explain"],
  ["Main Agent", "alpha-workspace-flow"],
  ["Sub Agent", "alpha-workspace-intake"],
  ["Sub Agent", "alpha-workspace-reference"],
  ["Sub Agent", "alpha-workspace-validation"],
  ["Sub Agent", "alpha-workspace-implementation"],
  ["Local Agent", "alpha-workspace-code-refactor"],
  ["Sub Agent", "alpha-workspace-project-refactor"],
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
  if (name === "alpha-workspace-review") {
    assert.match(markdown, /^## Full-document review\s*$/m);
    assert.match(markdown, /^## Full-code review\s*$/m);
    assert.match(markdown, /^## Changed-document-and-code review\s*$/m);
  } else {
    assert.match(markdown, /^## (?:Workflow|Routing)\s*$/m);
  }
  if (name === "alpha-workspace-code-refactor") {
    assert.match(markdown, /Feature content, semantics, location, grouping, distribution/);
    assert.match(markdown, /alpha-workspace-project-refactor/);
  }
  if (name === "alpha-workspace-project-refactor") {
    assert.match(markdown, /old-to-new Feature map/);
    assert.match(markdown, /Do not drop, weaken, or delete content without an explicit mapping/);
    assert.match(markdown, /Feature changes still precede code changes/);
  }
  if (name === "alpha-workspace-delivery") {
    assert.match(markdown, /published baseline/);
    assert.match(markdown, /synchronize the project display label and structured `versionHistory` through Alpha Workspace MCP/);
    assert.match(markdown, /Main retains the final release decision/);
    assert.match(markdown, /Demo delivery under Demo Agent ownership/);
  }
}

test("alpha-workspace-create exposes a complete Agent Skill contract", () => assertSkillContract("Sub Agent", "alpha-workspace-create"));
test("alpha-workspace-adopt exposes a complete Agent Skill contract", () => assertSkillContract("Sub Agent", "alpha-workspace-adopt"));
test("alpha-workspace-delivery exposes a complete Agent Skill contract", () => assertSkillContract("Main Agent", "alpha-workspace-delivery"));
test("alpha-workspace-design exposes a complete Agent Skill contract", () => assertSkillContract("Sub Agent", "alpha-workspace-design"));
test("alpha-workspace-explain exposes a complete Agent Skill contract", () => assertSkillContract("Sub Agent", "alpha-workspace-explain"));
test("alpha-workspace-flow exposes a complete Agent Skill contract", () => assertSkillContract("Main Agent", "alpha-workspace-flow"));
test("alpha-workspace-intake exposes a complete Agent Skill contract", () => assertSkillContract("Sub Agent", "alpha-workspace-intake"));
test("alpha-workspace-reference exposes a complete Agent Skill contract", () => assertSkillContract("Sub Agent", "alpha-workspace-reference"));
test("alpha-workspace-validation exposes a complete Agent Skill contract", () => assertSkillContract("Sub Agent", "alpha-workspace-validation"));
test("alpha-workspace-implementation exposes a complete Agent Skill contract", () => assertSkillContract("Sub Agent", "alpha-workspace-implementation"));
test("alpha-workspace-code-refactor preserves Feature contracts", () => assertSkillContract("Local Agent", "alpha-workspace-code-refactor"));
test("alpha-workspace-project-refactor maps Features before code", () => assertSkillContract("Sub Agent", "alpha-workspace-project-refactor"));
test("alpha-workspace-review exposes a complete Agent Skill contract", () => assertSkillContract("Sub Agent", "alpha-workspace-review"));
test("alpha-workspace-testing exposes a complete Agent Skill contract", () => assertSkillContract("Sub Agent", "alpha-workspace-testing"));
test("alpha-workspace-change exposes a complete Agent Skill contract", () => assertSkillContract("Shared", "alpha-workspace-change"));
test("alpha-workspace-context exposes a complete Agent Skill contract", () => assertSkillContract("Shared", "alpha-workspace-context"));
