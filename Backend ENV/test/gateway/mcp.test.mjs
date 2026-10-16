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
    owners[sourcePath] = ['Backend ENV/Gateway/base.md'];
  }
  const data = {
    schemaVersion: 1,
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
          id: 'base.md', title: 'Base Gateway',
          featureGroups: [{ title: 'Reading', features: ['Read project data'] }],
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

test('MCP uses Streamable HTTP and exposes CRUD tools at all four scopes', async t => {
  const { origin, clients } = await startServer(t);
  const client = await connect(origin, clients);
  const { tools } = await client.listTools();
  assert.equal(tools.length, 20);
  for (const name of [
    'environment_read', 'environment_create', 'environment_update', 'environment_delete',
    'domain_read', 'domain_create', 'domain_update', 'domain_delete',
    'aspect_read', 'aspect_create', 'aspect_update', 'aspect_delete',
    'source_ownership_read', 'source_ownership_create', 'source_ownership_update', 'source_ownership_delete',
  ]) assert.ok(tools.some(tool => tool.name === name), `missing ${name}`);
});

test('Environment, Domain, and Aspect tools read, create, update, and cascade-delete document data', async t => {
  const { origin, clients } = await startServer(t);
  const project = makeProject(t);
  const client = await connect(origin, clients);

  const createdEnv = await call(client, 'environment_create', {
    project: project.name, name: 'UI ENV', introMarkdown: 'UI services communicate over HTTP.',
  });
  assert.equal(createdEnv.isError, undefined);
  assert.equal((await call(client, 'environment_read', { project: project.name, name: 'UI ENV' })).value.introMarkdown,
    'UI services communicate over HTTP.');
  await call(client, 'environment_update', { project: project.name, name: 'UI ENV', introMarkdown: 'Updated UI description.' });

  await call(client, 'domain_create', {
    project: project.name, environment: 'UI ENV', name: 'Documents', introMarkdown: 'Document reading.',
  });
  assert.equal((await call(client, 'domain_read', { project: project.name, environment: 'UI ENV', name: 'Documents' })).value.introMarkdown,
    'Document reading.');
  await call(client, 'domain_update', {
    project: project.name, environment: 'UI ENV', name: 'Documents', introMarkdown: 'Updated domain description.',
  });

  await call(client, 'aspect_create', {
    project: project.name, environment: 'UI ENV', domain: 'Documents', aspectId: 'reading.md', title: 'Document reading',
    featureGroups: [{ title: 'Navigation', features: ['Read documents in order'] }],
    interfaces: [{ sig: 'read()', markdown: '# read\nReturns a document.' }],
  });
  const aspect = await call(client, 'aspect_read', {
    project: project.name, environment: 'UI ENV', domain: 'Documents', aspectId: 'reading.md',
  });
  assert.deepEqual(aspect.value.featureGroups[0].features, ['Read documents in order']);
  assert.equal(aspect.value.interfaces[0].markdown, '# read\nReturns a document.');
  await call(client, 'aspect_update', {
    project: project.name, environment: 'UI ENV', domain: 'Documents', aspectId: 'reading.md',
    featureGroups: [{ title: 'Navigation', features: ['Read documents', 'Restore location'] }],
  });
  assert.equal((await call(client, 'aspect_read', {
    project: project.name, environment: 'UI ENV', domain: 'Documents', aspectId: 'reading.md',
  })).value.featureGroups[0].features.length, 2);

  await call(client, 'aspect_delete', {
    project: project.name, environment: 'UI ENV', domain: 'Documents', aspectId: 'reading.md',
  });
  await call(client, 'domain_delete', { project: project.name, environment: 'UI ENV', name: 'Documents' });
  await call(client, 'environment_delete', { project: project.name, name: 'UI ENV' });
  const saved = JSON.parse(fs.readFileSync(path.join(project.projectDir, '_docs/project.json'), 'utf8'));
  assert.deepEqual(saved.environments.map(environment => environment.name), ['Backend ENV']);
});

test('source ownership tools edit mappings but reject any change that leaves code unclaimed', async t => {
  const { origin, clients } = await startServer(t);
  const project = makeProject(t, { source: true });
  const client = await connect(origin, clients);
  const sourcePath = 'Backend ENV/src/Gateway/fixture.ts';
  const created = await call(client, 'source_ownership_read', { project: project.name, path: sourcePath });
  assert.deepEqual(created.value.aspects, ['Backend ENV/Gateway/base.md']);
  const extraPath = 'Backend ENV/src/Gateway/extra.ts';
  fs.writeFileSync(path.join(project.projectDir, extraPath), 'export const extra = true;\n');
  const mappingCreated = await call(client, 'source_ownership_create', {
    project: project.name, path: extraPath, aspects: ['Backend ENV/Gateway/base.md'],
  });
  assert.deepEqual(mappingCreated.value.created.aspects, ['Backend ENV/Gateway/base.md']);
  await call(client, 'aspect_create', {
    project: project.name, environment: 'Backend ENV', domain: 'Gateway', aspectId: 'second.md', title: 'Second Aspect',
  });
  const mappingUpdated = await call(client, 'source_ownership_update', {
    project: project.name, path: extraPath, aspects: ['Backend ENV/Gateway/base.md', 'Backend ENV/Gateway/second.md'],
  });
  assert.equal(mappingUpdated.isError, undefined);
  assert.equal((await call(client, 'source_ownership_read', { project: project.name, path: extraPath })).value.aspects.length, 2);
  const mappingDeleted = await call(client, 'source_ownership_delete', {
    project: project.name, path: extraPath, aspectId: 'Backend ENV/Gateway/second.md',
  });
  assert.equal(mappingDeleted.isError, undefined);
  assert.deepEqual((await call(client, 'source_ownership_read', { project: project.name, path: extraPath })).value.aspects,
    ['Backend ENV/Gateway/base.md']);
  const rejected = await call(client, 'source_ownership_delete', {
    project: project.name, path: sourcePath, aspectId: 'Backend ENV/Gateway/base.md',
  });
  assert.equal(rejected.isError, true);
  assert.match(rejected.content[0].text, /未被任何 Aspect 认领/);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(project.projectDir, '_docs/project.json'), 'utf8')).sourceOwnership[sourcePath],
    ['Backend ENV/Gateway/base.md']);
  assert.ok(fs.existsSync(path.join(project.projectDir, sourcePath)), 'source code remains untouched');
});

test('deleting a document whose Aspect owns source files fails without editing docs or source', async t => {
  const { origin, clients } = await startServer(t);
  const project = makeProject(t, { source: true });
  const client = await connect(origin, clients);
  const before = fs.readFileSync(path.join(project.projectDir, '_docs/project.json'), 'utf8');
  const removed = await call(client, 'aspect_delete', {
    project: project.name, environment: 'Backend ENV', domain: 'Gateway', aspectId: 'base.md',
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
