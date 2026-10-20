import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { readProject } = require('../../../src/ProjectDocuments/readProject.cjs');
const { validateDocumentRules } = require('../../../src/FileRules/public.cjs');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const fixturesRoot = path.join(__dirname, '..', '..', 'fixtures', 'project-docs');

test('valid project.json loads and normalizes', () => {
  const docsDir = path.join(fixturesRoot, 'valid');
  const model = readProject(docsDir);

  assert.equal(model.projectDoc.path, '.Alpha_Workspace/project.json');
  assert.equal(model.projectDoc.markdown, 'Alpha 1.8 project documentation.');
  assert.equal(model.projectVersionLabel, 'Alpha 1.8');
  assert.equal(model.environments.length, 1);
  assert.equal(model.environments[0].name, 'Backend ENV');
  assert.equal(model.environments[0].file, '.Alpha_Workspace/project.json');
  assert.equal(model.environments[0].overview.dependencies, 'Backend dependencies.');
  assert.equal(model.environments[0].parts.domains.length, 1);

  const domain = model.environments[0].parts.domains[0];
  assert.equal(domain.name, 'Workspace');
  assert.equal(domain.intro, 'Workspace domain.');
  assert.equal(domain.documents.length, 1);

  const aspect = domain.documents[0];
  assert.equal(aspect.aspect, 'Project reading');
  assert.equal(aspect.path, 'Backend ENV.Workspace.Project reading');
  assert.equal(Object.hasOwn(aspect, 'id'), false);
  assert.equal(Object.hasOwn(aspect, 'title'), false);
  assert.equal(aspect.reading.featureGroups.length, 2);
  assert.equal(aspect.reading.featureGroups[0].title, 'Project discovery');
  assert.equal(aspect.reading.featureGroups[0].features.length, 1);
  const iface = aspect.reading.featureGroups.find(group => group.title === 'Interface').features[0];
  assert.equal(iface.summary, 'loadProject(name)');
  assert.equal(iface.implementation, null);
  assert.ok(iface.descriptionMarkdown.includes('# loadProject(name)'));
});

test('malformed JSON throws', () => {
  const docsDir = path.join(fixturesRoot, 'malformed-json');
  assert.throws(() => readProject(docsDir), /JSON 解析失败/);
});

test('bad schemaVersion throws', () => {
  const docsDir = path.join(fixturesRoot, 'bad-version');
  assert.throws(() => readProject(docsDir), /schemaVersion 不匹配/);
});

test('missing required field throws', () => {
  const docsDir = path.join(fixturesRoot, 'missing-field');
  assert.throws(() => readProject(docsDir), /缺少 name/);
});

test('Interface is a Feature Group specialization inside the Aspect', () => {
  const docsDir = path.join(fixturesRoot, 'valid');
  const model = readProject(docsDir);
  const domain = model.environments[0].parts.domains[0];
  const aspect = domain.documents[0];
  const iface = aspect.reading.featureGroups.find(group => group.title === 'Interface').features[0];

  assert.notEqual(aspect.reading.featureGroups.length, 0);
  assert.ok(iface.descriptionMarkdown.includes('# loadProject(name)'));
  assert.equal(aspect.reading.featureGroups[0].features[0].summary, 'List available projects');
  assert.ok(aspect.reading.featureGroups[0].features[0].descriptionMarkdown.includes('catalog'));
  assert.ok(aspect.markdown.includes('### List available projects'));
  assert.ok(aspect.markdown.includes('catalog'));
});

test('blank Feature text remains readable and is reported as a warning', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'feature-detail-required-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const docsDir = path.join(root, '.Alpha_Workspace');
  fs.mkdirSync(docsDir, { recursive: true });
  const project = JSON.parse(fs.readFileSync(path.join(fixturesRoot, 'valid', 'project.json'), 'utf8'));
  project.environments[0].domains[0].aspects[0].featureGroups[0].features[0].descriptionMarkdown = '  ';
  project.environments[0].domains[0].aspects[0].featureGroups[0].features[0].summary = ' ';
  fs.writeFileSync(path.join(docsDir, 'project.json'), JSON.stringify(project));
  const workspace = readProject(docsDir);
  const diagnostics = validateDocumentRules(docsDir, { workspace });
  assert.deepEqual(diagnostics.errors, []);
  assert.ok(diagnostics.warnings.some(warning => warning.includes('Feature 缺少摘要')));
  assert.ok(diagnostics.warnings.some(warning => warning.includes('Feature 缺少详细描述')));
});

test('legacy Markdown cannot replace project.json', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'json-only-project-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const docsDir = path.join(root, '.Alpha_Workspace');
  fs.mkdirSync(docsDir, { recursive: true });
  fs.writeFileSync(path.join(docsDir, '__Project.md'), '# Legacy project');
  assert.throws(() => readProject(docsDir), /缺少必需的 JSON 文档：project\.json/);
});

test('project.json symlink is rejected', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'json-symlink-project-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const docsDir = path.join(root, '.Alpha_Workspace');
  fs.mkdirSync(docsDir, { recursive: true });
  const outside = path.join(root, 'outside.json');
  fs.copyFileSync(path.join(fixturesRoot, 'valid', 'project.json'), outside);
  fs.symlinkSync(outside, path.join(docsDir, 'project.json'));
  assert.throws(() => readProject(docsDir), /JSON 文档路径无效/);
});

test('testOwnership is preserved in the ProjectModel and malformed indexes are rejected', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'test-ownership-project-model-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const docsDir = path.join(root, '.Alpha_Workspace');
  fs.mkdirSync(docsDir, { recursive: true });
  const project = JSON.parse(fs.readFileSync(path.join(fixturesRoot, 'valid', 'project.json'), 'utf8'));
  project.testOwnership = {
    'Backend ENV/test/example.test.mjs': {
      sha256: 'a'.repeat(64),
      claims: [{
        owner: { kind: 'feature', aspect: 'Backend ENV.Workspace.Project reading', groupTitle: 'Project discovery', featureSummary: 'List available projects' },
        tests: [{ name: 'list projects', ranges: [[1, 1]] }],
      }],
    },
  };
  const projectPath = path.join(docsDir, 'project.json');
  fs.writeFileSync(projectPath, JSON.stringify(project));

  const model = readProject(docsDir);
  assert.deepEqual(model.testOwnership, project.testOwnership);

  fs.writeFileSync(projectPath, JSON.stringify({ ...project, testOwnership: [] }));
  assert.throws(() => readProject(docsDir), /testOwnership 必须为对象/);
});
