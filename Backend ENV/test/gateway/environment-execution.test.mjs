import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { DELETE, GET, POST, stopAllEnvironmentJobs } from '../../src/Gateway/environmentExecutionRoute.ts';
import { PROJECTS_ROOT } from '../../src/Workspace/catalogRoot.ts';

const scriptHash = script => createHash('sha256').update(script, 'utf8').digest('hex');
function makeProject(t, execution = { build: { script: "printf 'build complete\\n'" } }) {
  const name = `environment-execution-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const projectDir = path.join(PROJECTS_ROOT, name);
  const docsDir = path.join(projectDir, '.Alpha_Workspace');
  const environmentDir = path.join(projectDir, 'Test ENV');
  fs.mkdirSync(docsDir, { recursive: true });
  fs.mkdirSync(environmentDir, { recursive: true });
  fs.writeFileSync(path.join(docsDir, 'project.json'), JSON.stringify({
    versionLabel: 'Alpha 0.1.000',
    environments: [{
      name: 'Test ENV',
      execution,
    }],
  }));
  t.after(() => {
    stopAllEnvironmentJobs();
    fs.rmSync(projectDir, { recursive: true, force: true });
  });
  return name;
}

test('POST starts a registered Environment build and returns its job', async t => {
  const project = makeProject(t);
  const response = await POST(new Request('http://localhost/api/environment-execution', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ project, environment: 'Test ENV', stage: 'build', scriptHash: scriptHash("printf 'build complete\\n'") }),
  }));
  const body = await response.json();

  assert.equal(response.status, 202);
  assert.equal(body.job.project, project);
  assert.equal(body.job.environment, 'Test ENV');
  assert.equal(body.job.stage, 'build');
  assert.equal(body.job.status, 'running');
  assert.equal(Object.hasOwn(body.job, 'script'), false);
  assert.equal(typeof body.job.id, 'string');
});

test('POST rejects script text supplied by the UI and accepts only a registered stage', async t => {
  const project = makeProject(t);
  const response = await POST(new Request('http://localhost/api/environment-execution', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ project, environment: 'Test ENV', stage: 'build', script: 'touch /tmp/untrusted' }),
  }));
  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /不能提交脚本/);
});

test('POST rejects a stale preview hash after the registered script changes', async t => {
  const project = makeProject(t, { build: { script: 'printf changed' } });
  const response = await POST(new Request('http://localhost/api/environment-execution', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ project, environment: 'Test ENV', stage: 'build', scriptHash: scriptHash("printf 'build complete\\n'") }),
  }));
  assert.equal(response.status, 409);
  assert.match((await response.json()).error, /脚本已变化/);
});

test('GET reads the selected Environment execution job by ID', async t => {
  const project = makeProject(t);
  const started = await POST(new Request('http://localhost/api/environment-execution', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ project, environment: 'Test ENV', stage: 'build', scriptHash: scriptHash("printf 'build complete\\n'") }),
  }));
  const { job: startedJob } = await started.json();
  const response = await GET(new Request(`http://localhost/api/environment-execution?project=${encodeURIComponent(project)}&environment=Test%20ENV&id=${encodeURIComponent(startedJob.id)}`));
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.job.id, startedJob.id);
  assert.equal(body.job.project, project);
  assert.equal(body.job.environment, 'Test ENV');
  assert.equal(body.job.stage, 'build');
  assert.ok(['running', 'succeeded'].includes(body.job.status));
});

test('GET checks the configured build version against the current project version', async t => {
  const project = makeProject(t, {
    versionCheck: { script: "printf '%s' \"$ALPHA_WORKSPACE_VERSION\"" },
  });
  const response = await GET(new Request(`http://localhost/api/environment-execution?project=${encodeURIComponent(project)}&environment=Test%20ENV&checkVersion=1`));
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.buildVersion.status, 'current');
  assert.equal(body.buildVersion.actualVersion, 'Alpha 0.1.000');
  assert.equal(body.buildVersion.expectedVersion, 'Alpha 0.1.000');
});

test('DELETE stops the selected Environment process and returns its stopped job', async t => {
  const project = makeProject(t, {
    devStart: { script: 'sleep 10' },
  });
  const started = await POST(new Request('http://localhost/api/environment-execution', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ project, environment: 'Test ENV', stage: 'start', mode: 'dev', scriptHash: scriptHash('sleep 10') }),
  }));
  const { job: startedJob } = await started.json();
  const response = await DELETE(new Request(`http://localhost/api/environment-execution?project=${encodeURIComponent(project)}&environment=Test%20ENV&id=${encodeURIComponent(startedJob.id)}`, { method: 'DELETE' }));
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.job.id, startedJob.id);
  assert.equal(body.job.status, 'stopped');
  assert.equal(body.job.environment, 'Test ENV');
  assert.equal(body.job.mode, 'dev');
});

test('install path validation rejects a symlinked parent when the destination leaf is missing', async t => {
  const project = makeProject(t, {
    versionCheck: { script: "printf '%s' \"$ALPHA_WORKSPACE_VERSION\"" },
    install: { script: 'mkdir -p "$ALPHA_WORKSPACE_INSTALL_DIRECTORY"' },
    installDirectory: 'linked-out/not-created',
  });
  const projectDir = path.join(PROJECTS_ROOT, project);
  const outside = path.join(PROJECTS_ROOT, `${project}-outside`);
  fs.mkdirSync(outside, { recursive: true });
  fs.symlinkSync(outside, path.join(projectDir, 'Test ENV', 'linked-out'), 'dir');
  t.after(() => fs.rmSync(outside, { recursive: true, force: true }));
  const response = await POST(new Request('http://localhost/api/environment-execution', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ project, environment: 'Test ENV', stage: 'install', scriptHash: scriptHash('mkdir -p "$ALPHA_WORKSPACE_INSTALL_DIRECTORY"') }),
  }));
  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /符号链接逃逸/);
  assert.equal(fs.existsSync(path.join(outside, 'not-created')), false);
});

test('install marker records project version and mismatches after versionLabel changes', async t => {
  const project = makeProject(t, {
    versionCheck: { script: "printf '%s' \"$ALPHA_WORKSPACE_VERSION\"" },
    install: { script: 'mkdir -p "$ALPHA_WORKSPACE_INSTALL_DIRECTORY"' },
    installDirectory: 'install-root',
  });
  const projectDir = path.join(PROJECTS_ROOT, project);
  const docsFile = path.join(projectDir, '.Alpha_Workspace', 'project.json');
  const installScript = 'mkdir -p "$ALPHA_WORKSPACE_INSTALL_DIRECTORY"';
  const started = await POST(new Request('http://localhost/api/environment-execution', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ project, environment: 'Test ENV', stage: 'install', scriptHash: scriptHash(installScript) }),
  }));
  assert.equal(started.status, 202);
  const { job: startedJob } = await started.json();
  for (let attempt = 0; attempt < 50; attempt++) {
    const poll = await GET(new Request(`http://localhost/api/environment-execution?project=${encodeURIComponent(project)}&environment=Test%20ENV&id=${encodeURIComponent(startedJob.id)}`));
    const body = await poll.json();
    if (body.job.status !== 'running') {
      assert.equal(body.job.status, 'succeeded');
      break;
    }
    await new Promise(resolve => setTimeout(resolve, 20));
  }
  const markerPath = path.join(projectDir, 'Test ENV', 'install-root', '.alpha-workspace-install.json');
  const marker = JSON.parse(fs.readFileSync(markerPath, 'utf8'));
  assert.equal(marker.projectVersion, 'Alpha 0.1.000');
  assert.equal(typeof marker.installedAt, 'string');
  const matched = await GET(new Request(`http://localhost/api/environment-execution?project=${encodeURIComponent(project)}&environment=Test%20ENV&checkVersion=1`));
  const matchedBody = await matched.json();
  assert.equal(matched.status, 200);
  assert.equal(matchedBody.installation.installed, true);
  assert.equal(matchedBody.installation.installedVersion, 'Alpha 0.1.000');
  const docs = JSON.parse(fs.readFileSync(docsFile, 'utf8'));
  docs.versionLabel = 'Alpha 0.2.000';
  fs.writeFileSync(docsFile, JSON.stringify(docs));
  const mismatched = await GET(new Request(`http://localhost/api/environment-execution?project=${encodeURIComponent(project)}&environment=Test%20ENV&checkVersion=1`));
  const mismatchedBody = await mismatched.json();
  assert.equal(mismatched.status, 200);
  assert.equal(mismatchedBody.installation.installed, false);
  assert.equal(mismatchedBody.installation.installedVersion, 'Alpha 0.1.000');
  assert.match(mismatchedBody.installation.message, /不一致/);
});
