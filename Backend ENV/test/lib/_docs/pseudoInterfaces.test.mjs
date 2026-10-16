import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {readProject} = require('../../../src/ProjectDocuments/readProject.cjs');
const {pseudoInterfaces} = require('../../../src/ProjectDocuments/loadWorkspaceDocs.cjs');

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pseudo-'));
  t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
  const docs = path.join(dir, '_docs');
  fs.mkdirSync(path.join(docs, '_Backend-ENV/Example'), {recursive: true});
  fs.writeFileSync(path.join(docs, '__Project.md'), '# Demo\n- [Backend ENV](_Backend-ENV/_Backend-ENV.md)');
  fs.writeFileSync(path.join(docs, '_Backend-ENV/_Backend-ENV.md'), '# Backend ENV');
  fs.writeFileSync(path.join(docs, '_Backend-ENV/Example/Example.md'), '# Example');
  return {dir, docs};
}

test('pseudoInterfaces: only first ## 伪代码 section is processed', () => {
  const md = '## 伪代码\n```pseudo\nread()\n  first body\n```\n## 其他\n## 伪代码\n```pseudo\nwrite()\n  second body\n```\n';
  const result = pseudoInterfaces(md);
  assert.equal(result.length, 1);
  assert.equal(result[0].sig, 'read()');
  assert.equal(result[0].pseudo, 'first body');
});

test('pseudoInterfaces: non-declared interface pseudocode is not added to domain', (t) => {
  const {docs} = fixture(t);
  fs.writeFileSync(path.join(docs, '_Backend-ENV/Example/read.md'),
    '# 读取\n实现 Interface：`read()`\n## 伪代码\n```pseudo\nread()\n  declared body\nundeclared()\n  undeclared body\n```\n');
  const domain = readProject(docs).environments[0].parts.domains[0];
  assert.equal(domain.interfaces.length, 1);
  assert.equal(domain.interfaces[0].sig, 'read()');
  assert.equal(domain.interfaces[0].pseudo, 'declared body');
});

test('pseudoInterfaces: empty pseudocode section', () => {
  const md = '## 伪代码\nNo fences here.\n';
  const result = pseudoInterfaces(md);
  assert.deepEqual(result, []);
});

test('pseudoInterfaces: interface with typed parameters', () => {
  const md = '## 伪代码\n```pseudo\nread(a: number, b: string)\n  body\n```\n';
  const result = pseudoInterfaces(md);
  assert.equal(result.length, 1);
  assert.equal(result[0].sig, 'read(a: number, b: string)');
});

test('pseudoInterfaces: interface with object parameters', () => {
  const md = '## 伪代码\n```pseudo\ncreate({ name, age })\n  body\n```\n';
  const result = pseudoInterfaces(md);
  assert.equal(result.length, 1);
  assert.equal(result[0].sig, 'create({ name, age })');
});

test('pseudoInterfaces: interface with arrow return type', () => {
  const md = '## 伪代码\n```pseudo\nread() -> Data\n  body\n```\n';
  const result = pseudoInterfaces(md);
  assert.equal(result.length, 1);
  assert.equal(result[0].sig, 'read() -> Data');
});

test('pseudoInterfaces: interface with Unicode arrow return type', () => {
  const md = '## 伪代码\n```pseudo\nread() → {{Data}}\n  body\n```\n';
  const result = pseudoInterfaces(md);
  assert.equal(result.length, 1);
  assert.equal(result[0].sig, 'read() → {{Data}}');
});

test('multiple comma-separated implementations on one line', (t) => {
  const {docs} = fixture(t);
  fs.writeFileSync(path.join(docs, '_Backend-ENV/Example/read.md'),
    '# 读取\n实现 Interface：`read()`、`write()`、`delete()`\n');
  const aspect = readProject(docs).environments[0].parts.domains[0].documents[0];
  assert.deepEqual(aspect.implementedInterfaces, ['read()', 'write()', 'delete()']);
});

test('pseudoInterfaces: interface name at column 0 only', () => {
  const md = '## 伪代码\n```pseudo\n  indented()\nread()\n  body\n```\n';
  const result = pseudoInterfaces(md);
  assert.equal(result.length, 1);
  assert.equal(result[0].sig, 'read()');
});
