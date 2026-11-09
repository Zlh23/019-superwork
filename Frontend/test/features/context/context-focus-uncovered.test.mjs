import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFeatureFocus, writeFeatureFocus } from '../../../../Frontend/src/WorkspaceLayout/featureFocus.ts';
import { focusToken } from '../../../../Frontend/src/WorkspaceLayout/navigation/focusToken.ts';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../');

async function sourceFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(entries.map(entry => entry.isDirectory()
    ? sourceFiles(path.join(directory, entry.name))
    : /\.tsx?$/.test(entry.name) ? [path.join(directory, entry.name)] : []));
  return nested.flat();
}

test('Feature focus accepts only the last valid stable ID and writes one value', () => {
  assert.deepEqual(readFeatureFocus('?featureId=first&featureId=bad%00id&featureId=last'), ['last']);
  const url = new URL('http://localhost/?featureId=old&featureId=older');
  writeFeatureFocus(url, ['first', 'selected']);
  assert.deepEqual(url.searchParams.getAll('featureId'), ['selected']);
  writeFeatureFocus(url, []);
  assert.equal(url.searchParams.has('featureId'), false);
});

test('focus tokens are stable and isolate prefixes and values', () => {
  const path = 'Frontend/src/WorkspaceLayout/useProjectWorkspace.ts';
  const token = focusToken('s', path);
  assert.match(token, /^s[a-f0-9]{16}$/);
  assert.equal(focusToken('s', path), token);
  assert.notEqual(focusToken('s', `${path}.bak`), token);
  assert.notEqual(focusToken('f', path), token);
});

test('Frontend and Backend communicate through HTTP; only DTO types cross the source boundary', async () => {
  const explorerFiles = await sourceFiles(path.join(projectRoot, 'Frontend/src/ProjectExplorer'));
  const workspaceLayout = await sourceFiles(path.join(projectRoot, 'Frontend/src/WorkspaceLayout'));
  const frontendFiles = await sourceFiles(path.join(projectRoot, 'Frontend/src'));
  const backendFiles = await sourceFiles(path.join(projectRoot, 'Backend/src'));
  const imports = async files => Promise.all(files.map(async file => ({ file, source: await readFile(file, 'utf8') })));
  const explorer = await imports(explorerFiles);
  const layout = await imports(workspaceLayout);
  const frontend = await imports(frontendFiles);
  const backend = await imports(backendFiles);
  const runtimeImportFrom = (source, domains) => new RegExp(`import\\s+(?!type\\b)[^;]*?from\\s+["'][^"']*(?:@/(?:${domains})/|\\./(?:${domains})/|../(?:${domains})/)`).test(source);

  assert.equal(explorer.some(file => runtimeImportFrom(file.source, 'WorkspaceLayout')), false, 'ProjectExplorer must not import WorkspaceLayout at runtime');
  assert.equal(frontend.some(file => runtimeImportFrom(file.source, 'ProjectData|ProjectValidation')), false, 'Frontend may consume Backend DTO types, but runtime requests must use HTTP');
  assert.equal(backend.some(file => runtimeImportFrom(file.source, 'ProjectExplorer|WorkspaceLayout|ProjectTestView')), false, 'Backend must not import Frontend runtime modules');
  assert.ok(layout.some(file => /useProjectWorkspace/.test(file.source)), 'WorkspaceLayout composes the frontend project-workspace HTTP client');
  assert.ok(layout.some(file => /useDocumentFocus/.test(file.source)), 'WorkspaceLayout owns document navigation');

  const apiRouteRoot = path.join(projectRoot, 'Frontend/app/api');
  const apiRoutes = (await sourceFiles(apiRouteRoot)).filter(file => file.endsWith('/route.ts'));
  assert.ok(apiRoutes.length > 0, 'Frontend should expose same-origin API adapters');
  for (const route of await imports(apiRoutes)) {
    assert.match(route.source, /from ["'][^"']*backendProxy["']/u, `${path.relative(projectRoot, route.file)} must delegate to the HTTP proxy`);
    assert.doesNotMatch(route.source, /from ["'][^"']*(?:Backend|ProjectData|ProjectValidation)[/"']/u, `${path.relative(projectRoot, route.file)} must not import backend route code`);
  }

  const backendServer = await readFile(path.join(projectRoot, 'Backend/src/server.ts'), 'utf8');
  for (const route of ['/api/mcp', '/api/projects', '/api/project', '/api/project/source', '/api/project/events', '/api/roadmap', '/api/test-runs']) {
    assert.ok(backendServer.includes(`"${route}"`), `Backend HTTP server must dispatch ${route}`);
  }
});
