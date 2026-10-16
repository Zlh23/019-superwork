import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {readProject}=require('../../../src/ProjectDocuments/readProject.cjs');
const {validateDocumentRules}=require('../../../src/FileRules/public.cjs');
const {buildSourceOwnershipIndex,listSourceFiles}=require('../../../src/FileRules/sourceOwnership.cjs');

function fixture(t,files,docs,claims={}) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'structure-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  for(const [name,content] of files) {
    const file=path.join(dir,name);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,content);
  }
  const docsDir=path.join(dir,'_docs');
  fs.mkdirSync(path.join(docsDir,'_Backend-ENV/Example'),{recursive:true});
  fs.writeFileSync(path.join(docsDir,'__Project.md'),'# Demo\n- [Backend ENV](_Backend-ENV/_Backend-ENV.md)');
  fs.writeFileSync(path.join(docsDir,'_Backend-ENV/_Backend-ENV.md'),'# Backend ENV');
  fs.writeFileSync(path.join(docsDir,'_Backend-ENV/Example/Example.md'),'# Example');
  for(const [name,content] of docs) {
    const file=path.join(docsDir,name.replace('Backend-ENV','_Backend-ENV'));
    fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,content);
  }
  fs.writeFileSync(path.join(docsDir,'__SourceMap.json'),JSON.stringify(claims,null,2));
  return {dir,docsDir,workspace:readProject(docsDir)};
}

test('Domain names are globally unique',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'domain-unique-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const docs=path.join(dir,'_docs');
  for(const env of ['Backend-ENV','UI-ENV']) {
    fs.mkdirSync(path.join(docs,`_${env}/Example`),{recursive:true});
    fs.writeFileSync(path.join(docs,`_${env}/_${env}.md`),`# ${env}`);
    fs.writeFileSync(path.join(docs,`_${env}/Example/Example.md`),'# Example');
  }
  fs.writeFileSync(path.join(docs,'__Project.md'),'# Demo\n- [Backend ENV](_Backend-ENV/_Backend-ENV.md)\n- [UI ENV](_UI-ENV/_UI-ENV.md)');
  fs.writeFileSync(path.join(docs,'__SourceMap.json'),'{}');
  const result=validateDocumentRules(docs,{workspace:readProject(docs)});
  assert.ok(result.errors.some(error=>error.includes('全局唯一')));
});

test('interface implementation remains unique and every interface has an Aspect',t=>{
  const {docsDir,workspace}=fixture(t,[],[
    ['Backend-ENV/Example/one.md','# One\n实现 Interface：`read()`'],
    ['Backend-ENV/Example/two.md','# Two\n实现 Interface：`read()`'],
    ['Backend-ENV/Example/Example.md','# Example'],
    ['Backend-ENV/Example/Interfaces/write.md','# write()\n写入数据'],
  ]);
  const errors=validateDocumentRules(docsDir,{workspace}).errors.join('\n');
  assert.match(errors,/接口被多个 Aspect 认领/);
  assert.match(errors,/write\(\).*接口缺少实现 Aspect/);
});

test('every Feature Group must contain at least one project Feature',t=>{
  const {docsDir,workspace}=fixture(t,[],[
    ['Backend-ENV/Example/capabilities.md','# Capabilities\n## Project reading\n- The workspace lists available projects.\n## Empty group\n'],
  ]);
  const errors=validateDocumentRules(docsDir,{workspace}).errors;
  assert.ok(errors.some(error=>error.includes('Feature Group「Empty group」必须至少包含一个 Feature')));
});

test('each real source is mapped to an existing Aspect and zero-line files stay zero',t=>{
  const pathName='Backend ENV/src/Example/empty.ts';
  const {docsDir,workspace}=fixture(t,[[pathName,'']],[['Backend-ENV/Example/one.md','# One']],{
    [pathName]:['Backend ENV/Example/one.md'],
  });
  const result=validateDocumentRules(docsDir,{workspace});
  assert.equal(result.ok,true,result.errors.join('\n'));
  const aspect=workspace.environments[0].parts.domains[0].documents[0];
  assert.deepEqual(aspect.resolvedImplementationFiles,[pathName]);
  assert.deepEqual(aspect.resolvedImplementationFileStats,[{path:pathName,lineCount:0}]);
});

test('one source can be mapped to multiple Aspects',t=>{
  const file='Backend ENV/src/Example/shared.ts';
  const {docsDir,workspace}=fixture(t,[[file,'export const x=1;']],[
    ['Backend-ENV/Example/one.md','# One'],['Backend-ENV/Example/two.md','# Two'],
  ],{[file]:['Backend ENV/Example/one.md','Backend ENV/Example/two.md']});
  const result=validateDocumentRules(docsDir,{workspace});
  assert.equal(result.ok,true,result.errors.join('\n'));
  assert.deepEqual(workspace.environments[0].parts.domains[0].documents.map(aspect=>aspect.resolvedImplementationFiles),[[file],[file]]);
});

test('missing and unclaimed files are diagnosed independently',t=>{
  const file='Backend ENV/src/Example/present.ts';
  const {dir,docsDir,workspace}=fixture(t,[[file,'']],[['Backend-ENV/Example/one.md','# One']],{
    'Backend ENV/src/Example/missing.ts':['Backend ENV/Example/one.md'],
  });
  const result=validateDocumentRules(docsDir,{workspace});
  assert.ok(result.errors.some(error=>error.includes('映射目标不存在')&&error.includes('missing.ts')));
  assert.ok(result.errors.some(error=>error.includes('未被任何 Aspect 认领')&&error.includes('present.ts')));
  const index=buildSourceOwnershipIndex(dir,workspace.environments,{docsDir,enforceDomainLayout:true});
  assert.equal(index.sourceFiles.length,1);
});

test('source map rejects unsafe paths, duplicate owners and unknown Aspects',t=>{
  const present='Backend ENV/src/Example/one.ts';
  const {docsDir,workspace}=fixture(t,[[present,'']],[['Backend-ENV/Example/one.md','# One']],{
    [present]:['Backend ENV/Example/one.md','Backend ENV/Example/one.md','Backend ENV/Example/missing.md'],
    'Backend ENV/src/Example/../escape.ts':['Backend ENV/Example/one.md'],
  });
  const errors=validateDocumentRules(docsDir,{workspace}).errors.join('\n');
  assert.match(errors,/非法源码路径/);
  assert.match(errors,/重复/);
  assert.match(errors,/Aspect 不存在/);
});

test('source claims stay within the source Environment and Domain; shared can be shared',t=>{
  const files=[
    ['Backend ENV/src/Other/one.ts',''],
    ['Backend ENV/src/shared/common.ts',''],
    ['UI ENV/src/Example/foreign.ts',''],
  ];
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'source-boundary-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  for(const [name,content] of files){const file=path.join(dir,name);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,content);}
  const docsDir=path.join(dir,'_docs');fs.mkdirSync(path.join(docsDir,'_Backend-ENV/Example'),{recursive:true});
  fs.writeFileSync(path.join(docsDir,'__SourceMap.json'),JSON.stringify({
    'Backend ENV/src/Other/one.ts':['Backend ENV/Example/one.md'],
    'Backend ENV/src/shared/common.ts':['Backend ENV/Example/one.md'],
    'UI ENV/src/Example/foreign.ts':['Backend ENV/Example/one.md'],
  }));
  const env=[{name:'Backend ENV',parts:{domains:[{name:'Example',documents:[{id:'one.md',implementedInterfaces:[]}]}]}}];
  const index=buildSourceOwnershipIndex(dir,env,{docsDir,enforceDomainLayout:true});
  assert.ok(index.errors.some(error=>error.includes('跨 Domain')));
  assert.ok(index.errors.some(error=>error.includes('跨 Environment')));
});

test('source tree symlinks are rejected and excluded from inventory',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'source-link-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const base=path.join(dir,'Backend ENV/src/Example');fs.mkdirSync(base,{recursive:true});
  fs.writeFileSync(path.join(base,'real.ts'),'');fs.symlinkSync(path.join(base,'real.ts'),path.join(base,'link.ts'));
  fs.mkdirSync(path.join(dir,'_docs'),{recursive:true});fs.writeFileSync(path.join(dir,'_docs/__SourceMap.json'),'{}');
  assert.deepEqual(listSourceFiles(dir),['Backend ENV/src/Example/real.ts']);
  const env=[{name:'Backend ENV',parts:{domains:[]}}];
  const errors=buildSourceOwnershipIndex(dir,env,{docsDir:path.join(dir,'_docs')}).errors.join('\n');
  assert.match(errors,/禁止符号链接/);
});

test('source validation is read-only',t=>{
  const file='Backend ENV/src/Example/one.ts';
  const {docsDir}=fixture(t,[[file,'source']],[['Backend-ENV/Example/one.md','# One']],{
    [file]:['Backend ENV/Example/one.md'],
  });
  const full=path.join(path.dirname(docsDir),file),before=fs.readFileSync(full,'utf8');
  validateDocumentRules(docsDir,{workspace:readProject(docsDir)});
  assert.equal(fs.readFileSync(full,'utf8'),before);
});

test('test files are rejected inside src',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'source-test-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  fs.mkdirSync(path.join(dir,'Backend ENV/src/Example'),{recursive:true});
  fs.writeFileSync(path.join(dir,'Backend ENV/src/Example/one.test.ts'),'');
  fs.mkdirSync(path.join(dir,'_docs'),{recursive:true});fs.writeFileSync(path.join(dir,'_docs/__SourceMap.json'),'{}');
  const index=buildSourceOwnershipIndex(dir,[],{docsDir:path.join(dir,'_docs')});
  assert.ok(index.errors.some(error=>error.includes('测试文件不得位于 src/')));
});
