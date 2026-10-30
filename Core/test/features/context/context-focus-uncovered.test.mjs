import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFeatureFocus, writeFeatureFocus } from '../../../src/WorkspaceLayout/featureFocus.ts';
import { focusToken } from '../../../src/WorkspaceLayout/navigation/focusToken.ts';

const sourceRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../src');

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
  const path = 'Core/src/ProjectData/useProjectWorkspace.ts';
  const token = focusToken('s', path);
  assert.match(token, /^s[a-f0-9]{16}$/);
  assert.equal(focusToken('s', path), token);
  assert.notEqual(focusToken('s', `${path}.bak`), token);
  assert.notEqual(focusToken('f', path), token);
});

test('runtime dependencies follow the ProjectData, ProjectExplorer, WorkspaceLayout boundaries', async () => {
  const explorerFiles = await sourceFiles(path.join(sourceRoot, 'ProjectExplorer'));
  const dataFiles = await sourceFiles(path.join(sourceRoot, 'ProjectData'));
  const workspaceLayout = await sourceFiles(path.join(sourceRoot, 'WorkspaceLayout'));
  const imports = async files => Promise.all(files.map(async file => ({ file, source: await readFile(file, 'utf8') })));
  const explorer = await imports(explorerFiles);
  const data = await imports(dataFiles);
  const layout = await imports(workspaceLayout);
  const runtimeImportFrom = (source, domain) => new RegExp(`import\\s+(?!type\\b)[^;]*?from\\s+["'][^"']*(?:@/${domain}/|\\./${domain}/|../${domain}/)`).test(source);

  assert.equal(explorer.some(file => runtimeImportFrom(file.source, 'WorkspaceLayout')), false, 'ProjectExplorer must not import WorkspaceLayout at runtime');
  assert.equal(explorer.some(file => runtimeImportFrom(file.source, 'ProjectData')), false, 'ProjectExplorer may use ProjectData types, but not its runtime services');
  assert.equal(data.some(file => runtimeImportFrom(file.source, 'ProjectExplorer')), false, 'ProjectData must not import ProjectExplorer');
  assert.equal(data.some(file => runtimeImportFrom(file.source, 'WorkspaceLayout')), false, 'ProjectData must not import WorkspaceLayout');
  assert.ok(layout.some(file => /useProjectWorkspace/.test(file.source)), 'WorkspaceLayout composes ProjectData project state');
  assert.ok(layout.some(file => /useDocumentFocus/.test(file.source)), 'WorkspaceLayout owns document navigation');
});
