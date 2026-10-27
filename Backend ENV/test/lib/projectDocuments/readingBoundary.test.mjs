import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { readProject } = require('../../../src/ProjectDocuments/readProject.cjs');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const fixturesRoot = path.join(__dirname, '..', '..', 'fixtures', 'project-docs');

function writeTempProject(t, projectJson) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'reading-boundary-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const docsDir = path.join(root, '.Alpha_Workspace');
  fs.mkdirSync(docsDir, { recursive: true });
  const projectPath = path.join(docsDir, 'project.json');
  fs.writeFileSync(projectPath, JSON.stringify(projectJson, null, 2));
  return { root, docsDir, projectPath };
}

function baseProject(overrides = {}) {
  return {
    schemaVersion: 6,
    name: 'Reading Boundary',
    summaryMarkdown: 'Boundary fixture.',
    sourceOwnership: {},
    environments: [{
      name: 'Backend ENV',
      overview: { dependencies: '', communication: '', startup: '' },
      domains: [{
        name: 'ProjectDocuments',
        introMarkdown: '',
        aspects: [{
          aspect: 'Reading',
          featureGroups: [{
            title: '读取边界与隔离',
            features: [{
              summary: 'JSON 解析及字段验证在每次项目读取中执行，不跨请求共享解析结果。',
              descriptionMarkdown: 'Each read re-parses.',
            }],
          }],
        }],
      }],
    }],
    ...overrides,
  };
}

test('each readProject call re-reads disk and re-validates without sharing parse results', (t) => {
  const { docsDir, projectPath } = writeTempProject(t, baseProject({ name: 'First Read' }));

  const first = readProject(docsDir);
  assert.equal(first.name, 'First Read');
  assert.notEqual(first, readProject(docsDir), 'consecutive reads must return distinct model objects');

  fs.writeFileSync(projectPath, JSON.stringify(baseProject({ name: 'Second Read' }), null, 2));
  const second = readProject(docsDir);
  assert.equal(second.name, 'Second Read');
  assert.equal(first.name, 'First Read', 'prior model must not be mutated by a later read');

  fs.writeFileSync(projectPath, JSON.stringify(baseProject({ name: '   ' }), null, 2));
  assert.throws(() => readProject(docsDir), /缺少 name/);
  assert.equal(second.name, 'Second Read', 'a failed later read must not alter an earlier model');
});

test('docsDir symlink is rejected before reading project.json', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'reading-docs-symlink-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const realDocs = path.join(root, 'real-docs');
  const linkDocs = path.join(root, 'link-docs');
  fs.mkdirSync(realDocs, { recursive: true });
  fs.copyFileSync(path.join(fixturesRoot, 'valid', 'project.json'), path.join(realDocs, 'project.json'));
  fs.symlinkSync(realDocs, linkDocs);
  assert.throws(() => readProject(linkDocs), /项目文档目录不能是符号链接/);
});

test('project.json must be a regular file inside the docs root', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'reading-json-regular-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const docsDir = path.join(root, '.Alpha_Workspace');
  fs.mkdirSync(docsDir, { recursive: true });

  fs.mkdirSync(path.join(docsDir, 'project.json'));
  assert.throws(() => readProject(docsDir), /JSON 文档路径无效：project\.json/);

  fs.rmSync(path.join(docsDir, 'project.json'), { recursive: true, force: true });
  const outside = path.join(root, 'outside.json');
  fs.copyFileSync(path.join(fixturesRoot, 'valid', 'project.json'), outside);
  fs.symlinkSync(outside, path.join(docsDir, 'project.json'));
  assert.throws(() => readProject(docsDir), /JSON 文档路径无效：project\.json/);
});

test('readProject builds ProjectModel and normalizes empty versionHistory without writing back', (t) => {
  const project = baseProject();
  assert.equal(Object.hasOwn(project, 'versionHistory'), false);
  const { docsDir, projectPath } = writeTempProject(t, project);
  const before = fs.readFileSync(projectPath, 'utf8');

  const model = readProject(docsDir);

  assert.equal(model.name, 'Reading Boundary');
  assert.equal(model.projectDoc.path, '.Alpha_Workspace/project.json');
  assert.equal(model.projectDoc.markdown, 'Boundary fixture.');
  assert.equal(model.projectVersionLabel, '');
  assert.equal(model.environments.length, 1);
  assert.equal(model.environments[0].name, 'Backend ENV');
  assert.equal(model.environments[0].parts.domains[0].documents[0].aspect, 'Reading');
  assert.deepEqual(model.versionHistory, { agentRules: [], entries: [] });
  assert.equal(fs.readFileSync(projectPath, 'utf8'), before, 'readProject must not rewrite project.json');
});
