import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
function readSkill(name) {
  const file = path.join(root, 'src', 'Demo Agent', name, 'SKILL.md');
  assert.ok(fs.existsSync(file), `${name} must exist`);
  return fs.readFileSync(file, 'utf8');
}

function assertSkillInterface(name, markdown) {
  assert.match(markdown, new RegExp(`^name: ${name}$`, 'm'));
  assert.match(markdown, /\*\*Role: Demo Agent\.\*/);
  assert.match(markdown, /^\*\*Input:\*\*\s*\S/m);
  assert.match(markdown, /^\*\*Output:\*\*\s*\S/m);
  assert.match(markdown, /^## (?:Operation|Workflow)\s*$/m);
}

test('alpha-demo-intake exposes the Demo Agent role and input/output interface', () => {
  assertSkillInterface('alpha-demo-intake', readSkill('alpha-demo-intake'));
});

test('alpha-demo-intake turns informal intent into observable acceptance criteria', () => {
  const markdown = readSkill('alpha-demo-intake');
  assert.match(markdown, /verifiable acceptance criteria/i);
  assert.match(markdown, /observable outcomes/i);
  assert.match(markdown, /does not yet require MCP selection/i);
  assert.match(markdown, /No code or document changes/);
});

test('alpha-demo-prototype exposes the Demo Agent role and input/output interface', () => {
  assertSkillInterface('alpha-demo-prototype', readSkill('alpha-demo-prototype'));
});

test('alpha-demo-prototype uses Demo Feature contracts before isolated implementation', () => {
  const markdown = readSkill('alpha-demo-prototype');
  assert.match(markdown, /alpha-workspace-change.*target=demo/);
  assert.match(markdown, /project=010-my-alpha-workspace,target=demo/);
  assert.match(markdown, /Do not use Main-only design or read `target=main`/);
  assert.match(markdown, /only inside the `\.Demo\/` Git submodule/);
  assert.match(markdown, /inspect `state\.warnings`/);
});

test('alpha-demo-iteration exposes the Demo Agent role and input/output interface', () => {
  assertSkillInterface('alpha-demo-iteration', readSkill('alpha-demo-iteration'));
});

test('alpha-demo-iteration routes small bugs and presentation feedback through Demo Feature contracts', () => {
  const markdown = readSkill('alpha-demo-iteration');
  assert.match(markdown, /small debug fixes, bug fixes, and UI\/CSS presentation adjustments/);
  assert.match(markdown, /alpha-workspace-change.*target=demo/);
  assert.match(markdown, /If requested visible behavior changes, update the Demo Feature through MCP and read it back before code/);
  assert.match(markdown, /Never use Main-only design or `target=main`/);
  assert.match(markdown, /Modify only source inside the `\.Demo\/` Git submodule/);
});
