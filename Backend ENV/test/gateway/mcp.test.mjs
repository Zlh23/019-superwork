import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { createServer as createHttpServer } from 'node:http';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { createBackendServer } from '../../src/Gateway/server.ts';
import { PROJECTS_ROOT } from '../../src/Workspace/catalogRoot.ts';
const { buildTestOwnershipIndex } = createRequire(import.meta.url)('../../src/FileRules/testOwnership.cjs');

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

async function connectHarness(origin, clients, project) {
  const client = new Client({ name: 'backend-harness-tests', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${origin}/harness-mcp?project=${encodeURIComponent(project)}`)));
  clients.add(client);
  return client;
}

async function connectTicketAgentProject(origin, clients, token) {
  const client = new Client({ name: 'ticket-agent-project-tests', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${origin}/harness-ticket-agent-project-mcp`), {
    requestInit: { headers: { authorization: `Bearer ${token}` } },
  }));
  clients.add(client);
  return client;
}

async function connectTicketAgentReleaseProject(origin, clients, token) {
  const client = new Client({ name: 'ticket-agent-release-project-tests', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${origin}/harness-ticket-agent-release-project-mcp`), {
    requestInit: { headers: { authorization: `Bearer ${token}` } },
  }));
  clients.add(client);
  return client;
}

function makeProject(t, { source = false } = {}) {
  const name = `mcp-fixture-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const projectDir = path.join(PROJECTS_ROOT, name);
  const docsDir = path.join(projectDir, '.Alpha_Workspace');
  fs.mkdirSync(docsDir, { recursive: true });
  const gitInit = spawnSync('git', ['init', '-q', projectDir], { encoding: 'utf8' });
  if (gitInit.status !== 0) throw new Error(gitInit.stderr || 'Could not initialize the Git fixture.');
  const owners = {};
  if (source) {
    const sourcePath = 'Backend ENV/src/Gateway/fixture.ts';
    fs.mkdirSync(path.dirname(path.join(projectDir, sourcePath)), { recursive: true });
    const content = 'export const fixture = true;\n';
    fs.writeFileSync(path.join(projectDir, sourcePath), content);
    owners[sourcePath] = {
      sha256: createHash('sha256').update(content).digest('hex'),
      claims: [{
        owner: { kind: 'feature', aspect: 'Backend ENV.Gateway.Base Gateway', groupTitle: 'Reading', featureSummary: 'Read project data' },
        ranges: [[1, 1]],
      }],
    };
  }
  const data = {
    schemaVersion: 6,
    name,
    summaryMarkdown: name,
    sourceOwnership: owners,
    environments: [{
      name: 'Backend ENV',
      overview: { dependencies: 'Backend dependencies', communication: 'Backend communication', startup: 'Backend startup' },
      domains: [{
        name: 'Gateway',
        introMarkdown: 'Gateway description',
        externalInterfaces: [],
        aspects: [{
          aspect: 'Base Gateway',
          featureGroups: [{ title: 'Reading', features: [{ summary: 'Read project data', descriptionMarkdown: 'Return the selected project snapshot.', isFuture: false }] }],
        }],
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
    warnings: result.content?.slice(1).filter(item => item.type === 'text').map(item => item.text) || [],
  };
}

async function startTicketAgentProjectServer(t, fixtureName, token = 'a'.repeat(64), ticketType = 'task') {
  const runtime = createHttpServer((request, response) => {
    if (request.method !== 'POST' || request.url !== '/api/harness' || request.headers['x-harness-ticket-agent-token'] !== token) {
      response.writeHead(403).end(JSON.stringify({ error: 'forbidden' }));
      return;
    }
    let body = '';
    request.on('data', chunk => { body += chunk; });
    request.on('end', () => {
      if (JSON.parse(body).action !== 'ticket-agent-project') {
        response.writeHead(400).end(JSON.stringify({ error: 'invalid action' }));
        return;
      }
      response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ project: fixtureName, ticketType }));
    });
  });
  await new Promise(resolve => runtime.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => runtime.close(resolve)));
  const app = createBackendServer({ harnessRuntimeUrl: `http://127.0.0.1:${runtime.address().port}` });
  const clients = new Set();
  await new Promise(resolve => app.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    await Promise.all([...clients].map(client => client.close()));
    await new Promise(resolve => app.close(resolve));
  });
  return { origin: `http://127.0.0.1:${app.address().port}`, clients, token };
}

test('keeps existing read-only project routes available', async t => {
  const { origin } = await startServer(t);
  const response = await fetch(`${origin}/api/projects`);
  assert.equal(response.status, 200);
  assert.ok((await response.json()).projects.includes('010-my-alpha-workspace'));
});

test('project initialize registers an existing empty project through MCP', async t => {
  const { origin, clients } = await startServer(t);
  const name = `mcp-initialize-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const projectDir = path.join(PROJECTS_ROOT, name);
  fs.mkdirSync(projectDir);
  t.after(() => fs.rmSync(projectDir, { recursive: true, force: true }));
  const client = await connect(origin, clients);

  const initialized = await call(client, 'project', {
    project: name,
    action: 'initialize',
    name: '初始化验收项目',
    summaryMarkdown: '用于验证 MCP 项目初始化接口。',
  });

  assert.notEqual(initialized.isError, true);
  assert.deepEqual(initialized.value, { project: name, name: '初始化验收项目', initialized: true });
  const document = JSON.parse(fs.readFileSync(path.join(projectDir, '.Alpha_Workspace', 'project.json'), 'utf8'));
  assert.equal(document.summaryMarkdown, '用于验证 MCP 项目初始化接口。');
  assert.deepEqual(document.environments, []);
});

test('MCP uses Streamable HTTP and exposes one action-based tool per resource', async t => {
  const { origin, clients } = await startServer(t);
  const client = await connect(origin, clients);
  const { tools } = await client.listTools();
  const toolNames = tools.map(tool => tool.name).sort();
  assert.ok(toolNames.includes('state'), 'state tool must be exposed');
  assert.ok(!toolNames.includes('status'), 'duplicate status alias must not be exposed');
  assert.ok(toolNames.includes('aspect'), 'aspect tool must be exposed');
  assert.equal(tools.find(tool => tool.name === 'aspect').inputSchema.properties.action.enum.join(','), 'list,read,search,create,update,delete');
  assert.equal(tools.find(tool => tool.name === 'environment').inputSchema.properties.action.enum.join(','), 'list,read,create,update,delete,configure');
  const actionBased = ['aspect', 'environment', 'domain', 'source_ownership', 'test_ownership'];
  assert.ok(tools.filter(tool => !actionBased.includes(tool.name) && tool.name !== 'version_history').every(tool => !(tool.inputSchema.properties?.action?.enum)));
  assert.ok(tools.filter(tool => actionBased.includes(tool.name)).every(tool => tool.inputSchema.properties.action.enum.join(',') === 'list,read,create,update,delete' || tool.name === 'aspect' || tool.name === 'environment'));
  assert.ok(tools.every(tool => !('aspectId' in tool.inputSchema.properties)));
  const aspectFields = tools.find(tool => tool.name === 'aspect').inputSchema.properties;
  assert.ok(['path', 'signature', 'featureGroups'].every(field => field in aspectFields));
  assert.ok(!('implementedInterface' in aspectFields) && !('interfaces' in aspectFields));
  assert.ok(['environment', 'domain', 'title'].every(field => !(field in aspectFields)));
});

test('Harness Backend MCP exposes the Backend tool catalog while remaining project-scoped', async t => {
  const { origin, clients } = await startServer(t);
  const fixture = makeProject(t);
  const client = await connectHarness(origin, clients, fixture.name);
  const externalClient = await connect(origin, clients);
  const { tools } = await client.listTools();
  const { tools: externalTools } = await externalClient.listTools();
  const toolNames = tools.map(tool => tool.name).sort();
  assert.deepEqual(toolNames, [...externalTools.map(tool => tool.name), 'read_document', 'read_source'].sort());
  assert.ok(toolNames.includes('project'));
  assert.ok(toolNames.includes('version_history'));
  const wrongProject = await client.callTool({ name: 'state', arguments: { project: 'another-project' } });
  assert.equal(wrongProject.isError, true);
  assert.match(wrongProject.content[0].text, /只允许访问项目/);
});

test('Ticket Agent project MCP exposes isolated source and bounded check tools', async t => {
  const { name } = makeProject(t);
  const { origin, clients, token } = await startTicketAgentProjectServer(t, name);
  const client = await connectTicketAgentProject(origin, clients, token);
  const { tools } = await client.listTools();
  const names = tools.map(tool => tool.name);
  assert.ok(names.includes('ticket_project_write_source'));
  assert.ok(names.includes('ticket_project_run_check'));
  assert.ok(tools.every(tool => !('project' in tool.inputSchema.properties)));
  assert.deepEqual(Object.keys(tools.find(tool => tool.name === 'ticket_project_write_source').inputSchema.properties).sort(), ['content', 'expectedSha256', 'path']);
  assert.deepEqual(Object.keys(tools.find(tool => tool.name === 'ticket_project_run_check').inputSchema.properties).sort(), ['environment', 'kind', 'testPath']);
});

test('Ticket Agent project MCP exposes only scoped project tools and hides project selection', async t => {
  const fixture = makeProject(t);
  const externalInterface = { summary: 'External API', descriptionMarkdown: 'Ticket Agent can maintain Domain interfaces.', isFuture: true };
  fixture.data.environments[0].domains[0].externalInterfaces = [externalInterface];
  fs.writeFileSync(path.join(fixture.projectDir, '.Alpha_Workspace', 'project.json'), JSON.stringify(fixture.data, null, 2));
  const token = 'a'.repeat(64);
  const runtime = createHttpServer((request, response) => {
    if (request.method !== 'POST' || request.url !== '/api/harness' || request.headers['x-harness-ticket-agent-token'] !== token) {
      response.writeHead(403).end(JSON.stringify({ error: 'forbidden' }));
      return;
    }
    let body = '';
    request.on('data', chunk => { body += chunk; });
    request.on('end', () => {
      if (JSON.parse(body).action !== 'ticket-agent-project') {
        response.writeHead(400).end(JSON.stringify({ error: 'invalid action' }));
        return;
      }
      response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ project: fixture.name }));
    });
  });
  await new Promise(resolve => runtime.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => runtime.close(resolve)));
  const app = createBackendServer({ harnessRuntimeUrl: `http://127.0.0.1:${runtime.address().port}` });
  const clients = new Set();
  await new Promise(resolve => app.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    await Promise.all([...clients].map(client => client.close()));
    await new Promise(resolve => app.close(resolve));
  });
  const origin = `http://127.0.0.1:${app.address().port}`;
  const unauthenticated = await fetch(`${origin}/harness-ticket-agent-project-mcp`);
  assert.equal(unauthenticated.status, 401);
  const client = await connectTicketAgentProject(origin, clients, token);
  const { tools } = await client.listTools();
  const names = tools.map(tool => tool.name).sort();
  assert.deepEqual(names, [
    'ticket_project_aspect', 'ticket_project_domain', 'ticket_project_read_document', 'ticket_project_read_source', 'ticket_project_run_check',
    'ticket_project_search', 'ticket_project_source_ownership', 'ticket_project_state', 'ticket_project_test_ownership', 'ticket_project_write_source',
  ]);
  assert.ok(tools.every(tool => !('project' in tool.inputSchema.properties)));
  for (const name of ['ticket_project_source_ownership', 'ticket_project_test_ownership']) {
    const schema = JSON.stringify(tools.find(tool => tool.name === name).inputSchema);
    assert.ok(!schema.includes('prefixItems'), `${name} must use Codex-compatible object ranges instead of tuple schemas`);
    assert.match(schema, /"start"/);
    assert.match(schema, /"end"/);
  }
  assert.deepEqual(tools.find(tool => tool.name === 'ticket_project_aspect').inputSchema.properties.action.enum, ['read', 'update']);
  const domainTool = tools.find(tool => tool.name === 'ticket_project_domain');
  assert.deepEqual(domainTool.inputSchema.properties.action.enum, ['read', 'update']);
  assert.deepEqual(Object.keys(domainTool.inputSchema.properties).sort(), ['action', 'externalInterfaces', 'path']);
  const domainRead = await call(client, 'ticket_project_domain', { action: 'read', path: 'Backend ENV.Gateway' });
  assert.equal(domainRead.isError, undefined);
  assert.deepEqual(domainRead.value.externalInterfaces, [externalInterface]);
  const updatedInterface = { ...externalInterface, descriptionMarkdown: 'Updated through the ticket scoped Domain MCP.' };
  const domainUpdate = await call(client, 'ticket_project_domain', { action: 'update', path: 'Backend ENV.Gateway', externalInterfaces: [updatedInterface] });
  assert.equal(domainUpdate.isError, undefined);
  const domainReadBack = await call(client, 'ticket_project_domain', { action: 'read', path: 'Backend ENV.Gateway' });
  assert.equal(domainReadBack.isError, undefined);
  assert.deepEqual(domainReadBack.value.externalInterfaces, [updatedInterface]);
  const forbiddenDomainCreate = await call(client, 'ticket_project_domain', { action: 'create', path: 'Backend ENV.NewDomain' });
  assert.ok(forbiddenDomainCreate.isError);
  const state = await call(client, 'ticket_project_state', {});
  assert.equal(state.isError, undefined);
  assert.equal(state.value.project, fixture.name);
});

test('version release tickets receive version MCP tools while ordinary tickets do not', async t => {
  const { name } = makeProject(t);
  const release = await startTicketAgentProjectServer(t, name, 'b'.repeat(64), 'version_release');
  const releaseClient = await connectTicketAgentReleaseProject(release.origin, release.clients, release.token);
  const releaseTools = (await releaseClient.listTools()).tools;
  const releaseNames = releaseTools.map(tool => tool.name).sort();
  assert.ok(releaseNames.includes('ticket_project_version_history'));
  assert.ok(releaseNames.includes('ticket_project_release_metadata'));
  assert.ok(releaseTools.every(tool => !('project' in tool.inputSchema.properties)));

  const history = await call(releaseClient, 'ticket_project_version_history', { action: 'read' });
  assert.equal(history.isError, undefined);
  assert.deepEqual(history.value, { agentRules: [], entries: [] });
  const metadata = await call(releaseClient, 'ticket_project_release_metadata', { action: 'read' });
  assert.equal(metadata.isError, undefined);
  assert.deepEqual(metadata.value, { versionLabel: '' });
  const savedLabel = await call(releaseClient, 'ticket_project_release_metadata', { action: 'update', versionLabel: 'Alpha 1.23.001' });
  assert.equal(savedLabel.isError, undefined);
  assert.deepEqual(savedLabel.value, { versionLabel: 'Alpha 1.23.001' });
  const savedHistory = await call(releaseClient, 'ticket_project_version_history', { action: 'replace', versionHistory: {
    agentRules: [], entries: [{ version: 'Alpha 1.23.001', title: 'Alpha 1.23.001', changes: ['发布版本更新工单功能。'], agentGuidance: [], tag: 'Alpha 1.23.001' }],
  } });
  assert.equal(savedHistory.isError, undefined);
  assert.equal(savedHistory.value.entries[0].version, 'Alpha 1.23.001');

  const ordinary = await startTicketAgentProjectServer(t, name, 'c'.repeat(64), 'task');
  const deniedRelease = await fetch(`${ordinary.origin}/harness-ticket-agent-release-project-mcp`, {
    headers: { authorization: `Bearer ${ordinary.token}` },
  });
  assert.equal(deniedRelease.status, 403, 'ordinary ticket credentials cannot open the release-only route');

  const ordinaryClient = await connectTicketAgentProject(ordinary.origin, ordinary.clients, ordinary.token);
  const ordinaryTools = (await ordinaryClient.listTools()).tools.map(tool => tool.name);
  assert.ok(!ordinaryTools.includes('ticket_project_version_history'));
  assert.ok(!ordinaryTools.includes('ticket_project_release_metadata'));
});

test('version release project MCP updates only the bound project version label', async t => {
  const { name } = makeProject(t);
  const { origin, clients, token } = await startTicketAgentProjectServer(t, name, 'd'.repeat(64), 'version_release');
  const client = await connectTicketAgentReleaseProject(origin, clients, token);
  const updated = await call(client, 'ticket_project_release_metadata', { action: 'update', versionLabel: 'Alpha 1.23.002' });
  assert.equal(updated.isError, undefined);
  assert.deepEqual(updated.value, { versionLabel: 'Alpha 1.23.002' });
  const read = await call(client, 'ticket_project_release_metadata', { action: 'read' });
  assert.equal(read.value.versionLabel, 'Alpha 1.23.002');
});

test('Ticket Agent project MCP state reports only the session-bound project', async t => {
  const { name } = makeProject(t);
  const { origin, clients, token } = await startTicketAgentProjectServer(t, name);
  const client = await connectTicketAgentProject(origin, clients, token);
  const state = await call(client, 'ticket_project_state', {});
  assert.equal(state.isError, undefined);
  assert.equal(state.value.project, name);
  assert.ok(Array.isArray(state.value.warnings));
});

test('Ticket Agent project MCP search is bound to the authenticated project', async t => {
  const { name } = makeProject(t);
  const { origin, clients, token } = await startTicketAgentProjectServer(t, name);
  const client = await connectTicketAgentProject(origin, clients, token);
  const result = await call(client, 'ticket_project_search', { query: 'Gateway description', types: ['domain'], limit: 5 });
  assert.equal(result.isError, undefined);
  assert.equal(result.value.results[0].path, 'Backend ENV.Gateway');
});

test('Ticket Agent project MCP reads the bound project document without version history', async t => {
  const { name } = makeProject(t);
  const { origin, clients, token } = await startTicketAgentProjectServer(t, name);
  const client = await connectTicketAgentProject(origin, clients, token);
  const result = await call(client, 'ticket_project_read_document', {});
  assert.equal(result.isError, undefined);
  assert.equal(result.value.name, name);
  assert.equal('versionHistory' in result.value, false);
});

test('Ticket Agent project MCP reads a bounded source range and returns its hash', async t => {
  const { name } = makeProject(t, { source: true });
  const { origin, clients, token } = await startTicketAgentProjectServer(t, name);
  const client = await connectTicketAgentProject(origin, clients, token);
  const result = await call(client, 'ticket_project_read_source', { path: 'Backend ENV/src/Gateway/fixture.ts', startLine: 1, endLine: 1 });
  assert.equal(result.isError, undefined);
  assert.equal(result.value.content, '1: export const fixture = true;');
  assert.equal(result.value.sha256, createHash('sha256').update('export const fixture = true;\n').digest('hex'));
});

test('Ticket Agent project MCP can update an existing Aspect Feature contract', async t => {
  const { name } = makeProject(t);
  const { origin, clients, token } = await startTicketAgentProjectServer(t, name);
  const client = await connectTicketAgentProject(origin, clients, token);
  const read = await call(client, 'ticket_project_aspect', { action: 'read', path: 'Backend ENV.Gateway.Base Gateway' });
  assert.equal(read.isError, undefined);
  const featureGroups = read.value.featureGroups.map(group => ({
    ...group,
    features: group.features.map(feature => ({ ...feature, descriptionMarkdown: 'Updated by the scoped ticket project MCP.' })),
  }));
  const updated = await call(client, 'ticket_project_aspect', { action: 'update', path: 'Backend ENV.Gateway.Base Gateway', featureGroups });
  assert.deepEqual(updated.value, { updated: 'Backend ENV.Gateway.Base Gateway' });
});

test('Ticket Agent project MCP reads the bound project source ownership records', async t => {
  const { name } = makeProject(t, { source: true });
  const { origin, clients, token } = await startTicketAgentProjectServer(t, name);
  const client = await connectTicketAgentProject(origin, clients, token);
  const result = await call(client, 'ticket_project_source_ownership', { action: 'read', path: 'Backend ENV/src/Gateway/fixture.ts' });
  assert.equal(result.isError, undefined);
  assert.equal(result.value.path, 'Backend ENV/src/Gateway/fixture.ts');
  assert.equal(result.value.claims[0].owner.featureSummary, 'Read project data');
});

test('Ticket Agent project MCP lists test ownership for the bound project', async t => {
  const { name } = makeProject(t);
  const { origin, clients, token } = await startTicketAgentProjectServer(t, name);
  const client = await connectTicketAgentProject(origin, clients, token);
  const result = await call(client, 'ticket_project_test_ownership', { action: 'list' });
  assert.equal(result.isError, undefined);
  assert.ok(Array.isArray(result.value));
});

test('Ticket Agent ownership MCP accepts object ranges for source and test claims', async t => {
  const fixture = makeProject(t, { source: true });
  const { origin, clients, token } = await startTicketAgentProjectServer(t, fixture.name);
  const sourcePath = 'Backend ENV/src/Gateway/fixture.ts';
  const owner = { kind: 'feature', aspect: 'Backend ENV.Gateway.Base Gateway', groupTitle: 'Reading', featureSummary: 'Read project data' };
  const client = await connectTicketAgentProject(origin, clients, token);

  const source = await call(client, 'ticket_project_source_ownership', {
    action: 'update',
    path: sourcePath,
    claims: [{ owner, ranges: [{ start: 1, end: 1 }] }],
  });
  assert.equal(source.isError, undefined);
  assert.equal(source.value.updated.path, sourcePath);
  assert.equal(source.value.verification.verified, true);

  const testPath = 'Backend ENV/test/fixture.test.mjs';
  fs.mkdirSync(path.dirname(path.join(fixture.projectDir, testPath)), { recursive: true });
  fs.writeFileSync(path.join(fixture.projectDir, testPath), 'import test from "node:test";\ntest("fixture ownership", () => {});\n');
  const testOwnership = await call(client, 'ticket_project_test_ownership', {
    action: 'create',
    path: testPath,
    claims: [{ owner, tests: [{
      name: 'fixture ownership',
      ranges: [{ start: 2, end: 2 }],
      scenario: '执行固定工单认领场景',
      input: '读取当前项目测试认领。',
      expectedOutput: '测试用例关联到指定 Feature。',
      evidence: '回读 MCP 返回的 Feature owner 与测试用例行段。',
    }] }],
  });
  assert.equal(testOwnership.isError, undefined);
  assert.equal(testOwnership.value.created.path, testPath);
  const testReadback = await call(client, 'ticket_project_test_ownership', { action: 'read', path: testPath });
  assert.equal(testReadback.value.hashMatches, true);
  assert.equal(testReadback.value.tests[0].owner.featureSummary, owner.featureSummary);
});

test('Ticket Agent project MCP can update a read source file with a current hash', async t => {
  const { name, projectDir } = makeProject(t);
  const { origin, clients, token } = await startTicketAgentProjectServer(t, name);
  const sourcePath = 'Backend ENV/src/Gateway/fixture.ts';
  fs.mkdirSync(path.dirname(path.join(projectDir, sourcePath)), { recursive: true });
  fs.writeFileSync(path.join(projectDir, sourcePath), 'export const before = true;\n');
  const client = await connectTicketAgentProject(origin, clients, token);
  const read = await call(client, 'ticket_project_read_source', { path: sourcePath });
  assert.equal(read.value.sha256, createHash('sha256').update('export const before = true;\n').digest('hex'));
  const updated = await call(client, 'ticket_project_write_source', {
    path: sourcePath,
    content: 'export const after = true;\n',
    expectedSha256: read.value.sha256,
  });
  assert.equal(updated.isError, undefined);
  assert.equal(fs.readFileSync(path.join(projectDir, sourcePath), 'utf8'), 'export const after = true;\n');
  const stale = await client.callTool({ name: 'ticket_project_write_source', arguments: {
    path: sourcePath, content: 'export const stale = true;\n', expectedSha256: read.value.sha256,
  } });
  assert.equal(stale.isError, true);
  const forbidden = await client.callTool({ name: 'ticket_project_write_source', arguments: {
    path: 'README.md', content: 'not allowed',
  } });
  assert.equal(forbidden.isError, true);
});

test('Ticket Agent project MCP runs one bounded Environment test through the fixed checker', async t => {
  const { name, projectDir } = makeProject(t);
  const environmentDir = path.join(projectDir, 'Backend ENV');
  const testPath = 'Backend ENV/test/gateway/checker.test.mjs';
  fs.mkdirSync(path.dirname(path.join(projectDir, testPath)), { recursive: true });
  fs.writeFileSync(path.join(environmentDir, 'package.json'), JSON.stringify({ name: 'mcp-fixture', type: 'module' }));
  fs.writeFileSync(path.join(projectDir, testPath), "import test from 'node:test';\nimport assert from 'node:assert/strict';\ntest('bounded checker runs the selected test', () => assert.equal(2 + 2, 4));\n");
  const { origin, clients, token } = await startTicketAgentProjectServer(t, name);
  const client = await connectTicketAgentProject(origin, clients, token);
  const result = await call(client, 'ticket_project_run_check', { environment: 'Backend ENV', kind: 'test', testPath });
  assert.equal(result.isError, undefined);
  assert.equal(result.value.exitCode, 0);
  assert.equal(result.value.timedOut, false);
  assert.match(result.value.output, /bounded checker runs the selected test/);
  const outside = await client.callTool({ name: 'ticket_project_run_check', arguments: {
    environment: 'Backend ENV', kind: 'test', testPath: 'Backend ENV/test-other/checker.test.mjs',
  } });
  assert.equal(outside.isError, true);
});

test('Harness read_document returns project documentation without version history', async t => {
  const { origin, clients } = await startServer(t);
  const { name } = makeProject(t);
  const client = await connectHarness(origin, clients, name);
  const read = await call(client, 'read_document', { project: name });
  assert.equal(read.isError, undefined);
  assert.equal(read.value.name, name);
  assert.equal('versionHistory' in read.value, false);
});

test('Harness read_source returns bounded file contents and excludes private paths', async t => {
  const { origin, clients } = await startServer(t);
  const { name } = makeProject(t, { source: true });
  const client = await connectHarness(origin, clients, name);
  const source = await call(client, 'read_source', { project: name, path: 'Backend ENV/src/Gateway/fixture.ts', startLine: 1, endLine: 1 });
  assert.equal(source.value.content, '1: export const fixture = true;');
  const secretRead = await client.callTool({ name: 'read_source', arguments: { project: name, path: '.Alpha_Workspace/project.json' } });
  assert.equal(secretRead.isError, true);
});

test('Harness state reads the current project diagnostics through the internal MCP interface', async t => {
  const { origin, clients } = await startServer(t);
  const { name } = makeProject(t);
  const client = await connectHarness(origin, clients, name);
  const result = await call(client, 'state', { project: name });
  assert.equal(result.isError, undefined);
  assert.equal(result.value.project, name);
  assert.ok(Array.isArray(result.value.warnings));
});

test('Harness test_ownership creates a direct Feature claim for a project test case', async t => {
  const { origin, clients } = await startServer(t);
  const { name, projectDir } = makeProject(t);
  const testPath = 'Backend ENV/test/gateway/fixture.test.mjs';
  fs.mkdirSync(path.dirname(path.join(projectDir, testPath)), { recursive: true });
  fs.writeFileSync(path.join(projectDir, testPath), "import test from 'node:test';\ntest('reads project data', () => {});\n");
  const client = await connectHarness(origin, clients, name);
  const result = await call(client, 'test_ownership', {
    project: name,
    action: 'create',
    path: testPath,
    claims: [{
      owner: { kind: 'feature', aspect: 'Backend ENV.Gateway.Base Gateway', groupTitle: 'Reading', featureSummary: 'Read project data' },
      tests: [{
        name: 'reads project data',
        ranges: [[2, 2]],
        scenario: 'Harness 为项目测试建立直接 Feature 认领。',
        input: '提交临时测试文件及其 Feature 归属。',
        expectedOutput: '测试声明被保存并关联到 Read project data。',
        evidence: '读取 test_ownership 的 create 结果并检查新认领。',
      }],
    }],
  });
  assert.equal(result.isError, undefined);
  assert.equal(result.value.created.claims[0].tests[0].name, 'reads project data');
});

test('test ownership maps every test declaration to a Feature, including Interface Features', async t => {
  const { origin, clients } = await startServer(t);
  const project = makeProject(t, { source: true });
  const testPath = 'Backend ENV/test/gateway/project.test.mjs';
  const content = "/* 😀 */\nimport test from 'node:test';\n// 😀 test('comment text is not a test', () => {});\ntest('reads project data', () => {});\ntest('reports project errors', () => {});\n";
  fs.mkdirSync(path.dirname(path.join(project.projectDir, testPath)), { recursive: true });
  fs.writeFileSync(path.join(project.projectDir, testPath), content);
  const ignoredTestPath = 'Backend ENV/tests/gateway/ignored.test.mjs';
  fs.mkdirSync(path.dirname(path.join(project.projectDir, ignoredTestPath)), { recursive: true });
  fs.writeFileSync(path.join(project.projectDir, ignoredTestPath), "test('outside canonical test directory', () => {});\n");
  const client = await connect(origin, clients);
  const listed = await call(client, 'test_ownership', { project: project.name, action: 'list' });
  assert.notEqual(listed.isError, true);
  assert.equal(listed.value.some(item => item.path === ignoredTestPath), false, 'only the canonical test/ directory is scanned');
  const file = listed.value.find(item => item.path === testPath);
  assert.equal(file.tests.some(item => item.name === 'outside canonical test directory'), false, 'test-like text inside fixture strings is not a test declaration');
  assert.deepEqual(file.tests.map(item => [item.name, item.ranges]), [
    ['reads project data', [[4, 4]]], ['reports project errors', [[5, 5]]],
  ]);
  assert.equal(file.tests[0].owner, null);
  const owner = { kind: 'feature', aspect: 'Backend ENV.Gateway.Base Gateway', groupTitle: 'Reading', featureSummary: 'Read project data' };
  const missingScenario = await call(client, 'test_ownership', { project: project.name, action: 'create', path: testPath, claims: [{ owner, tests: file.tests.map(({ name, ranges }) => ({ name, ranges })) }] });
  assert.equal(missingScenario.isError, true, 'test claims without a scenario title are rejected');
  const created = await call(client, 'test_ownership', { project: project.name, action: 'create', path: testPath, claims: [{ owner, tests: file.tests.map(({ name, ranges }) => ({ name, ranges, scenario: `场景：${name}`, input: '输入项目请求。', expectedOutput: '返回对应的项目结果。', evidence: '断言响应中的项目数据与预期一致。' })) }] });
  assert.notEqual(created.isError, true);
  assert.equal(created.value.created.sha256.length, 64);
  const read = await call(client, 'test_ownership', { project: project.name, action: 'read', path: testPath });
  assert.deepEqual(read.value.tests.map(item => item.owner), [owner, owner], JSON.stringify(read.value, null, 2));
  const removed = await call(client, 'aspect', { project: project.name, action: 'delete', path: 'Backend ENV.Gateway.Base Gateway' });
  assert.equal(removed.isError, undefined);
  const orphaned = await call(client, 'test_ownership', { project: project.name, action: 'read', path: testPath });
  assert.deepEqual(orphaned.value.tests.map(item => item.owner), [null, null], 'a deleted Feature cannot appear as a valid current test owner');
});



test('MCP supports concurrent Agent sessions and reconnects after a client closes', async t => {
  const { origin, clients } = await startServer(t);
  const project = makeProject(t);
  const first = await connect(origin, clients);
  const second = await connect(origin, clients);

  assert.ok((await first.listTools()).tools.length >= 6, 'first session must expose tools');
  assert.ok((await second.listTools()).tools.length >= 6, 'second session must expose tools');
  const secondRead = await call(second, 'environment', { project: project.name, action: 'list' });
  assert.notEqual(secondRead.isError, true);
  assert.ok(Array.isArray(secondRead.value));
  assert.ok(secondRead.value[0].overview.dependencies);
  assert.ok(secondRead.value[0].domains[0].introMarkdown);

  await first.close();
  const replacement = await connect(origin, clients);
  assert.ok((await replacement.listTools()).tools.length >= 6, 'replacement session must expose tools');
  const replacementRead = await call(replacement, 'environment', { project: project.name, action: 'list' });
  assert.notEqual(replacementRead.isError, true);
  assert.ok(Array.isArray(replacementRead.value));
});

test('MCP idle sessions close their event stream without another request', async t => {
  const app = createBackendServer({ mcpSessionIdleTimeoutMs: 40 });
  await new Promise(resolve => app.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => app.close(resolve)));
  const origin = `http://127.0.0.1:${app.address().port}`;

  const initialized = await fetch(`${origin}/mcp`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {
      protocolVersion: '2025-11-05', capabilities: {}, clientInfo: { name: 'idle-test', version: '1' },
    } }),
  });
  assert.equal(initialized.status, 200);
  const sessionId = initialized.headers.get('mcp-session-id');
  assert.ok(sessionId, 'initialize must establish an MCP session');
  await initialized.text();

  const eventStream = await fetch(`${origin}/mcp`, {
    method: 'GET',
    headers: { 'mcp-session-id': sessionId, accept: 'application/json, text/event-stream' },
  });
  assert.equal(eventStream.status, 200);
  const reader = eventStream.body.getReader();
  const streamClosed = (async () => {
    while (true) {
      const { done } = await reader.read();
      if (done) return true;
    }
  })();
  const closedWithoutFurtherRequest = await Promise.race([
    streamClosed,
    new Promise(resolve => setTimeout(() => resolve(false), 250)),
  ]);
  if (!closedWithoutFurtherRequest) await reader.cancel();
  assert.equal(closedWithoutFurtherRequest, true, 'idle timeout must close the transport without another MCP request');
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
  const legacySeparator = await call(client, 'aspect', { project: project.name, action: 'list', path: 'Backend ENV//Gateway' });
  assert.equal(legacySeparator.isError, true);
  assert.match(legacySeparator.content[0].text, /path 必须/);

  const createdEnv = await call(client, 'environment', {
    action: 'create',
    project: project.name, path: 'UI ENV', overview: { description: 'UI environment', dependencies: 'UI services', communication: 'HTTP', startup: 'npm start' },
  });
  assert.equal(createdEnv.isError, undefined);
  assert.deepEqual((await call(client, 'environment', { project: project.name, action: 'read', path: 'UI ENV' })).value.overview,
    { description: 'UI environment', dependencies: 'UI services', communication: 'HTTP', startup: 'npm start' });
  await call(client, 'environment', { project: project.name, action: 'update', path: 'UI ENV', overview: { dependencies: 'Updated UI dependencies' } });

  await call(client, 'domain', {
    action: 'create',
    project: project.name, path: 'UI ENV.Documents', introMarkdown: 'Document reading.',
  });
  const domainList = await call(client, 'domain', { project: project.name, action: 'list', path: 'UI ENV' });
  assert.equal(domainList.value.length, 1);
  assert.equal(domainList.value[0].introMarkdown, 'Document reading.');
  assert.equal((await call(client, 'domain', { project: project.name, action: 'read', path: 'UI ENV.Documents' })).value.introMarkdown,
    'Document reading.');
  await call(client, 'domain', {
    action: 'update',
    project: project.name, path: 'UI ENV.Documents', introMarkdown: 'Updated domain description.',
  });

  await call(client, 'aspect', {
    action: 'create',
    project: project.name, path: 'UI ENV.Documents.Document reading',
    featureGroups: [
      { title: 'Navigation', features: [{ summary: 'Read documents in order', descriptionMarkdown: 'The client reads the selected project hierarchy.' }] },
      { title: 'Interface', features: [{ summary: 'read()', descriptionMarkdown: '# read\nReturns a document.' }] },
    ],
  });
  const aspectList = await call(client, 'aspect', {
    project: project.name, action: 'list', path: 'UI ENV.Documents',
  });
  assert.equal(aspectList.value.length, 1);
  assert.match(aspectList.value[0].descriptionMarkdown, /Read documents in order/);
  const aspect = await call(client, 'aspect', {
    action: 'read',
    project: project.name, path: 'UI ENV.Documents.Document reading',
  });
  assert.equal(aspect.value.featureGroups[0].features[0].summary, 'Read documents in order');
  assert.equal(aspect.value.featureGroups[1].title, 'Interface');
  assert.equal(aspect.value.featureGroups[1].features[0].descriptionMarkdown, '# read\nReturns a document.');
  const search = await call(client, 'aspect', { project: project.name, action: 'search', signature: 'read()' });
  assert.deepEqual(search.value.matches.map(match => match.path), ['UI ENV.Documents.Document reading']);
  assert.equal(search.value.matches[0].feature.descriptionMarkdown, '# read\nReturns a document.');
  await call(client, 'aspect', {
    action: 'update',
    project: project.name, path: 'UI ENV.Documents.Document reading',
    featureGroups: [
      { title: 'Navigation', features: [
        { summary: 'Read documents', descriptionMarkdown: 'The client loads content for the selected project.' },
        { summary: 'Restore location', descriptionMarkdown: 'A valid saved Focus is restored after reload.' },
      ] },
      { title: 'Interface', features: [{ summary: 'readUpdated()', descriptionMarkdown: '# readUpdated\nReturns an updated document.' }] },
    ],
  });
  const updatedAspect = await call(client, 'aspect', {
    action: 'read',
    project: project.name, path: 'UI ENV.Documents.Document reading',
  });
  assert.equal(updatedAspect.value.featureGroups[0].features.length, 2);
  assert.equal(updatedAspect.value.featureGroups.find(group => group.title === 'Interface').features[0].summary, 'readUpdated()');

  await call(client, 'aspect', {
    action: 'delete',
    project: project.name, path: 'UI ENV.Documents.Document reading',
  });
  await call(client, 'domain', { action: 'delete', project: project.name, path: 'UI ENV.Documents' });
  await call(client, 'environment', { action: 'delete', project: project.name, path: 'UI ENV' });
  const saved = JSON.parse(fs.readFileSync(path.join(project.projectDir, '.Alpha_Workspace/project.json'), 'utf8'));
  assert.deepEqual(saved.environments.map(environment => environment.name), ['Backend ENV']);
});

test('Environment, Domain, and Aspect use dotted paths', async t => {
  const { origin, clients } = await startServer(t);
  const project = makeProject(t);
  const client = await connect(origin, clients);

  const environments = await call(client, 'environment', { project: project.name, action: 'list' });
  assert.deepEqual(environments.value.map(environment => environment.name), ['Backend ENV']);
  assert.equal((await call(client, 'domain', { project: project.name, action: 'list', path: 'Backend ENV' })).value[0].name,
    'Gateway');
});

test('source ownership edits may leave document warnings without failing or editing source files', async t => {
  const { origin, clients } = await startServer(t);
  const project = makeProject(t, { source: true });
  const client = await connect(origin, clients);
  const sourcePath = 'Backend ENV/src/Gateway/fixture.ts';
  const created = await call(client, 'source_ownership', { action: 'read', project: project.name, path: sourcePath });
  assert.deepEqual(created.value.aspects, ['Backend ENV.Gateway.Base Gateway']);
  const extraPath = 'Backend ENV/src/Gateway/extra.ts';
  const extraContent = 'export const extra = true;\nexport const next = true;';
  fs.writeFileSync(path.join(project.projectDir, extraPath), extraContent);
  const mappingCreated = await call(client, 'source_ownership', {
    action: 'create',
    project: project.name, path: extraPath,
    claims: [{ owner: { kind: 'feature', aspect: 'Backend ENV.Gateway.Base Gateway', groupTitle: 'Reading', featureSummary: 'Read project data' }, ranges: [[1, 2]] }],
  });
  assert.equal(mappingCreated.value.created.lineCount, 2);
  assert.equal(mappingCreated.value.created.claims[0].segmentHashes.length, 1);
  await call(client, 'aspect', {
    action: 'create', project: project.name, path: 'Backend ENV.Gateway.Second Aspect',
    featureGroups: [{ title: 'Other', features: [{ summary: 'Read another value', descriptionMarkdown: 'Reads a second value.' }] }],
  });
  const mappingUpdated = await call(client, 'source_ownership', {
    action: 'update',
    project: project.name, path: extraPath, claims: [
      { owner: { kind: 'feature', aspect: 'Backend ENV.Gateway.Base Gateway', groupTitle: 'Reading', featureSummary: 'Read project data' }, ranges: [[1, 1]] },
      { owner: { kind: 'feature', aspect: 'Backend ENV.Gateway.Second Aspect', groupTitle: 'Other', featureSummary: 'Read another value' }, ranges: [[2, 2]] },
    ],
  });
  assert.equal(mappingUpdated.isError, undefined);
  const ownershipList = await call(client, 'source_ownership', { project: project.name, action: 'list' });
  const listedSource = ownershipList.value.find(item => item.path === extraPath);
  assert.ok(listedSource);
  assert.match(listedSource.aspects[0].descriptionMarkdown, /Read project data/);
  assert.deepEqual((await call(client, 'source_ownership', { action: 'read', project: project.name, path: extraPath })).value.aspects,
    ['Backend ENV.Gateway.Base Gateway', 'Backend ENV.Gateway.Second Aspect']);
  assert.equal(fs.readFileSync(path.join(project.projectDir, extraPath), 'utf8'), extraContent, 'ownership edits leave source contents untouched');
  fs.writeFileSync(path.join(project.projectDir, extraPath), 'export const extra = true;\nexport const next = false;');
  const changed = await call(client, 'source_ownership', { action: 'read', project: project.name, path: extraPath });
  assert.deepEqual(changed.value.changedRanges, [[2, 2]], 'only the changed claim segment is marked stale');
  assert.deepEqual(changed.value.segmentHashMatches, [true, true], 'segmentHashMatches compares each confirmed segment to its Git baseline; changed lines are reported separately');
  assert.equal(changed.value.hashMatches, false);
});

test('source ownership can remove an orphaned claim for a missing source file', async t => {
  const { origin, clients } = await startServer(t);
  const project = makeProject(t);
  const stalePath = 'Harness ENV/src/Local Tools/localTools.ts';
  project.data.sourceOwnership[stalePath] = {
    sha256: 'orphaned',
    claims: [{
      owner: { kind: 'feature', aspect: 'Harness ENV.Local Tools.Tools', groupTitle: '本地模型工具', featureSummary: 'orphaned feature' },
      ranges: [[1, 2]],
      segmentHashes: ['orphaned'],
    }],
  };
  fs.writeFileSync(path.join(project.projectDir, '.Alpha_Workspace/project.json'), JSON.stringify(project.data, null, 2));
  const client = await connect(origin, clients);

  const deleted = await call(client, 'source_ownership', { action: 'delete', project: project.name, path: stalePath });
  assert.equal(deleted.isError, undefined, JSON.stringify(deleted));
  assert.ok(deleted.value, JSON.stringify(deleted));
  assert.deepEqual(deleted.value.deleted, { path: stalePath }, JSON.stringify(deleted));
  assert.equal(JSON.parse(fs.readFileSync(path.join(project.projectDir, '.Alpha_Workspace/project.json'), 'utf8')).sourceOwnership[stalePath], undefined);
});

test('interface search returns its Aspect path, Feature Groups, README, and claimed source', async t => {
  const { origin, clients } = await startServer(t);
  const project = makeProject(t, { source: true });
  const client = await connect(origin, clients);
  const domain = project.data.environments[0].domains[0];
  domain.aspects[0].featureGroups.push({ title: 'Interface', features: [{ summary: 'compile(input)', descriptionMarkdown: '# compile(input)\nBuilds the requested output.' }] });
  project.data.sourceOwnership['Backend ENV/src/Gateway/fixture.ts'].claims[0].owner = { kind: 'feature', aspect: 'Backend ENV.Gateway.Base Gateway', groupTitle: 'Interface', featureSummary: 'compile(input)' };
  fs.writeFileSync(path.join(project.projectDir, '.Alpha_Workspace/project.json'), JSON.stringify(project.data, null, 2));

  const found = await call(client, 'aspect', {
    action: 'search', project: project.name, signature: 'compile(input)',
  });
  assert.deepEqual(found.value, {
    signature: 'compile(input)',
    matches: [{
      path: 'Backend ENV.Gateway.Base Gateway',
      aspect: 'Base Gateway',
      featureGroups: project.data.environments[0].domains[0].aspects[0].featureGroups.map(group => ({
        ...group, features: group.features.map(feature => ({ ...feature, isFuture: feature.isFuture ?? false })),
      })),
      feature: { summary: 'compile(input)', descriptionMarkdown: '# compile(input)\nBuilds the requested output.', isFuture: false },
      sourcePaths: ['Backend ENV/src/Gateway/fixture.ts'],
    }],
  });
  const missing = await call(client, 'aspect', {
    action: 'search', project: project.name, signature: 'notImplemented()',
  });
  assert.deepEqual(missing.value.matches, []);
});

test('State and Interface are group labels over the same Feature shape', async t => {
  const { origin, clients } = await startServer(t);
  const project = makeProject(t);
  const client = await connect(origin, clients);
  const feature = { summary: '共享 Feature 结构。', descriptionMarkdown: '详情以普通 Markdown 保存。' };
  const created = await call(client, 'aspect', {
    action: 'create', project: project.name, path: 'Backend ENV.Gateway.Common Features',
    featureGroups: [
      { title: 'State', features: [feature] },
      { title: 'Interface', features: [{ ...feature, summary: 'read(): string' }] },
    ],
  });
  assert.equal(created.isError, undefined);
  const read = await call(client, 'aspect', { action: 'read', project: project.name, path: 'Backend ENV.Gateway.Common Features' });
  assert.deepEqual(read.value.featureGroups, [
    { title: 'State', features: [{ ...feature, isFuture: false }] },
    { title: 'Interface', features: [{ ...feature, summary: 'read(): string', isFuture: false }] },
  ]);
  const rejected = await call(client, 'aspect', {
    action: 'create', project: project.name, path: 'Backend ENV.Gateway.Legacy State',
    featureGroups: [{ title: 'State', features: [{ ...feature, state: { name: 'x' } }] }],
  });
  assert.notEqual(rejected.isError, undefined);
});

test('Domain stores external interface Features directly and searches them at the Domain path', async t => {
  const { origin, clients } = await startServer(t);
  const project = makeProject(t, { source: true });
  const client = await connect(origin, clients);
  await call(client, 'domain', { action: 'update', project: project.name, path: 'Backend ENV.Gateway', introMarkdown: 'Gateway description' });
  const created = await call(client, 'aspect', { action: 'list', project: project.name, path: 'Backend ENV.Gateway' });
  assert.deepEqual(created.value.map(item => item.aspect), ['Base Gateway']);

  const updated = await call(client, 'domain', {
    action: 'update', project: project.name, path: 'Backend ENV.Gateway', introMarkdown: 'Gateway description',
    externalInterfaces: [{ summary: 'GET /v1/items', title: '查询条目', descriptionMarkdown: '# 查询条目\n\n**返回：** 条目列表。' }],
  });
  assert.equal(updated.isError, undefined);
  const domain = await call(client, 'domain', { action: 'read', project: project.name, path: 'Backend ENV.Gateway' });
  assert.deepEqual(domain.value.externalInterfaces.map(feature => feature.summary), ['GET /v1/items']);
  assert.ok(!domain.value.aspects.some(aspect => aspect.aspect === 'Domain'));
  const found = await call(client, 'aspect', { action: 'search', project: project.name, signature: 'GET /v1/items' });
  assert.equal(found.value.matches[0].scope, 'external');
  assert.equal(found.value.matches[0].path, 'Backend ENV.Gateway');
  const ownership = await call(client, 'source_ownership', { action: 'update', project: project.name, path: 'Backend ENV/src/Gateway/fixture.ts', claims: [{ owner: { kind: 'feature', aspect: 'Backend ENV.Gateway', groupTitle: '外部接口', featureSummary: 'GET /v1/items' }, ranges: [[1, 1]], pseudocodeSegments: [{ range: [1, 1], pseudocode: 'Expose the listed items endpoint.' }] }] });
  assert.equal(ownership.isError, undefined, ownership.content?.map(item => item.text).join("\n"));
  const ownerRead = await call(client, 'source_ownership', { action: 'read', project: project.name, path: 'Backend ENV/src/Gateway/fixture.ts' });
  assert.equal(ownerRead.value.claims[0].owner.aspect, 'Backend ENV.Gateway');
  assert.equal(ownerRead.value.claims[0].owner.groupTitle, '外部接口');
  const search = await call(client, 'search', { project: project.name, query: '查询条目', types: ['externalInterface'] });
  assert.ok(search.value.results.some(result => result.type === 'externalInterface' && result.path === 'Backend ENV.Gateway'));

  const invalid = await call(client, 'aspect', {
    action: 'create', project: project.name, path: 'Backend ENV.Gateway.Other',
    featureGroups: [{ title: '外部接口', features: [] }],
  });
  assert.notEqual(invalid.isError, undefined);
  const reservedAspect = await call(client, 'aspect', { action: 'create', project: project.name, path: 'Backend ENV.Gateway.Domain', featureGroups: [] });
  assert.notEqual(reservedAspect.isError, undefined);
});

test('deleting an Aspect with claimed source succeeds with an ownership warning and preserves source', async t => {
  const { origin, clients } = await startServer(t);
  const project = makeProject(t, { source: true });
  const client = await connect(origin, clients);
  const removed = await call(client, 'aspect', {
    action: 'delete',
    project: project.name, path: 'Backend ENV.Gateway.Base Gateway',
  });
  assert.equal(removed.isError, undefined);
  assert.deepEqual(removed.warnings, [], 'mutation replies do not repeat project-wide warnings');
  const state = await call(client, 'state', { project: project.name });
  assert.ok(state.value.warnings.some(warning => /认领目标不是现存 Feature|源码必须由现存 Feature 直接认领/.test(warning)));
  assert.equal(JSON.parse(fs.readFileSync(path.join(project.projectDir, '.Alpha_Workspace/project.json'), 'utf8')).environments[0].domains[0].aspects.length, 0);
  assert.ok(fs.existsSync(path.join(project.projectDir, 'Backend ENV/src/Gateway/fixture.ts')));
});

test('MCP reads and mutates projects without repeating project warnings in resource responses', async t => {
  const { origin, clients } = await startServer(t);
  const project = makeProject(t);
  const client = await connect(origin, clients);
  project.data.environments[0].domains[0].aspects[0].featureGroups = [{ title: '', features: [] }];
  fs.writeFileSync(path.join(project.projectDir, '.Alpha_Workspace/project.json'), JSON.stringify(project.data, null, 2));

  const stateRead = await call(client, 'state', { project: project.name });
  assert.equal(stateRead.isError, undefined);
  assert.ok(typeof stateRead.value.project === 'string');
  assert.ok(Array.isArray(stateRead.value.warnings), 'state returns project diagnostics');
  assert.ok(stateRead.value.warnings.some(warning => /至少包含一个 Feature/.test(warning)));

  const read = await call(client, 'aspect', {
    project: project.name, action: 'read', path: 'Backend ENV.Gateway.Base Gateway',
  });
  assert.equal(read.isError, undefined);
  assert.deepEqual(read.warnings, [], 'resource replies do not repeat project-wide warnings');

  const created = await call(client, 'aspect', {
    project: project.name, action: 'create', path: 'Backend ENV.Gateway.Empty Group Aspect',
    featureGroups: [{ title: '', features: [{ summary: '', descriptionMarkdown: '' }] }],
  });
  assert.equal(created.isError, undefined);
  assert.deepEqual(created.warnings, [], 'mutation replies do not repeat project-wide warnings');

  const changed = await call(client, 'environment', {
    project: project.name, action: 'update', path: 'Backend ENV', overview: { dependencies: 'Updated despite warnings.' },
  });
  assert.equal(changed.isError, undefined);
  assert.deepEqual(changed.warnings, [], 'mutation replies do not repeat project-wide warnings');
  assert.equal(JSON.parse(fs.readFileSync(path.join(project.projectDir, '.Alpha_Workspace/project.json'), 'utf8')).environments[0].overview.dependencies,
    'Updated despite warnings.');
});

test('MCP applies duplicate document identities and reports them as warnings', async t => {
  const { origin, clients } = await startServer(t);
  const project = makeProject(t);
  const client = await connect(origin, clients);
  const duplicate = await call(client, 'domain', {
    project: project.name, action: 'create', path: 'Backend ENV.Gateway',
  });
  assert.equal(duplicate.isError, undefined);
  assert.deepEqual(duplicate.warnings, [], 'mutation replies do not repeat project-wide warnings');
  const duplicateState = await call(client, 'state', { project: project.name });
  assert.ok(duplicateState.value.warnings.some(warning => /Domain 名称必须在 Project 内全局唯一/.test(warning)));

  const duplicateAspect = await call(client, 'aspect', {
    project: project.name, action: 'create', path: 'Backend ENV.Gateway.Base Gateway',
  });
  assert.equal(duplicateAspect.isError, undefined);
  assert.deepEqual(duplicateAspect.warnings, []);
  const removedOne = await call(client, 'aspect', {
    project: project.name, action: 'delete', path: 'Backend ENV.Gateway.Base Gateway',
  });
  assert.equal(removedOne.isError, undefined);
  assert.deepEqual(removedOne.warnings, []);
  const remaining = await call(client, 'aspect', {
    project: project.name, action: 'list', path: 'Backend ENV.Gateway',
  });
  assert.equal(remaining.value.length, 1);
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
