import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { buildTestOwnershipIndex, testInventory, createTestOwnershipRecord } = require('../../src/FileRules/testOwnership.cjs');

const FEATURE_OWNER = {
  kind: 'feature',
  aspect: 'Backend ENV.FileRules.Ownership',
  groupTitle: '测试归属',
  featureSummary: '测试用例由一个 Feature 直接认领并可定位到测试源码。',
};

function fixture(t) {
  const projectDir = fs.mkdtempSync(path.join(os.tmpdir(), 'file-rules-test-ownership-'));
  t.after(() => fs.rmSync(projectDir, { recursive: true, force: true }));

  fs.mkdirSync(path.join(projectDir, 'Backend ENV/src/FileRules'), { recursive: true });
  fs.writeFileSync(path.join(projectDir, 'Backend ENV/src/FileRules/placeholder.cjs'), 'module.exports = {};\n');

  const testPath = 'Backend ENV/test/ownership.behavior.test.mjs';
  const declaration = "test('claims a Feature to a declaration range', () => {});\n";
  fs.mkdirSync(path.dirname(path.join(projectDir, testPath)), { recursive: true });
  fs.writeFileSync(path.join(projectDir, testPath), declaration);

  const raw = fs.readFileSync(path.join(projectDir, testPath));
  const sha256 = createHash('sha256').update(raw).digest('hex');
  const discovered = { name: 'claims a Feature to a declaration range', ranges: [[1, 1]] };

  const environments = [{
    name: 'Backend ENV',
    parts: {
      domains: [{
        name: 'FileRules',
        documents: [{
          aspect: 'Ownership',
          reading: {
            featureGroups: [{
              title: FEATURE_OWNER.groupTitle,
              features: [{ summary: FEATURE_OWNER.featureSummary, isFuture: false }],
            }],
          },
        }],
      }],
    },
  }];

  return { projectDir, testPath, sha256, discovered, environments };
}

test('buildTestOwnershipIndex recognizes a Feature claim by hash and declaration range, and diagnoses missing or mismatched claims', t => {
  const { projectDir, testPath, sha256, discovered, environments } = fixture(t);

  const recognized = buildTestOwnershipIndex(projectDir, environments, {
    [testPath]: {
      sha256,
      claims: [{
        owner: FEATURE_OWNER,
        tests: [{ name: discovered.name, ranges: discovered.ranges, scenario: '声明一个测试场景并验证归属。', input: '给出有效输入。', expectedOutput: '返回预期结果。', evidence: '断言结果与预期一致。' }],
      }],
    },
  });

  const inventory = recognized.inventory.get(testPath);
  assert.ok(inventory, 'sibling test/ inventory must discover the declaration file');
  assert.equal(inventory.sha256, sha256);
  assert.deepEqual(inventory.tests.map(({ name, ranges }) => ({ name, ranges })), [discovered]);
  assert.deepEqual(inventory.tests[0].sourceRanges, [[1, 1]]);
  assert.equal(
    recognized.owners.get(JSON.stringify([FEATURE_OWNER.aspect, FEATURE_OWNER.groupTitle, FEATURE_OWNER.featureSummary]))?.owner.featureSummary,
    FEATURE_OWNER.featureSummary,
  );
  assert.doesNotMatch(recognized.warnings.join('\n'), /缺少必填内容|尚无测试认领|尚未关联 Feature|自上次确认后已变化|认领的测试用例不存在|行号与实际声明不一致/);

  const missingScenario = buildTestOwnershipIndex(projectDir, environments, {
    [testPath]: {
      sha256,
      claims: [{ owner: FEATURE_OWNER, tests: [{ name: discovered.name, ranges: discovered.ranges }] }],
    },
  });
  assert.match(missingScenario.warnings.join('\n'), /测试用例缺少必填内容（场景标题、示例输入、预期输出、验证依据）：Backend ENV\/test\/ownership\.behavior\.test\.mjs → claims a Feature to a declaration range/);

  const missing = buildTestOwnershipIndex(projectDir, environments, {});
  assert.match(missing.warnings.join('\n'), /有 1 个测试用例尚未关联 Feature/);
  assert.match(missing.warnings.join('\n'), /有 1 个当前 Feature 尚无测试认领/);
  assert.match(missing.warnings.join('\n'), /Backend ENV\.FileRules\.Ownership「测试用例由一个 Feature 直接认领并可定位到测试源码。」/);

  const stale = buildTestOwnershipIndex(projectDir, environments, {
    [testPath]: {
      sha256: '0'.repeat(64),
      claims: [{
        owner: FEATURE_OWNER,
        tests: [{ name: discovered.name, ranges: discovered.ranges, scenario: '声明一个测试场景并验证归属。', input: '给出有效输入。', expectedOutput: '返回预期结果。', evidence: '断言结果与预期一致。' }],
      }],
    },
  });
  assert.match(stale.warnings.join('\n'), /测试文件自上次确认后已变化，请重新检查测试认领：Backend ENV\/test\/ownership\.behavior\.test\.mjs/);

  const mismatched = buildTestOwnershipIndex(projectDir, environments, {
    [testPath]: {
      sha256,
      claims: [{
        owner: FEATURE_OWNER,
        tests: [{ name: discovered.name, ranges: [[99, 99]] }],
      }],
    },
  });
  assert.match(mismatched.warnings.join('\n'), /认领的测试用例不存在：Backend ENV\/test\/ownership\.behavior\.test\.mjs → claims a Feature to a declaration range/);
  assert.match(mismatched.warnings.join('\n'), /有 1 个当前 Feature 尚无测试认领/);
});

test('testInventory extracts the full test call while keeping the ownership anchor on its declaration', t => {
  const { projectDir, testPath, environments } = fixture(t);
  const source = [
    "test('reads an example and proves the expected result', async () => {",
    "  const input = { name: 'Ada' };",
    "  const output = await greet(input);",
    "  assert.equal(output, 'Hello Ada');",
    "});",
  ].join('\n') + '\n';
  fs.writeFileSync(path.join(projectDir, testPath), source);
  const inventory = require('../../src/FileRules/testOwnership.cjs').testInventory(projectDir, environments);
  const actual = inventory.get(testPath).tests[0];
  assert.deepEqual(actual.ranges, [[1, 1]]);
  assert.deepEqual(actual.sourceRanges, [[1, 5]]);
  assert.equal(actual.source, source.trimEnd());
  assert.match(actual.source, /const input = \{ name: 'Ada' \}/);
  assert.match(actual.source, /assert\.equal\(output, 'Hello Ada'\)/);
});

test('test claims follow unchanged test bodies across unrelated insertions and flag only the edited test', (t) => {
  const { projectDir, testPath, environments } = fixture(t);
  const { spawnSync } = require('node:child_process');
  const initialized = spawnSync('git', ['init', '-q', projectDir], { encoding: 'utf8' });
  assert.equal(initialized.status, 0, initialized.stderr);
  const source = [
    "test('first independent case', () => {",
    '  assert.equal(1, 1);',
    '});',
    "test('second independent case', () => {",
    '  assert.equal(2, 2);',
    '});',
  ].join('\n') + '\n';
  fs.writeFileSync(path.join(projectDir, testPath), source);
  const initial = testInventory(projectDir, environments).get(testPath);
  const tests = initial.tests.map((item) => ({
    name: item.name,
    ranges: item.ranges,
    scenario: `验证${item.name}。`,
    input: '固定输入。',
    expectedOutput: '断言通过。',
    evidence: '测试断言。',
  }));
  const record = createTestOwnershipRecord(projectDir, testPath, initial, [{ owner: FEATURE_OWNER, tests }]);
  fs.writeFileSync(path.join(projectDir, testPath), `// unrelated prefix\n${source}`);
  let projected = buildTestOwnershipIndex(projectDir, environments, { [testPath]: record });
  assert.doesNotMatch(projected.warnings.join('\n'), /自上次确认后已变化|用例源码自上次确认后已变化/);
  assert.equal(projected.projectedClaims[0].tests[0].ranges[0][0], 2);
  assert.equal(projected.projectedClaims[0].tests[1].ranges[0][0], 5);

  const edited = fs.readFileSync(path.join(projectDir, testPath), 'utf8').replace('assert.equal(1, 1)', 'assert.equal(1, 3)');
  fs.writeFileSync(path.join(projectDir, testPath), edited);
  projected = buildTestOwnershipIndex(projectDir, environments, { [testPath]: record });
  const warnings = projected.warnings.join('\n');
  assert.match(warnings, /测试用例源码自上次确认后已变化，请复核该用例：Backend ENV\/test\/ownership\.behavior\.test\.mjs → first independent case/);
  assert.doesNotMatch(warnings, /测试用例源码自上次确认后已变化，请复核该用例：Backend ENV\/test\/ownership\.behavior\.test\.mjs → second independent case/);
});
