import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath, URL } from 'node:url';

function resolveRepoFile(relativePath) {
  return fileURLToPath(new URL(relativePath, import.meta.url));
}

test('app entries re-export the current UI framework components', () => {
  const pageSrc = readFileSync(resolveRepoFile('../../app/page.tsx'), 'utf-8');
  const layoutSrc = readFileSync(resolveRepoFile('../../app/layout.tsx'), 'utf-8');
  assert.ok(pageSrc.includes('export { default } from'));
  assert.ok(layoutSrc.includes('export { default'));
});
