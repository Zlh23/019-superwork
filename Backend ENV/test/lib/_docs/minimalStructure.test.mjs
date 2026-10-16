import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {readProject}=require('../../../src/ProjectDocuments/readProject.cjs');
const {validateDocumentRules}=require('../../../src/FileRules/public.cjs');
function fixture(t) {
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'alpha-1.1-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const docs=path.join(dir,'_docs');fs.mkdirSync(path.join(docs,'_Backend-ENV/Example'),{recursive:true});
 fs.writeFileSync(path.join(docs,'__Project.md'),'# Demo\n- [Backend ENV](_Backend-ENV/_Backend-ENV.md)');
 fs.writeFileSync(path.join(docs,'_Backend-ENV/_Backend-ENV.md'),'# Backend ENV\nEnvironment 简介');
 fs.writeFileSync(path.join(docs,'_Backend-ENV/Example/Example.md'),'# Example\n## 简介\nDomain 简介\n## 接口\n```interfaces\nread() → {{Data}}\n```');
 fs.writeFileSync(path.join(docs,'_Backend-ENV/Example/read.md'),'# 读取\n实现 Interface：`read() → {{Data}}`\n## 读取 Feature\n功能正文\n### 子 Feature\n细节\n## 伪代码\n```pseudo\nread() → {{Data}}\n  $ 读取文档\n  $ 返回结构\n```');
 return docs;
}
test('loads all six entities without a flow source or compiler',t=>{
 const docs=fixture(t),model=readProject(docs),env=model.environments[0],domain=env.parts.domains[0],aspect=domain.documents[0];
 assert.equal(env.name,'Backend ENV');assert.equal(domain.name,'Example');assert.equal(domain.intro,'Domain 简介');
 assert.equal(aspect.reading.features[0].title,'读取 Feature');assert.equal(aspect.reading.features[0].children[0].title,'子 Feature');
 assert.match(domain.interfaces[0].pseudo,/读取文档/);assert.equal(domain.interfaces[0].sig,'read() → {{Data}}');
 assert.deepEqual(validateDocumentRules(docs,{workspace:model}),{ok:true,errors:[],warnings:[]});
 for(const field of ['source','ir','hasFlow','callStructure','testTree','sourceAnnotations'])assert.equal(field in model,false);
});
test('legacy declarations are read as structure; invalid execution text is not compiled',t=>{
 const docs=fixture(t);
 fs.writeFileSync(path.join(docs,'__Project.md'),'# Demo\n```controlled-flow\ndeclare environment Backend ENV\nstage obsolete nonsense\n```');
 fs.appendFileSync(path.join(docs,'_Backend-ENV/_Backend-ENV.md'),'\n```controlled-flow\ndeclare environment Backend ENV\n  domain Example\n    read() → {{Data}}\n      Invalid.arbitrary()\n```');
 const result=readProject(docs);assert.equal(result.environments[0].parts.domains[0].interfaces.length,1);
 assert.deepEqual(validateDocumentRules(docs,{workspace:result}).errors,[]);
});
test('a linked Environment cannot read files outside the document root',t=>{
 const docs=fixture(t);fs.writeFileSync(path.join(docs,'__Project.md'),'# Demo\n- [Bad](_Bad-ENV/../../../../etc/_Bad-ENV/_Bad-ENV.md)');
 assert.throws(()=>readProject(docs),/路径越界/);
});
test('a document symlink cannot escape the document root',t=>{
 const docs=fixture(t),outside=path.join(path.dirname(docs),'outside-env.md');
 t.after(()=>fs.rmSync(outside,{force:true}));
 fs.writeFileSync(outside,'# outside');
 const target=path.join(docs,'_Backend-ENV/_Backend-ENV.md');fs.rmSync(target);
 fs.symlinkSync(outside,target);
 assert.throws(()=>readProject(docs),/路径越界/);
});

test('interface arguments keep commas and examples outside the pseudocode section stay Features',t=>{
 const docs=fixture(t),file=path.join(docs,'_Backend-ENV/Example/read.md');
 fs.writeFileSync(file,'# 读取\n实现 Interface：`read(left, right) → {{Data}}`、`write(value)`\n## Feature\n```pseudo\nread(left, right) → {{Data}}\n  example only\n```\n## 伪代码\n```pseudo\nread(left, right) → {{Data}}\n  actual body\nwrite(value)\n  actual write\n```');
 const domain=readProject(docs).environments[0].parts.domains[0];
 assert.deepEqual(domain.documents[0].implementedInterfaces,['read(left, right) → {{Data}}','write(value)']);
 assert.equal(domain.interfaces.find(iface=>iface.sig==='read(left, right) → {{Data}}').pseudo,'actual body');
});
test('overloaded interfaces keep their own pseudocode and headings inside fences stay literal',t=>{
 const docs=fixture(t),file=path.join(docs,'_Backend-ENV/Example/read.md');
 fs.writeFileSync(file,'# 读取\n实现 Interface：`read(left, right)`、`read(value)`\n## 伪代码\n~~~~pseudo\nread(left, right)\n  first body\n## this heading is literal\nread(value)\n  second body\n~~~~');
 const domain=readProject(docs).environments[0].parts.domains[0];
 assert.deepEqual(domain.interfaces.map(iface=>iface.sig),['read() → {{Data}}','read(left, right)','read(value)']);
 assert.equal(domain.interfaces.find(iface=>iface.sig==='read(left, right)').pseudo,'first body\n## this heading is literal');
 assert.equal(domain.interfaces.find(iface=>iface.sig==='read(value)').pseudo,'second body');
});
test('indented local calls are not registered as public interfaces',t=>{
 const docs=fixture(t);fs.appendFileSync(path.join(docs,'_Backend-ENV/_Backend-ENV.md'),'\n```controlled-flow\ndeclare environment Backend ENV\n  domain Example\n    read() → {{Data}}\n      helper()\n```');
 const domain=readProject(docs).environments[0].parts.domains[0];
 assert.deepEqual(domain.interfaces.map(iface=>iface.sig),['read() → {{Data}}']);
});
