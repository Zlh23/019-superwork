import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {readProject}=require('../../../src/ProjectDocuments/readProject.cjs');
const {validateDocumentRules,prepareSourceOwnership}=require('../../../src/FileRules/public.cjs');
const {buildSourceOwnershipIndex,listSourceFiles}=require('../../../src/FileRules/sourceOwnership.cjs');

function fixture(t,files,docs) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'struct-rules-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  fs.mkdirSync(path.join(dir,'Backend ENV/src/Example'),{recursive:true});
  for(const [name,content] of files) fs.writeFileSync(path.join(dir,name),content);
  const docsDir=path.join(dir,'_docs');
  fs.mkdirSync(path.join(docsDir,'_Backend-ENV/Example'),{recursive:true});
  fs.writeFileSync(path.join(docsDir,'__Project.md'),'# Demo\n- [Backend ENV](_Backend-ENV/_Backend-ENV.md)');
  fs.writeFileSync(path.join(docsDir,'_Backend-ENV/_Backend-ENV.md'),'# Backend ENV');
  fs.writeFileSync(path.join(docsDir,'_Backend-ENV/Example/Example.md'),'# Example');
  for(const [name,content] of docs) {
    const docPath = name.replace('Backend-ENV','_Backend-ENV');
    fs.writeFileSync(path.join(docsDir,docPath),content);
  }
  const env=[{name:'Backend ENV',parts:{domains:[{name:'Example',documents:[]}]}}];
  return {dir,docsDir,env,build:()=>buildSourceOwnershipIndex(dir,env,{enforceDomainLayout:true})};
}

test('domain names must be globally unique',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'domain-unique-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const docs=path.join(dir,'_docs');
  fs.mkdirSync(path.join(docs,'_Backend-ENV/Example'),{recursive:true});
  fs.mkdirSync(path.join(docs,'_UI-ENV/Example'),{recursive:true});
  fs.writeFileSync(path.join(docs,'__Project.md'),'# Demo\n- [Backend ENV](_Backend-ENV/_Backend-ENV.md)\n- [UI ENV](_UI-ENV/_UI-ENV.md)');
  fs.writeFileSync(path.join(docs,'_Backend-ENV/_Backend-ENV.md'),'# Backend ENV');
  fs.writeFileSync(path.join(docs,'_UI-ENV/_UI-ENV.md'),'# UI ENV');
  fs.writeFileSync(path.join(docs,'_Backend-ENV/Example/Example.md'),'# Example');
  fs.writeFileSync(path.join(docs,'_UI-ENV/Example/Example.md'),'# Example');
  const workspace=readProject(docs);
  const result=validateDocumentRules(docs,{workspace});
  assert.ok(result.errors.some(e=>e.includes('全局唯一')));
});

test('interface can only be implemented by one aspect',t=>{
  const {dir,docsDir,env,build}=fixture(t,[['Backend ENV/src/Example/one.ts',''],['Backend ENV/src/Example/two.ts','']],
    [['Backend-ENV/Example/one.md','# A\n实现 Interface：`read()`'],['Backend-ENV/Example/two.md','# B\n实现 Interface：`read()`']]);
  const workspace=readProject(docsDir);
  const result=validateDocumentRules(docsDir,{workspace});
  assert.ok(result.errors.some(e=>e.includes('多个 Aspect')));
});

test('declared interface must have an implementation aspect',t=>{
  const {dir,docsDir,build}=fixture(t,[['Backend ENV/src/Example/one.ts','']],
    [['Backend-ENV/Example/one.md','# A\n实现 Interface：`read()`'],['Backend-ENV/Example/Example.md','# Example\n## 接口\n```interfaces\nwrite() → {{Data}}\n```']]);
  const workspace=readProject(docsDir);
  const result=validateDocumentRules(docsDir,{workspace});
  assert.ok(result.errors.some(e=>e.includes('缺少实现')));
});

test('interface signature normalization for ownership',t=>{
  const {docsDir}=fixture(t,[['Backend ENV/src/Example/one.ts',''],['Backend ENV/src/Example/two.ts','']],
    [['Backend-ENV/Example/one.md','# A\n实现 Interface：`read(a, b)`'],['Backend-ENV/Example/two.md','# B\n实现 Interface：`read( a ,b )`']]);
  const workspace=readProject(docsDir);
  const result=validateDocumentRules(docsDir,{workspace});
  assert.ok(result.errors.some(e=>e.includes('多个 Aspect')));
});

test('source must be in own environment and domain',t=>{
  const {dir}=fixture(t,[['Backend ENV/src/Example/one.ts','']],[['Backend-ENV/Example/one.md','# A\n实现文件：`Backend ENV/src/Example/one.ts`\n实现文件：`UI ENV/src/Example/two.ts`\n实现文件：`Backend ENV/src/Other/three.ts`']]);
  const docsDir=path.join(dir,'_docs');
  const workspace=readProject(docsDir);
  const result=validateDocumentRules(docsDir,{workspace});
  assert.ok(result.errors.some(e=>e.includes('跨 Environment')));
  assert.ok(result.errors.some(e=>e.includes('跨 Domain')));
});

test('source path validation rejects traversal and illegal characters',t=>{
  const {dir}=fixture(t,[['Backend ENV/src/Example/one.ts','']],[['Backend-ENV/Example/one.md','# A\n实现文件：`Backend ENV/src/Example/one.ts`\n实现文件：`Backend ENV/src/Example/../Other/x.ts`\n实现文件：`Backend ENV/src/Example/a\0b.ts`\n实现文件：`Backend ENV/src/Example/../../etc/passwd`']]);
  const docsDir=path.join(dir,'_docs');
  const workspace=readProject(docsDir);
  const result=validateDocumentRules(docsDir,{workspace});
  assert.ok(result.errors.some(e=>e.includes('非法实现路径')));
});

test('symlinks in source tree are detected',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'symlink-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  fs.mkdirSync(path.join(dir,'Backend ENV/src/Example'),{recursive:true});
  fs.writeFileSync(path.join(dir,'Backend ENV/src/Example/real.ts'),'');
  fs.symlinkSync(path.join(dir,'Backend ENV/src/Example/real.ts'),path.join(dir,'Backend ENV/src/Example/link.ts'));
  const files=listSourceFiles(dir);
  assert.equal(files.length,1);
  assert.equal(files[0],'Backend ENV/src/Example/real.ts');
  const env=[{name:'Backend ENV',parts:{domains:[{name:'Example',documents:[]}]}}];
  const index=buildSourceOwnershipIndex(dir,env,{enforceDomainLayout:true});
  assert.ok(index.errors.some(e=>e.includes('源码树禁止符号链接：Backend ENV/src/Example/link.ts')));
});

test('duplicate claims detected for same file',t=>{
  const {dir}=fixture(t,[['Backend ENV/src/Example/shared.ts','']],[['Backend-ENV/Example/one.md','# A\n实现文件：`Backend ENV/src/Example/shared.ts`'],['Backend-ENV/Example/two.md','# B\n实现文件：`Backend ENV/src/Example/shared.ts`']]);
  const docsDir=path.join(dir,'_docs');
  const workspace=readProject(docsDir);
  const result=validateDocumentRules(docsDir,{workspace});
  assert.ok(result.errors.some(e=>e.includes('重复认领')));
});

test('uncreated source is a clear validation error; real zero-line files are reported as zero',t=>{
  const {dir}=fixture(t,[['Backend ENV/src/Example/empty.ts','']],[['Backend-ENV/Example/one.md','# A\n实现文件：`Backend ENV/src/Example/future.ts`\n实现文件：`Backend ENV/src/Example/empty.ts`']]);
  const docsDir=path.join(dir,'_docs');
  const workspace=readProject(docsDir);
  const index=prepareSourceOwnership({projectDir:dir,environments:workspace.environments,options:{enforceDomainLayout:true}});
  const record=index.owners.find(r=>r.ownerId==='one.md');
  const doc=record.document;
  assert.equal(doc.resolvedImplementationFiles.length,1);
  assert.ok(doc.resolvedImplementationFiles[0].endsWith('empty.ts'));
  assert.equal(doc.resolvedImplementationFileStats[0].lineCount,0);
  assert.ok(index.errors.some(e=>e.includes('实现文件不存在') && e.includes('future.ts')));
  assert.equal(doc.sourceClaims,undefined);
});

test('validation is read-only',t=>{
  const {dir,build}=fixture(t,[['Backend ENV/src/Example/one.ts','content']],[['Backend-ENV/Example/one.md','# A\n实现文件：`Backend ENV/src/Example/one.ts`']]);
  const before=fs.readFileSync(path.join(dir,'Backend ENV/src/Example/one.ts'),'utf8');
  build();
  const after=fs.readFileSync(path.join(dir,'Backend ENV/src/Example/one.ts'),'utf8');
  assert.equal(before,after);
});

test('interface signature with complex types',t=>{
  const {docsDir}=fixture(t,[['Backend ENV/src/Example/one.ts',''],['Backend ENV/src/Example/two.ts','']],
    [['Backend-ENV/Example/one.md','# A\n实现 Interface：`read(a: number, b: string)`'],['Backend-ENV/Example/two.md','# B\n实现 Interface：`read(a: number, b: string)`']]);
  const workspace=readProject(docsDir);
  const result=validateDocumentRules(docsDir,{workspace});
  assert.ok(result.errors.some(e=>e.includes('多个 Aspect')));
});

test('overloaded interface signatures can belong to separate aspects',t=>{
  const {docsDir}=fixture(t,[['Backend ENV/src/Example/one.ts',''],['Backend ENV/src/Example/two.ts','']],
    [['Backend-ENV/Example/Example.md','# Example\n## 接口\n```interfaces\nread(value: string) → string\nread(value: number) → number\n```'],
     ['Backend-ENV/Example/one.md','# Aspect A\n实现 Interface：`read(value: string)`'],
     ['Backend-ENV/Example/two.md','# Aspect B\n实现 Interface：`read(value: number)`']]);
  const workspace=readProject(docsDir);
  const result=validateDocumentRules(docsDir,{workspace});
  assert.equal(result.ok,true,result.errors.join('\n'));
});

test('domain main file cannot claim source',t=>{
  const {dir}=fixture(t,[['Backend ENV/src/Example/one.ts','']],[['Backend-ENV/Example/Example.md','# Example\n实现文件：`Backend ENV/src/Example/one.ts`']]);
  const docsDir=path.join(dir,'_docs');
  const workspace=readProject(docsDir);
  const result=validateDocumentRules(docsDir,{workspace});
  assert.ok(result.errors.some(e=>e.includes('Domain 主文件')));
});

test('test files not in src',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'test-files-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  fs.mkdirSync(path.join(dir,'Backend ENV/src/Example'),{recursive:true});
  fs.writeFileSync(path.join(dir,'Backend ENV/src/Example/one.test.ts'),'');
  const env=[{name:'Backend ENV',parts:{domains:[{name:'Example',documents:[]}]}}];
  const index=buildSourceOwnershipIndex(dir,env,{enforceDomainLayout:true});
  assert.ok(index.errors.some(e=>e.includes('测试文件')));
});

test('files in root src are diagnostics',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'root-src-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  fs.mkdirSync(path.join(dir,'src'),{recursive:true});
  fs.writeFileSync(path.join(dir,'src/orphan.ts'),'');
  const env=[];
  const index=buildSourceOwnershipIndex(dir,env,{enforceDomainLayout:true});
  assert.ok(index.errors.some(e=>e.includes('缺少 Environment')));
});

test('unclaimed source files are reported',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'unclaimed-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  fs.mkdirSync(path.join(dir,'Backend ENV/src/Example'),{recursive:true});
  fs.writeFileSync(path.join(dir,'Backend ENV/src/Example/claimed.ts'),'');
  fs.writeFileSync(path.join(dir,'Backend ENV/src/Example/unclaimed.ts'),'');
  const env=[{name:'Backend ENV',parts:{domains:[{name:'Example',documents:[]}]}}];
  const index=buildSourceOwnershipIndex(dir,env,{enforceDomainLayout:true});
  const record=index.owners.find(r=>r.ownerId==='Example.md');
  assert.equal(record.document.resolvedImplementationFiles.length,0);
  assert.equal(index.coveredCanonicalPaths.size,0);
  assert.ok(index.sourceFiles.length>=2);
  assert.equal(record.document.sourceClaims,undefined);
});

test('pattern-based claims',t=>{
  const {dir}=fixture(t,[['Backend ENV/src/Example/one.ts',''],['Backend ENV/src/Example/two.ts','']],
    [['Backend-ENV/Example/one.md','# A\n实现文件：`Backend ENV/src/Example/*.ts`']]);
  const docsDir=path.join(dir,'_docs');
  const workspace=readProject(docsDir);
  const index=prepareSourceOwnership({projectDir:dir,environments:workspace.environments,options:{enforceDomainLayout:true}});
  const record=index.owners.find(r=>r.ownerId==='one.md');
  assert.equal(record.document.resolvedImplementationFiles.length,2);
  assert.equal(record.document.resolvedImplementationFileStats.length,2);
  assert.equal(record.document.sourceClaims,undefined);
});
