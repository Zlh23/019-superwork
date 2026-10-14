import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
const require = createRequire(import.meta.url);
const { withCompilationFiles, readCompilationFile } = require('../../../src/shared/compilationFiles.cjs');

test('编译文件快照嵌套复用，下一次请求重新读取', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'compile-files-'));
  const file = path.join(dir, 'document.md');
  try {
    fs.writeFileSync(file, 'before');
    withCompilationFiles(() => {
      assert.equal(readCompilationFile(file), 'before');
      fs.writeFileSync(file, 'after');
      assert.equal(withCompilationFiles(() => readCompilationFile(file)), 'before');
    });
    assert.equal(withCompilationFiles(() => readCompilationFile(file)), 'after');
  } finally { fs.rmSync(dir, { recursive:true, force:true }); }
});

test('完整独立校验只解析一次，每个文档文件只从磁盘读取一次', () => {
  const workspace = path.resolve('Backend ENV/src/Workspace');
  const result = JSON.parse(execFileSync(process.execPath, ['-e', `
    const fs = require('node:fs'), path = require('node:path');
    const workspace = ${JSON.stringify(workspace)};
    const parser = require(path.resolve(workspace,'../Compiler/flow/internal/parse.cjs'));
    let parses = 0;
    const parse = parser.parseFlow;
    parser.parseFlow = (...args) => { parses++; return parse(...args); };
    const validator = require(path.join(workspace,'validateWorkspaceDocs.cjs'));
    const reads = new Map(), read = fs.readFileSync;
    fs.readFileSync = (file,...args) => {
      if (typeof file === 'string' && file.endsWith('.md')) {
        const key=path.resolve(file); reads.set(key,(reads.get(key)||0)+1);
      }
      return read(file,...args);
    };
    const check = validator.validateWorkspaceDocs('./_docs');
    console.log(JSON.stringify({parses,ok:check.ok,errors:check.errors,warnings:check.warnings.length,duplicates:[...reads].filter(([,n])=>n>1)}));
  `], { encoding:'utf8' }));
  assert.equal(result.ok,false);
  assert.equal(result.errors.length,10);
  assert.ok(result.errors.every(error=>error.includes("实现文件不存在：")),JSON.stringify(result.errors));
  assert.equal(result.parses,1);
  assert.deepEqual(result.duplicates,[]);
});
