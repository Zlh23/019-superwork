import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
const require = createRequire(import.meta.url);
const {loadDomainInterfaces} = require('../../../src/ProjectDocuments/loadWorkspaceDocs.cjs');

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'alpha-1.1-interfaces-'));
  t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
  const docs = path.join(dir, '_docs');
  fs.mkdirSync(path.join(docs, '_Backend-ENV/Example'), {recursive: true});
  fs.writeFileSync(path.join(docs, '__Project.md'), '# Demo\n- [Backend ENV](_Backend-ENV/_Backend-ENV.md)');
  fs.writeFileSync(path.join(docs, '_Backend-ENV/_Backend-ENV.md'), '# Backend ENV');
  fs.writeFileSync(path.join(docs, '_Backend-ENV/Example/Example.md'), '# Example');
  return {dir, docs};
}

test('loads interface README files as {sig, markdown}', (t) => {
  const {docs} = fixture(t);
  fs.mkdirSync(path.join(docs, '_Backend-ENV/Example/Interfaces'), {recursive: true});
  fs.writeFileSync(path.join(docs, '_Backend-ENV/Example/Interfaces/read.md'),
    '# read() → {{Data}}\n\n读取文档并返回结构化数据。\n\n## 参数\n无\n\n## 返回值\n`{{Data}}` 对象');
  const result = loadDomainInterfaces(docs, '_Backend-ENV/_Backend-ENV.md', 'Example');
  assert.equal(result.length, 1);
  assert.equal(result[0].sig, 'read() → {{Data}}');
  assert.match(result[0].markdown, /读取文档/);
  assert.match(result[0].markdown, /## 参数/);
  assert.match(result[0].markdown, /^# read\(\) → \{\{Data\}\}/);
});

test('multiple interfaces are loaded and sorted by signature', (t) => {
  const {docs} = fixture(t);
  fs.mkdirSync(path.join(docs, '_Backend-ENV/Example/Interfaces'), {recursive: true});
  fs.writeFileSync(path.join(docs, '_Backend-ENV/Example/Interfaces/write.md'),
    '# write(value) → void\n写入数据');
  fs.writeFileSync(path.join(docs, '_Backend-ENV/Example/Interfaces/read.md'),
    '# read() → {{Data}}\n读取数据');
  const result = loadDomainInterfaces(docs, '_Backend-ENV/_Backend-ENV.md', 'Example');
  assert.equal(result.length, 2);
  assert.equal(result[0].sig, 'read() → {{Data}}');
  assert.equal(result[1].sig, 'write(value) → void');
});

test('interface path cannot escape the document root', (t) => {
  const {docs} = fixture(t);
  fs.mkdirSync(path.join(docs, '_Backend-ENV/Example/Interfaces'), {recursive: true});
  fs.writeFileSync(path.join(docs, '_Backend-ENV/Example/Interfaces/read.md'),
    '# read() → {{Data}}\n读取数据');
  const outsideFile = path.join(path.dirname(docs), 'outside.md');
  fs.writeFileSync(outsideFile, '# outside() → void\noutside');
  fs.symlinkSync(outsideFile, path.join(docs, '_Backend-ENV/Example/Interfaces/escape.md'), 'file');
  t.after(() => {
    fs.rmSync(path.join(docs, '_Backend-ENV/Example/Interfaces/escape.md'), {force: true});
    fs.rmSync(outsideFile, {force: true});
  });
  assert.throws(
    () => loadDomainInterfaces(docs, '_Backend-ENV/_Backend-ENV.md', 'Example'),
    /路径越界/
  );
});

test('nested Markdown is preserved in interface content', (t) => {
  const {docs} = fixture(t);
  fs.mkdirSync(path.join(docs, '_Backend-ENV/Example/Interfaces'), {recursive: true});
  fs.writeFileSync(path.join(docs, '_Backend-ENV/Example/Interfaces/process.md'),
    '# process(input, options?) → {{Result}}\n\n处理输入数据。\n\n## 步骤\n\n1. 校验输入\n2. 转换格式\n3. 返回结果\n\n```pseudo\nprocess(input, options)\n  if not validate(input): throw\n  return transform(input)\n```');
  const result = loadDomainInterfaces(docs, '_Backend-ENV/_Backend-ENV.md', 'Example');
  assert.equal(result.length, 1);
  assert.equal(result[0].sig, 'process(input, options?) → {{Result}}');
  assert.match(result[0].markdown, /校验输入/);
  assert.match(result[0].markdown, /```pseudo/);
  assert.match(result[0].markdown, /validate\(input\)/);
});

test('headings inside fenced code blocks do not split interface content', (t) => {
  const {docs} = fixture(t);
  fs.mkdirSync(path.join(docs, '_Backend-ENV/Example/Interfaces'), {recursive: true});
  fs.writeFileSync(path.join(docs, '_Backend-ENV/Example/Interfaces/render.md'),
    '# render(html) → string\n\n渲染 HTML。\n\n```html\n<div>\n## This is not a real heading\n</div>\n```');
  const result = loadDomainInterfaces(docs, '_Backend-ENV/_Backend-ENV.md', 'Example');
  assert.equal(result.length, 1);
  assert.equal(result[0].sig, 'render(html) → string');
  assert.match(result[0].markdown, /## This is not a real heading/);
});

test('invalid interface README with no H1 signature is skipped', (t) => {
  const {docs} = fixture(t);
  fs.mkdirSync(path.join(docs, '_Backend-ENV/Example/Interfaces'), {recursive: true});
  fs.writeFileSync(path.join(docs, '_Backend-ENV/Example/Interfaces/valid.md'),
    '# valid() → void\n有效接口');
  fs.writeFileSync(path.join(docs, '_Backend-ENV/Example/Interfaces/broken.md'),
    '## 没有一级标题的说明\n\n这不是一个有效的接口定义。');
  const result = loadDomainInterfaces(docs, '_Backend-ENV/_Backend-ENV.md', 'Example');
  assert.equal(result.length, 1);
  assert.equal(result[0].sig, 'valid() → void');
});

test('legacy controlled-flow declarations produce no interface content', (t) => {
  const {docs} = fixture(t);
  fs.writeFileSync(path.join(docs, '_Backend-ENV/Example/Example.md'),
    '# Example\n```controlled-flow\ndeclare environment Backend ENV\n  domain Example\n    legacy() → {{Data}}\n```');
  const result = loadDomainInterfaces(docs, '_Backend-ENV/_Backend-ENV.md', 'Example');
  assert.deepEqual(result, []);
});

test('empty Interfaces directory returns empty array', (t) => {
  const {docs} = fixture(t);
  fs.mkdirSync(path.join(docs, '_Backend-ENV/Example/Interfaces'), {recursive: true});
  const result = loadDomainInterfaces(docs, '_Backend-ENV/_Backend-ENV.md', 'Example');
  assert.deepEqual(result, []);
});

test('missing Interfaces directory returns empty array', (t) => {
  const {docs} = fixture(t);
  const result = loadDomainInterfaces(docs, '_Backend-ENV/_Backend-ENV.md', 'Example');
  assert.deepEqual(result, []);
});
