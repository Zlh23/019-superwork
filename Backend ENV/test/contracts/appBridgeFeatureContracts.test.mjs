import test from 'node:test';
import assert from 'node:assert/strict';
import { loadProject } from '../../src/Workspace/loadProject.ts';
import { listProjectTags, loadProjectAtTag } from '../../src/Workspace/projectHistory.ts';

const projectName = '010-my-alpha-workspace';
const snapshot = () => {
  const result = loadProject(projectName);
  assert.equal(result.status, 200, result.body?.error);
  return result.body;
};

test('ProjectSnapshotDTO contains the current project snapshot and ownership indexes', () => {
  const current = snapshot();
  assert.match(current.version, /^Alpha \d+\.\d+\.\d{3}$/);
  assert.equal(current.projectVersionLabel, current.version);
  assert.equal(typeof current.projectVersionLabel, 'string');
  assert.ok(Array.isArray(current.environments));
  assert.ok(current.projectDoc && typeof current.projectDoc.markdown === 'string');
  assert.ok(current.sourceOwnership && typeof current.sourceOwnership === 'object');
  assert.ok(current.testOwnership && typeof current.testOwnership === 'object');
});

test('pre-migration Alpha tags are excluded from version comparison', () => {
  const catalog = listProjectTags(projectName);
  assert.equal(catalog.status, 200, catalog.body?.error);
  assert.equal(catalog.body.tags.includes('alpha-1.0.000'), false);
  assert.ok(catalog.body.tags.length > 0);
  for (const tag of catalog.body.tags) assert.equal(loadProjectAtTag(projectName, tag).status, 200, `${tag} must use the current schema`);
});

test('EnvironmentDoc carries its overview and child Domains', () => {
  const current = snapshot();
  const environment = current.environments.find(item => item.name === 'Backend ENV');
  assert.ok(environment);
  assert.equal(typeof environment.file, 'string');
  assert.ok(environment.file.length > 0);
  assert.ok(environment.overview);
  assert.ok(environment.parts.domains.some(domain => domain.name === 'Gateway'));
});

test('EnvironmentOverview provides description, dependencies, communication and startup', () => {
  const environment = snapshot().environments.find(item => item.name === 'Backend ENV');
  for (const field of ['description', 'dependencies', 'communication', 'startup']) {
    assert.equal(typeof environment.overview[field], 'string', `${field} must be present as text`);
    assert.ok(environment.overview[field].trim().length > 0, `${field} must be documented`);
  }
  assert.deepEqual(environment.parts.overview, environment.overview);
});

test('project snapshots expose every Environment overview section to the reader', () => {
  const current = snapshot();
  const environment = current.environments.find(item => item.name === 'Backend ENV');
  assert.ok(environment);
  for (const section of ['description', 'dependencies', 'communication', 'startup']) {
    assert.equal(environment.parts.overview[section], environment.overview[section]);
  }
});

test('EnvDomain exposes its name, introduction and document collection', () => {
  const environment = snapshot().environments.find(item => item.name === 'Backend ENV');
  const domain = environment.parts.domains.find(item => item.name === 'Gateway');
  assert.ok(domain);
  assert.equal(typeof domain.intro, 'string');
  assert.ok(Array.isArray(domain.documents));
  assert.ok(domain.documents.some(document => document.aspect === 'MCP'));
  assert.equal(domain.documents.some(document => document.aspect === 'Domain'), false);
  assert.equal(domain.externalInterfaces.length, 12);
});

test('DomainDocumentFile exposes the Aspect path and Markdown document', () => {
  const environment = snapshot().environments.find(item => item.name === 'Backend ENV');
  const gateway = environment.parts.domains.find(item => item.name === 'Gateway');
  const document = gateway.documents.find(item => item.aspect === 'MCP');
  assert.ok(document);
  assert.equal(document.path, 'Backend ENV.Gateway.MCP');
  assert.equal(typeof document.markdown, 'string');
  assert.ok(document.markdown.length > 0);
});

test('DesignReading exposes Feature Groups and Interface Features for an Aspect', () => {
  const environment = snapshot().environments.find(item => item.name === 'Backend ENV');
  const gateway = environment.parts.domains.find(item => item.name === 'Gateway');
  const document = gateway.documents.find(item => item.aspect === 'MCP');
  assert.ok(document);
  assert.ok(Array.isArray(document.reading.featureGroups));
  assert.ok(document.reading.featureGroups.some(group => group.title === 'Interface' && group.features.length > 0));
});

test('Feature Group names do not change Feature or source owner shape', async () => {
  const { readFileSync } = await import('node:fs');
  const { createRequire } = await import('node:module');
  const require = createRequire(import.meta.url);
  const { parse } = require('yaml');
  const spec = parse(readFileSync(new URL('../../../.Alpha_Workspace/bridge/app-bridge.openapi.yaml', import.meta.url), 'utf8'));
  const schemas = spec.components.schemas;
  assert.equal(Object.hasOwn(schemas, 'FeatureState'), false);
  assert.equal(Object.hasOwn(schemas.Feature.properties, 'state'), false);
  assert.equal(schemas.SourceOwnershipRecord.properties.claims.items.properties.owner.properties.kind.const, 'feature');
  assert.equal(Object.hasOwn(schemas.SourceOwnershipRecord.properties.claims.items.properties.owner, 'oneOf'), false);
});

test('VersionHistoryDTO carries project rules and version entries', () => {
  const history = snapshot().versionHistory;
  assert.ok(history);
  assert.ok(Array.isArray(history.agentRules));
  assert.ok(Array.isArray(history.entries));
  assert.ok(history.entries.some(entry => typeof entry.version === 'string' && Array.isArray(entry.changes)));
});
