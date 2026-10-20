import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createServer as createHttpServer } from 'node:http';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { createBackendServer } from '../../src/Gateway/server.ts';
import { PROJECTS_ROOT } from '../../src/Workspace/catalogRoot.ts';

function createProject(t, { demo = false, semantic = false } = {}) {
  const name = `mcp-tools-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const projectDir = path.join(PROJECTS_ROOT, name);
  const overview = { description: 'Backend API', dependencies: 'Node.js', communication: 'HTTP and MCP', startup: 'npm start' };
  const environments = [{
    name: 'Backend ENV', overview, domains: [{
      name: 'Gateway', introMarkdown: 'Public tool boundary.', aspects: [{
        aspect: 'Search', featureGroups: [{ title: 'Retrieval', features: [{
          summary: semantic ? '任务队列按优先级执行' : 'Find project features by keyword',
          descriptionMarkdown: semantic ? 'borealis-anchor establishes the retrieval target.' : 'Search returns concise project documentation matches.',
        }] }],
      }],
    }],
  }];
  if (demo) environments.push({ name: 'Demo ENV', scope: 'demo', overview: { ...overview, description: 'Demo API' }, domains: [] });
  const docsDir = path.join(projectDir, '.Alpha_Workspace');
  fs.mkdirSync(docsDir, { recursive: true });
  fs.writeFileSync(path.join(docsDir, 'project.json'), JSON.stringify({
    schemaVersion: 5,
    name,
    summaryMarkdown: 'Tool contract test project.',
    sourceOwnership: {},
    versionHistory: { agentRules: ['Use the current interface contract.'], entries: [{ version: 'Alpha 1.2', tag: 'alpha-1.2.000', title: 'Initial', changes: ['Add a project feature.'], agentGuidance: ['Read the current contract.'] }] },
    environments,
  }, null, 2));
  t.after(() => fs.rmSync(projectDir, { recursive: true, force: true }));
  return { name, projectDir };
}

async function connect(t, project) {
  const server = createBackendServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const client = new Client({ name: 'mcp-tool-contract-tests', version: '1.0.0' });
  const origin = `http://127.0.0.1:${server.address().port}`;
  await client.connect(new StreamableHTTPClientTransport(new URL(`${origin}/mcp`)));
  t.after(async () => {
    await client.close();
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  });
  return { client, project, origin };
}

async function call(client, name, arguments_) {
  const response = await client.callTool({ name, arguments: arguments_ });
  return { ...response, value: !response.isError && response.content?.[0]?.type === 'text' ? JSON.parse(response.content[0].text) : null };
}

test('status returns state diagnostics for the selected target', async (t) => {
  const project = createProject(t, { demo: true });
  const { client } = await connect(t, project);
  const result = await call(client, 'status', { project: project.name, target: 'main' });
  assert.equal(result.isError, undefined);
  assert.equal(result.value.target, 'main');
  assert.ok(Array.isArray(result.value.warnings));
  assert.doesNotMatch(result.value.warnings.join('\n'), /Demo ENV/);
});

test('state returns the same target-scoped diagnostic shape', async (t) => {
  const project = createProject(t, { demo: true });
  const { client } = await connect(t, project);
  const result = await call(client, 'state', { project: project.name, target: 'demo' });
  assert.equal(result.isError, undefined);
  assert.equal(result.value.target, 'demo');
  assert.ok(Array.isArray(result.value.warnings));
  assert.match(result.value.warnings.join('\n'), /Demo ENV/);
  assert.doesNotMatch(result.value.warnings.join('\n'), /Backend ENV/);
});

test('environment list returns scoped overview fields and child domains', async (t) => {
  const project = createProject(t, { demo: true });
  const { client } = await connect(t, project);
  const result = await call(client, 'environment', { project: project.name, action: 'list', target: 'main' });
  assert.equal(result.isError, undefined);
  assert.deepEqual(result.value.map((environment) => environment.name), ['Backend ENV']);
  assert.deepEqual(result.value[0].overview, { description: 'Backend API', dependencies: 'Node.js', communication: 'HTTP and MCP', startup: 'npm start' });
  assert.deepEqual(result.value[0].domains.map((domain) => domain.name), ['Gateway']);
});

test('domain list returns summaries for the selected Environment', async (t) => {
  const project = createProject(t);
  const { client } = await connect(t, project);
  const result = await call(client, 'domain', { project: project.name, action: 'list', path: 'Backend ENV' });
  assert.equal(result.isError, undefined);
  assert.deepEqual(result.value.map((domain) => [domain.name, domain.introMarkdown]), [['Gateway', 'Public tool boundary.']]);
});

test('search returns bounded keyword matches with the requested entity details', async (t) => {
  const project = createProject(t);
  const { client } = await connect(t, project);
  const result = await call(client, 'search', { project: project.name, query: 'keyword matches', types: ['feature'], limit: 1 });
  assert.equal(result.isError, undefined);
  assert.equal(result.value.retrievalMode, 'keyword');
  assert.equal(result.value.returned, 1);
  assert.equal(result.value.results[0].feature.summary, 'Find project features by keyword');
  assert.ok(result.value.results[0].feature.descriptionMarkdown.includes('concise'));
});

test('search uses the local Embedding API to find a semantic-only Feature', async (t) => {
  const previous = {
    base: process.env.ALPHA_EMBEDDING_BASE_URL,
    cache: process.env.ALPHA_EMBEDDING_CACHE_DIR,
    timeout: process.env.ALPHA_EMBEDDING_TIMEOUT_MS,
    batch: process.env.ALPHA_EMBEDDING_BATCH_SIZE,
    key: process.env.ALPHA_EMBEDDING_API_KEY,
  };
  const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mcp-search-cache-'));
  const embeddingServer = createHttpServer(async (request, response) => {
    if (request.url === '/health') {
      response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ ready: true }));
      return;
    }
    if (request.url === '/info') {
      response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ model: 'Qwen/Qwen3-Embedding-4B', revision: 'mcp-test-revision', dimensions: 2560 }));
      return;
    }
    let raw = '';
    for await (const chunk of request) raw += chunk;
    const body = JSON.parse(raw);
    const inputs = Array.isArray(body.input) ? body.input : [body.input];
    const vectors = inputs.map((value) => {
      const vector = Array(2560).fill(0);
      vector[body.input_type === 'query' || value.includes('borealis-anchor') ? 0 : 1] = 1;
      return vector;
    });
    response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ data: vectors.map((embedding, index) => ({ index, embedding })) }));
  });
  await new Promise((resolve) => embeddingServer.listen(0, '127.0.0.1', resolve));
  process.env.ALPHA_EMBEDDING_BASE_URL = `http://127.0.0.1:${embeddingServer.address().port}`;
  process.env.ALPHA_EMBEDDING_CACHE_DIR = cacheDir;
  process.env.ALPHA_EMBEDDING_TIMEOUT_MS = '1000';
  process.env.ALPHA_EMBEDDING_BATCH_SIZE = '8';
  delete process.env.ALPHA_EMBEDDING_API_KEY;
  t.after(async () => {
    await new Promise((resolve, reject) => embeddingServer.close((error) => error ? reject(error) : resolve()));
    fs.rmSync(cacheDir, { recursive: true, force: true });
    for (const [key, value] of Object.entries({
      ALPHA_EMBEDDING_BASE_URL: previous.base,
      ALPHA_EMBEDDING_CACHE_DIR: previous.cache,
      ALPHA_EMBEDDING_TIMEOUT_MS: previous.timeout,
      ALPHA_EMBEDDING_BATCH_SIZE: previous.batch,
      ALPHA_EMBEDDING_API_KEY: previous.key,
    })) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  });
  const project = createProject(t, { semantic: true });
  const { client } = await connect(t, project);
  const result = await call(client, 'search', { project: project.name, query: 'lunar aperture', types: ['feature'], limit: 1 });
  assert.equal(result.isError, undefined);
  assert.equal(result.value.retrievalMode, 'hybrid');
  assert.equal(result.value.results[0].matchedField, 'semantic');
  assert.equal(result.value.results[0].feature.summary, '任务队列按优先级执行');
});

test('version_history reads and searches a persisted version by its full label', async (t) => {
  const project = createProject(t);
  const { client } = await connect(t, project);
  const history = await call(client, 'version_history', { project: project.name, action: 'read' });
  assert.equal(history.isError, undefined);
  assert.equal(history.value.entries.length, 1);
  const entry = await call(client, 'version_history', { project: project.name, action: 'search', version: ' Alpha 1.2 ' });
  assert.equal(entry.isError, undefined);
  assert.equal(entry.value.version, 'Alpha 1.2');
  assert.equal(entry.value.title, 'Initial');
});
