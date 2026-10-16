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
 fs.writeFileSync(path.join(docs,'__SourceMap.json'),'{}');
 fs.writeFileSync(path.join(docs,'__Project.md'),'# Demo\n- [Backend ENV](_Backend-ENV/_Backend-ENV.md)');
 fs.writeFileSync(path.join(docs,'_Backend-ENV/_Backend-ENV.md'),'# Backend ENV\nEnvironment 简介');
 fs.writeFileSync(path.join(docs,'_Backend-ENV/Example/Example.md'),'# Example\n## 简介\nDomain 简介\n## 接口\n```interfaces\nread() → {{Data}}\n```');
 fs.mkdirSync(path.join(docs,'_Backend-ENV/Example/Interfaces'),{recursive:true});
 fs.writeFileSync(path.join(docs,'_Backend-ENV/Example/Interfaces/read.md'),'# read() → {{Data}}\n\n读取数据。');
 fs.writeFileSync(path.join(docs,'_Backend-ENV/Example/read.md'),'# 读取\n实现 Interface：`read() → {{Data}}`\n## Feature Group\n- Users can read the data.\n- The reader reports failures.\n');
 return docs;
}

test('loads all six entities without a flow source or compiler',t=>{
 const docs=fixture(t),model=readProject(docs),env=model.environments[0],domain=env.parts.domains[0],aspect=domain.documents[0];
 assert.equal(env.name,'Backend ENV');assert.equal(domain.name,'Example');
 assert.equal(domain.hasMainDocument,true);assert.equal(Object.keys(domain).includes('hasMainDocument'),false);assert.equal(JSON.stringify(domain).includes('hasMainDocument'),false);
 assert.deepEqual(aspect.reading.featureGroups,[{title:'Feature Group',features:['Users can read the data.','The reader reports failures.']}]);
 assert.equal(aspect.implementedInterfaces.length,1);assert.equal(aspect.implementedInterfaces[0],'read() → {{Data}}');
 assert.deepEqual(validateDocumentRules(docs,{workspace:model}),{ok:true,errors:[],warnings:[]});
 for(const field of ['source','ir','hasFlow','callStructure','testTree','sourceAnnotations'])assert.equal(field in model,false);
});

test('legacy declarations are read as structure; invalid execution text is not compiled',t=>{
 const docs=fixture(t);
 fs.writeFileSync(path.join(docs,'__Project.md'),'# Demo\n```controlled-flow\ndeclare environment Backend ENV\nstage obsolete nonsense\n```');
 fs.appendFileSync(path.join(docs,'_Backend-ENV/_Backend-ENV.md'),'\n```controlled-flow\ndeclare environment Backend ENV\n  domain Example\n    read() → {{Data}}\n      Invalid.arbitrary()\n```');
 const result=readProject(docs);
 assert.deepEqual(result.environments[0].parts.domains[0].interfaces,[{sig:'read() → {{Data}}',markdown:'# read() → {{Data}}\n\n读取数据。'}]);
 assert.deepEqual(validateDocumentRules(docs,{workspace:result}).errors,[]);
});

test('legacy interface signatures without a README remain structure but fail validation',t=>{
 const docs=fixture(t);
 fs.rmSync(path.join(docs,'_Backend-ENV/Example/Interfaces/read.md'));
 fs.appendFileSync(path.join(docs,'_Backend-ENV/_Backend-ENV.md'),'\n```controlled-flow\ndeclare environment Backend ENV\n  domain Example\n    read() → {{Data}}\n```');
 const result=readProject(docs);
 assert.equal(result.environments[0].parts.domains[0].interfaces[0].markdown,'');
 assert.ok(validateDocumentRules(docs,{workspace:result}).errors.some(error=>error.includes('缺少接口 README')));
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
 fs.writeFileSync(file,'# 读取\n实现 Interface：`read(left, right) → {{Data}}`、`write(value)`\n## Feature Group\n```pseudo\nread(left, right) → {{Data}}\n  example only\n```');
 const aspect=readProject(docs).environments[0].parts.domains[0].documents[0];
 assert.deepEqual(aspect.implementedInterfaces,['read(left, right) → {{Data}}','write(value)']);
 assert.deepEqual(aspect.reading.featureGroups,[{title:'Feature Group',features:[]}]);
});

test('overloaded interfaces are declared separately in aspects',t=>{
 const docs=fixture(t),file=path.join(docs,'_Backend-ENV/Example/read.md');
 fs.writeFileSync(file,'# 读取\n实现 Interface：`read(left, right)`、`read(value)`\n## 读取 Feature\n功能正文');
 const aspect=readProject(docs).environments[0].parts.domains[0].documents[0];
 assert.deepEqual(aspect.implementedInterfaces,['read(left, right)','read(value)']);
});

test('indented local calls are not registered as public interfaces',t=>{
 const docs=fixture(t);fs.appendFileSync(path.join(docs,'_Backend-ENV/_Backend-ENV.md'),'\n```controlled-flow\ndeclare environment Backend ENV\n  domain Example\n    read() → {{Data}}\n      helper()\n```');
 const domain=readProject(docs).environments[0].parts.domains[0];
 assert.deepEqual(domain.interfaces,[{sig:'read() → {{Data}}',markdown:'# read() → {{Data}}\n\n读取数据。'}]);
});
