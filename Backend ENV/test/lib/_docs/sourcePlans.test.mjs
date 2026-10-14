import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {parseSourceChanges}=require('../../../src/ProjectDocuments/sourceChanges.cjs');
const {buildSourceOwnershipIndex}=require('../../../src/FileRules/sourceOwnership.cjs');
const fence=body=>'```source-changes\n'+body+'\n```';
const row='- id: change\n  action: delete\n  status: pending\n  path: Backend ENV/src/Example/old.ts\n  reason: 替换';

test('source changes parse real plans, reject invalid inputs and never treat examples as plans',()=>{
 assert.equal(parseSourceChanges(fence(row)).sourceChanges[0].action,'delete');
 assert.deepEqual(parseSourceChanges('```source-changes-example\n'+row+'\n```').sourceChanges,[]);
 assert.equal(parseSourceChanges(fence(row)+'\n'+fence(row)).sourceChangeErrors.length,1);
 for(const body of ['foo: bar','- nope','- [bad',row.replace('delete','execute'),row.replace('pending','flying'),row+'\n  unknown: x',row.replace('delete','move')]) {
  const parsed=parseSourceChanges(fence(body));
  assert.ok(parsed.sourceChangeErrors.length>0,body);
  assert.deepEqual(parsed.sourceChanges,[],body);
 }
 assert.deepEqual(parseSourceChanges('无计划'),{sourceChanges:[],sourceChangeErrors:[]});
});
function fixture(t,documents){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'source-plan-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 fs.mkdirSync(path.join(dir,'Backend ENV/src/Example'),{recursive:true});
 const env=[{name:'Backend ENV',parts:{domains:[{name:'Example',documents}]}}];
 return {dir,env,build:()=>buildSourceOwnershipIndex(dir,env,{enforceDomainLayout:true})};
}
const doc=(id,files,extra={})=>({id,path:`_Backend-ENV/Example/${id}`,implementationFiles:files,...extra});

test('uncreated owned file is pending with unknown lines; a real empty file is existing with zero lines',t=>{
 const future='Backend ENV/src/Example/future.ts',empty='Backend ENV/src/Example/empty.ts';
 const {dir,build}=fixture(t,[doc('one.md',[future,empty])]);
 fs.writeFileSync(path.join(dir,empty),'');
 const index=build();const claims=index.owners.find(r=>r.ownerId==='one.md').document.sourceClaims;
 assert.deepEqual(claims.find(c=>c.path===future),{path:future,status:'pending',kind:'file',lineCount:null});
 assert.deepEqual(claims.find(c=>c.path===empty),{path:empty,status:'existing',kind:'file',lineCount:0});
 assert.ok(index.errors.some(e=>e.includes('实现文件不存在')));
 assert.equal(fs.existsSync(path.join(dir,future)),false);
});
test('pending declarations cannot bypass scope, traversal or duplicate ownership',t=>{
 const future='Backend ENV/src/Example/future.ts';
 const {build}=fixture(t,[doc('one.md',[future,'Backend ENV/src/Example/../Other/x.ts','UI ENV/src/Example/x.ts']),doc('two.md',['Backend ENV/src/Example/*.ts'])]);
 const index=build();
 assert.ok(index.errors.some(e=>e.includes('非法实现路径')));
 assert.ok(index.errors.some(e=>e.includes('源码跨 Environment')));
 assert.ok(index.errors.some(e=>e.includes('源码重复认领')&&e.includes('future.ts')));
});
test('plan validation is read-only; completed deletion must agree with the filesystem',t=>{
 const old='Backend ENV/src/Example/old.ts';
 const change={id:'delete-old',action:'delete',status:'pending',path:old,reason:'替换'};
 const document=doc('one.md',[old],{sourceChanges:[change]});
 const {dir,build}=fixture(t,[document]);fs.writeFileSync(path.join(dir,old),'original');
 assert.equal(build().errors.length,0);
 assert.equal(fs.readFileSync(path.join(dir,old),'utf8'),'original');
 change.status='completed';assert.ok(build().errors.some(e=>e.includes('文件仍存在')));
 fs.rmSync(path.join(dir,old));document.implementationFiles=[];assert.deepEqual(build().errors,[]);
});
test('move target must be claimed by the named target design; existing targets are never overwritten',t=>{
 const old='Backend ENV/src/Example/old.ts',target='Backend ENV/src/Example/new.ts';
 const change={id:'move-old',action:'move',status:'pending',path:old,target,targetDesign:'_docs/_Backend-ENV/Example/target.md',reason:'迁移'};
 const {dir,build}=fixture(t,[doc('source.md',[old],{sourceChanges:[change]}),doc('target.md',[target])]);
 fs.writeFileSync(path.join(dir,old),'source');
 assert.ok(!build().errors.some(e=>e.includes('目标非法')));
 fs.writeFileSync(path.join(dir,target),'target');
 assert.ok(build().errors.some(e=>e.includes('目标已存在')));
 assert.equal(fs.readFileSync(path.join(dir,target),'utf8'),'target');
 change.targetDesign='missing.md';assert.ok(build().errors.some(e=>e.includes('目标非法')));
});
