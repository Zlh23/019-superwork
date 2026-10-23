import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createBackendServer } from '../../src/Gateway/server.ts';
import { PROJECTS_ROOT } from '../../src/Workspace/catalogRoot.ts';

async function server(t) {
  const app = createBackendServer();
  await new Promise(resolve => app.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => app.close(resolve)));
  return `http://127.0.0.1:${app.address().port}`;
}

test('Alpha 1.10.000 exposes only project catalog and document snapshots', async t => {
  const origin = await server(t);
  const catalog = await fetch(origin + '/api/projects');
  assert.equal(catalog.status, 200);
  assert.ok((await catalog.json()).projects.includes('010-my-alpha-workspace'));

  const response = await fetch(origin + '/api/project?name=010-my-alpha-workspace');
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.version, 'Alpha 1.10.000');
  assert.equal(body.projectVersionLabel, 'Alpha 1.10.000');
  assert.ok(body.sourceOwnership && typeof body.sourceOwnership === 'object');
  assert.deepEqual(body.errors, []);
  assert.deepEqual(body.environments.map(env => env.name), ['Backend ENV', 'UI ENV', 'Diagram Demo Environment', 'Agent', 'Color Palette Lab']);
  assert.equal(body.environments.find(env => env.name === 'Diagram Demo Environment')?.scope, 'demo');
  const firstAspect = body.environments[0].parts.domains[0].documents[0];
  assert.equal(firstAspect.aspect, 'Structure');
  assert.equal(firstAspect.path, `Backend ENV.FileRules.${firstAspect.aspect}`);
  assert.equal(Object.hasOwn(firstAspect, 'id'), false);
  assert.equal(Object.hasOwn(firstAspect, 'title'), false);

  for (const route of ['/api/mcp', '/api/annotations', '/api/project/updates', '/api/invalid']) {
    assert.equal((await fetch(origin + route)).status, 404);
  }

  const projection = await fetch(origin + '/api/project', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({})
  });
  assert.equal(projection.status, 405);

  const putCatalog = await fetch(origin + '/api/projects', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ projects: [] })
  });
  assert.equal(putCatalog.status, 405);
});

test('document routes reject invalid names and report missing projects', async t => {
  const origin = await server(t);
  assert.equal((await fetch(origin + '/api/project?name=..')).status, 400);
  assert.equal((await fetch(origin + '/api/project?name=missing-alpha-project')).status, 404);
});

test('project with broken docs structure returns 422', async t => {
  const origin = await server(t);
  const tmpName = `broken-422-project-${process.pid}-${Date.now()}`;
  const tmpDir = path.join(PROJECTS_ROOT, tmpName);

  fs.mkdirSync(tmpDir, { recursive: true });
  const docsDir = path.join(tmpDir, '.Alpha_Workspace');
  fs.mkdirSync(docsDir, { recursive: true });
  // Make project.json a directory instead of a file - triggers load error
  fs.mkdirSync(path.join(docsDir, 'project.json'), { recursive: true });

  try {
    const resp = await fetch(`${origin}/api/project?name=${tmpName}`);
    assert.equal(resp.status, 422);
    const body = await resp.json();
    assert.ok(typeof body.error === 'string');
    assert.deepEqual(Object.keys(body), ['error']);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('unsupported methods with bodies do not hang', async t => {
  const origin = await server(t);
  const body = JSON.stringify({ key: 'value' });
  const post = await fetch(origin + '/api/project', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'content-length': body.length },
    body
  });
  assert.equal(post.status, 405);
  await post.json();
});

test('Environment execution accepts only the exact local workbench origin', async t => {
  const origin = await server(t);
  const tmpName = `execution-origin-project-${process.pid}-${Date.now()}`;
  const projectDir = path.join(PROJECTS_ROOT, tmpName);
  const docsDir = path.join(projectDir, '.Alpha_Workspace');
  fs.mkdirSync(path.join(projectDir, 'Test ENV'), { recursive: true });
  fs.mkdirSync(docsDir, { recursive: true });
  fs.writeFileSync(path.join(docsDir, 'project.json'), JSON.stringify({
    versionLabel: 'Alpha 0.1.000',
    environments: [{ name: 'Test ENV', execution: { build: { script: 'printf ready' } } }],
  }));
  t.after(() => fs.rmSync(projectDir, { recursive: true, force: true }));

  const body = JSON.stringify({ project: tmpName, target: 'main', environment: 'Test ENV', stage: 'build' });
  const siblingOrigin = await fetch(origin + '/api/environment-execution', {
    method: 'POST', headers: { origin: 'http://127.0.0.1:3000', 'sec-fetch-site': 'same-site', 'content-type': 'text/plain' }, body,
  });
  assert.equal(siblingOrigin.status, 403);

  const noOriginVersionCheck = await fetch(origin + `/api/environment-execution?project=${tmpName}&environment=Test%20ENV&checkVersion=1`);
  assert.equal(noOriginVersionCheck.status, 403);
});

test('client cancels response body before completion and server continues', async t => {
  const origin = await server(t);
  const tmpName = `large-project-${process.pid}-${Date.now()}`;
  const tmpDir = path.join(PROJECTS_ROOT, tmpName);
  const docsDir = path.join(tmpDir, '.Alpha_Workspace');
  fs.mkdirSync(docsDir, { recursive: true });
  fs.writeFileSync(path.join(docsDir, 'project.json'), JSON.stringify({
    schemaVersion: 5,
    name: tmpName,
    summaryMarkdown: 'Large Project\n\n' + 'x'.repeat(2 * 1024 * 1024),
    sourceOwnership: {},
    environments: [],
  }));
  t.after(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

  // Receive headers for a large response, then close the client body before reading it.
  const req = await fetch(origin + `/api/project?name=${tmpName}`);
  assert.equal(req.status, 200);
  await req.body.cancel();
  await new Promise(r => setTimeout(r, 50));

  // Prove server still works with a subsequent request
  const req2 = await fetch(origin + '/api/project?name=010-my-alpha-workspace');
  assert.equal(req2.status, 200);
  const json = await req2.json();
  assert.equal(json.version, 'Alpha 1.10.000');
});

test('POST PUT DELETE rejected with 405 on all routes', async t => {
  const origin = await server(t);
  // GET works
  assert.equal((await fetch(origin + '/api/projects')).status, 200);
  assert.equal((await fetch(origin + '/api/project?name=010-my-alpha-workspace')).status, 200);
  assert.equal((await fetch(origin + '/api/project/tags?name=010-my-alpha-workspace')).status, 200);
  const listedTags = await fetch(origin + '/api/project/tags?name=010-my-alpha-workspace').then(response => response.json());
  if (listedTags.tags.length) {
    assert.equal((await fetch(origin + `/api/project/compare?name=010-my-alpha-workspace&tag=${listedTags.tags[0]}`)).status, 200);
  } else {
    assert.equal((await fetch(origin + '/api/project/compare?name=010-my-alpha-workspace&tag=alpha-1.5.000')).status, 422);
  }

  // POST rejected
  assert.equal((await fetch(origin + '/api/projects', { method: 'POST' })).status, 405);
  assert.equal((await fetch(origin + '/api/project', { method: 'POST' })).status, 405);
  assert.equal((await fetch(origin + '/api/project/tags', { method: 'POST' })).status, 405);
  assert.equal((await fetch(origin + '/api/project/compare', { method: 'POST' })).status, 405);

  // PUT rejected
  assert.equal((await fetch(origin + '/api/projects', { method: 'PUT' })).status, 405);
  assert.equal((await fetch(origin + '/api/project', { method: 'PUT' })).status, 405);
  assert.equal((await fetch(origin + '/api/project/tags', { method: 'PUT' })).status, 405);
  assert.equal((await fetch(origin + '/api/project/compare', { method: 'PUT' })).status, 405);

  // DELETE rejected
  assert.equal((await fetch(origin + '/api/projects', { method: 'DELETE' })).status, 405);
  assert.equal((await fetch(origin + '/api/project', { method: 'DELETE' })).status, 405);
  assert.equal((await fetch(origin + '/api/project/tags', { method: 'DELETE' })).status, 405);
  assert.equal((await fetch(origin + '/api/project/compare', { method: 'DELETE' })).status, 405);
});

test('response shape matches OpenAPI Error schema', async t => {
  const origin = await server(t);
  const err = await fetch(origin + '/api/project?name=missing');
  assert.equal(err.status, 404);
  const body = await err.json();
  assert.ok(typeof body.error === 'string');
  assert.deepEqual(Object.keys(body), ['error']);
});

test('project catalog failures use the shared OpenAPI Error response', async t => {
  const originalReadDir = fs.readdirSync;
  fs.readdirSync = (target, ...args) => {
    if (path.resolve(target) === path.resolve(PROJECTS_ROOT)) throw new Error('catalog unavailable');
    return originalReadDir(target, ...args);
  };
  t.after(() => { fs.readdirSync = originalReadDir; });

  const origin = await server(t);
  const response = await fetch(origin + '/api/projects');
  assert.equal(response.status, 500);
  const body = await response.json();
  assert.deepEqual(Object.keys(body), ['error']);
  assert.equal(body.error, 'catalog unavailable');
});
