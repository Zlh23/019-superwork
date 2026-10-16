import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { createBackendServer } from '../../src/Gateway/server.ts';
import { PROJECTS_ROOT } from '../../src/Workspace/catalogRoot.ts';

async function startServer(t) {
  const app = createBackendServer();
  const clients = new Set();
  await new Promise(resolve => app.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    await Promise.all([...clients].map(client => client.close()));
    await new Promise(resolve => app.close(resolve));
  });
  return { origin: `http://127.0.0.1:${app.address().port}`, clients };
}

async function connect(origin, clients) {
  const client = new Client({ name: 'backend-tests', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${origin}/mcp`)));
  clients.add(client);
  return client;
}

function makeProject(t, { source = false } = {}) {
  const name = `mcp-fixture-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const projectDir = path.join(PROJECTS_ROOT, name);
  const docsDir = path.join(projectDir, '_docs');
  fs.mkdirSync(docsDir, { recursive: true });
  const owners = {};
  if (source) {
    const sourcePath = 'Backend ENV/src/Gateway/fixture.ts';
    fs.mkdirSync(path.dirname(path.join(projectDir, sourcePath)), { recursive: true });
    fs.writeFileSync(path.join(projectDir, sourcePath), 'export const fixture = true;\n');
    owners[sourcePath] = ['Backend ENV//Gateway//Base Gateway'];
  }
  const data = {
    schemaVersion: 3,
    name,
    summaryMarkdown: name,
    sourceOwnership: owners,
    environments: [{
      name: 'Backend ENV',
      introMarkdown: 'Backend description',
      domains: [{
        name: 'Gateway',
        introMarkdown: 'Gateway description',
        aspects: [{
          aspect: 'Base Gateway',
          featureGroups: [{ title: 'Reading', features: [{ summary: 'Read project data', descriptionMarkdown: 'Return the selected project snapshot.' }] }],
          implementedInterfaces: [],
        }],
        interfaces: [],
      }],
    }],
  };
  fs.writeFileSync(path.join(docsDir, 'project.json'), JSON.stringify(data, null, 2));
  t.after(() => fs.rmSync(projectDir, { recursive: true, force: true }));
  return { name, projectDir, data };
}

async function call(client, name, args) {
  const result = await client.callTool({ name, arguments: args });
  return {
    ...result,
    value: !result.isError && result.content?.[0]?.type === 'text' ? JSON.parse(result.content[0].text) : null,
  };
}

test('keeps existing read-only project routes available', async t => {
  const { origin } = await startServer(t);
  const response = await fetch(`${origin}/api/projects`);
  assert.equal(response.status, 200);
  assert.ok((await response.json()).projects.includes('010-my-ai-workspace'));
});

test('MCP uses Streamable HTTP and exposes one action-based tool per scope', async t => {
  const { origin, clients } = await startServer(t);
  const client = await connect(origin, clients);
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map(tool => tool.name).sort(), ['aspect', 'domain', 'environment', 'source_ownership']);
  assert.equal(tools.find(tool => tool.name === 'aspect').inputSchema.properties.action.enum.join(','), 'list,read,search,create,update,delete');
  assert.equal(tools.find(tool => tool.name === 'environment').inputSchema.properties.action.enum.join(','), 'list,read,create,update,delete,configure');
  assert.ok(tools.filter(tool => !['aspect', 'environment'].includes(tool.name)).every(tool => tool.inputSchema.properties.action.enum.join(',') === 'list,read,create,update,delete'));
  assert.ok(tools.every(tool => !('aspectId' in tool.inputSchema.properties)));
  const aspectFields = tools.find(tool => tool.name === 'aspect').inputSchema.properties;
  assert.ok(['path', 'implementedInterface', 'featureGroups', 'interfaces'].every(field => field in aspectFields));
  assert.ok(['environment', 'domain', 'title'].every(field => !(field in aspectFields)));
});

test('MCP supports concurrent Agent sessions and reconnects after a client closes', async t => {
  const { origin, clients } = await startServer(t);
  const first = await connect(origin, clients);
  const second = await connect(origin, clients);

  assert.equal((await first.listTools()).tools.length, 4);
  assert.equal((await second.listTools()).tools.length, 4);
  const secondRead = await call(second, 'environment', { project: '010-my-ai-workspace', action: 'list' });
  assert.notEqual(secondRead.isError, true);
  assert.ok(Array.isArray(secondRead.value));
  assert.ok(secondRead.value[0].introMarkdown);
  assert.ok(secondRead.value[0].domains[0].introMarkdown);

  await first.close();
  const replacement = await connect(origin, clients);
  assert.equal((await replacement.listTools()).tools.length, 4);
  const replacementRead = await call(replacement, 'environment', { project: '010-my-ai-workspace', action: 'list' });
  assert.notEqual(replacementRead.isError, true);
  assert.ok(Array.isArray(replacementRead.value));
});

test('Environment, Domain, and Aspect tools read, create, update, and cascade-delete document data', async t => {
  const { origin, clients } = await startServer(t);
  const project = makeProject(t);
  const client = await connect(origin, clients);

  const configured = await call(client, 'environment', {
    action: 'configure', project: project.name, versionLabel: 'Beta 2.4',
  });
  assert.equal(configured.value.updated.versionLabel, 'Beta 2.4');
  const snapshot = await fetch(`${origin}/api/project?name=${project.name}`).then(response => response.json());
  assert.equal(snapshot.projectVersionLabel, 'Beta 2.4');

  const missingEnvironmentPath = await call(client, 'environment', { project: project.name, action: 'read' });
  assert.equal(missingEnvironmentPath.isError, true);
  assert.match(missingEnvironmentPath.content[0].text, /path/);
  const splitAspectPath = await call(client, 'aspect', { project: project.name, action: 'read', path: 'Backend ENV', });
  assert.equal(splitAspectPath.isError, true);
  assert.match(splitAspectPath.content[0].text, /path 必须/);

  const createdEnv = await call(client, 'environment', {
    action: 'create',
    project: project.name, path: 'UI ENV', introMarkdown: 'UI services communicate over HTTP.',
  });
  assert.equal(createdEnv.isError, undefined);
  assert.equal((await call(client, 'environment', { project: project.name, action: 'read', path: 'UI ENV' })).value.introMarkdown,
    'UI services communicate over HTTP.');
  await call(client, 'environment', { project: project.name, action: 'update', path: 'UI ENV', introMarkdown: 'Updated UI description.' });

  await call(client, 'domain', {
    action: 'create',
    project: project.name, path: 'UI ENV//Documents', introMarkdown: 'Document reading.',
  });
  const domainList = await call(client, 'domain', { project: project.name, action: 'list', path: 'UI ENV' });
  assert.equal(domainList.value.length, 1);
  assert.equal(domainList.value[0].introMarkdown, 'Document reading.');
  assert.equal((await call(client, 'domain', { project: project.name, action: 'read', path: 'UI ENV//Documents' })).value.introMarkdown,
    'Document reading.');
  await call(client, 'domain', {
    action: 'update',
    project: project.name, path: 'UI ENV//Documents', introMarkdown: 'Updated domain description.',
  });

  await call(client, 'aspect', {
    action: 'create',
    project: project.name, path: 'UI ENV//Documents//Document reading',
    featureGroups: [{ title: 'Navigation', features: [{ summary: 'Read documents in order', descriptionMarkdown: 'The client reads the selected project hierarchy.' }] }],
    interfaces: [{ sig: 'read()', markdown: '# read\nReturns a document.' }],
  });
  const aspectList = await call(client, 'aspect', {
    project: project.name, action: 'list', path: 'UI ENV//Documents',
  });
  assert.equal(aspectList.value.length, 1);
  assert.match(aspectList.value[0].descriptionMarkdown, /Read documents in order/);
  const aspect = await call(client, 'aspect', {
    action: 'read',
    project: project.name, path: 'UI ENV//Documents//Document reading',
  });
  assert.deepEqual(aspect.value.featureGroups[0].features, [{ summary: 'Read documents in order', descriptionMarkdown: 'The client reads the selected project hierarchy.' }]);
  assert.equal(aspect.value.interfaces[0].markdown, '# read\nReturns a document.');
  const search = await call(client, 'aspect', { project: project.name, action: 'search', implementedInterface: 'read()' });
  assert.deepEqual(search.value.matches.map(match => match.path), ['UI ENV//Documents//Document reading']);
  assert.equal(search.value.matches[0].interface.markdown, '# read\nReturns a document.');
  await call(client, 'aspect', {
    action: 'update',
    project: project.name, path: 'UI ENV//Documents//Document reading',
    featureGroups: [{ title: 'Navigation', features: [
      { summary: 'Read documents', descriptionMarkdown: 'The client loads content for the selected project.' },
      { summary: 'Restore location', descriptionMarkdown: 'A valid saved Focus is restored after reload.' },
    ] }],
    interfaces: [{ sig: 'readUpdated()', markdown: '# readUpdated\nReturns an updated document.' }],
  });
  const updatedAspect = await call(client, 'aspect', {
    action: 'read',
    project: project.name, path: 'UI ENV//Documents//Document reading',
  });
  assert.equal(updatedAspect.value.featureGroups[0].features.length, 2);
  assert.equal(updatedAspect.value.interfaces[0].sig, 'readUpdated()');

  await call(client, 'aspect', {
    action: 'delete',
    project: project.name, path: 'UI ENV//Documents//Document reading',
  });
  await call(client, 'domain', { action: 'delete', project: project.name, path: 'UI ENV//Documents' });
  await call(client, 'environment', { action: 'delete', project: project.name, path: 'UI ENV' });
  const saved = JSON.parse(fs.readFileSync(path.join(project.projectDir, '_docs/project.json'), 'utf8'));
  assert.deepEqual(saved.environments.map(environment => environment.name), ['Backend ENV']);
});

test('source ownership tools edit mappings but reject any change that leaves code unclaimed', async t => {
  const { origin, clients } = await startServer(t);
  const project = makeProject(t, { source: true });
  const client = await connect(origin, clients);
  const sourcePath = 'Backend ENV/src/Gateway/fixture.ts';
  const created = await call(client, 'source_ownership', { action: 'read', project: project.name, path: sourcePath });
  assert.deepEqual(created.value.aspects, ['Backend ENV//Gateway//Base Gateway']);
  const extraPath = 'Backend ENV/src/Gateway/extra.ts';
  fs.writeFileSync(path.join(project.projectDir, extraPath), 'export const extra = true;\n');
  const mappingCreated = await call(client, 'source_ownership', {
    action: 'create',
    project: project.name, path: extraPath, aspects: ['Backend ENV//Gateway//Base Gateway'],
  });
  assert.deepEqual(mappingCreated.value.created.aspects, ['Backend ENV//Gateway//Base Gateway']);
  await call(client, 'aspect', {
    action: 'create',
    project: project.name, path: 'Backend ENV//Gateway//Second Aspect',
  });
  const mappingUpdated = await call(client, 'source_ownership', {
    action: 'update',
    project: project.name, path: extraPath, aspects: ['Backend ENV//Gateway//Base Gateway', 'Backend ENV//Gateway//Second Aspect'],
  });
  assert.equal(mappingUpdated.isError, undefined);
  const ownershipList = await call(client, 'source_ownership', { project: project.name, action: 'list' });
  const listedSource = ownershipList.value.find(item => item.path === extraPath);
  assert.ok(listedSource);
  assert.match(listedSource.aspects[0].descriptionMarkdown, /Read project data/);
  assert.equal((await call(client, 'source_ownership', { action: 'read', project: project.name, path: extraPath })).value.aspects.length, 2);
  const mappingDeleted = await call(client, 'source_ownership', {
    action: 'delete',
    project: project.name, path: extraPath, aspect: 'Backend ENV//Gateway//Second Aspect',
  });
  assert.equal(mappingDeleted.isError, undefined);
  assert.deepEqual((await call(client, 'source_ownership', { action: 'read', project: project.name, path: extraPath })).value.aspects,
    ['Backend ENV//Gateway//Base Gateway']);
  const rejected = await call(client, 'source_ownership', {
    action: 'delete',
    project: project.name, path: sourcePath, aspect: 'Backend ENV//Gateway//Base Gateway',
  });
  assert.equal(rejected.isError, true);
  assert.match(rejected.content[0].text, /未被任何 Aspect 认领/);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(project.projectDir, '_docs/project.json'), 'utf8')).sourceOwnership[sourcePath],
    ['Backend ENV//Gateway//Base Gateway']);
  assert.ok(fs.existsSync(path.join(project.projectDir, sourcePath)), 'source code remains untouched');
});

test('interface search returns its Aspect path, Feature Groups, README, and claimed source', async t => {
  const { origin, clients } = await startServer(t);
  const project = makeProject(t, { source: true });
  const client = await connect(origin, clients);
  const domain = project.data.environments[0].domains[0];
  domain.aspects[0].implementedInterfaces = ['compile(input)'];
  domain.interfaces = [{ sig: 'compile(input)', markdown: '# compile(input)\nBuilds the requested output.' }];
  fs.writeFileSync(path.join(project.projectDir, '_docs/project.json'), JSON.stringify(project.data, null, 2));

  const found = await call(client, 'aspect', {
    action: 'search', project: project.name, implementedInterface: 'compile(input)',
  });
  assert.deepEqual(found.value, {
    implementedInterface: 'compile(input)',
    matches: [{
      path: 'Backend ENV//Gateway//Base Gateway',
      aspect: 'Base Gateway',
      featureGroups: project.data.environments[0].domains[0].aspects[0].featureGroups,
      interface: { sig: 'compile(input)', markdown: '# compile(input)\nBuilds the requested output.' },
      sourcePaths: ['Backend ENV/src/Gateway/fixture.ts'],
    }],
  });
  const missing = await call(client, 'aspect', {
    action: 'search', project: project.name, implementedInterface: 'notImplemented()',
  });
  assert.deepEqual(missing.value.matches, []);
});

test('deleting a document whose Aspect owns source files fails without editing docs or source', async t => {
  const { origin, clients } = await startServer(t);
  const project = makeProject(t, { source: true });
  const client = await connect(origin, clients);
  const before = fs.readFileSync(path.join(project.projectDir, '_docs/project.json'), 'utf8');
  const removed = await call(client, 'aspect', {
    action: 'delete',
    project: project.name, path: 'Backend ENV//Gateway//Base Gateway',
  });
  assert.equal(removed.isError, true);
  assert.match(removed.content[0].text, /源码映射的 Aspect 不存在/);
  assert.equal(fs.readFileSync(path.join(project.projectDir, '_docs/project.json'), 'utf8'), before);
  assert.ok(fs.existsSync(path.join(project.projectDir, 'Backend ENV/src/Gateway/fixture.ts')));
});

test('MCP rejects non-loopback Host and Origin headers', async t => {
  const { origin } = await startServer(t);
  const response = await fetch(`${origin}/mcp`, {
    method: 'POST',
    headers: { origin: 'http://attacker.example', 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {
      protocolVersion: '2025-11-05', capabilities: {}, clientInfo: { name: 'test', version: '1' },
    } }),
  });
  assert.equal(response.status, 403);
});
