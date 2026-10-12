import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {extractPendingDesigns,isPendingDocument}=require('../../../src/ProjectDocuments/structureMeta.cjs');
const {loadProjectSource}=require('../../../src/ProjectDocuments/loadProjectSource.cjs');
const {loadWorkspaceDocs}=require('../../../src/ProjectDocuments/loadWorkspaceDocs.cjs');
const {validateWorkspaceDocs}=require('../../../src/Workspace/validateWorkspaceDocs.cjs');
const Flow=require('../../../src/Compiler/flow.cjs');
function fixture(t, files) {
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'workspace-pending-'));const docs=path.join(root,'_docs');
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 for(const [file,value] of Object.entries(files)){const full=path.join(docs,file);fs.mkdirSync(path.dirname(full),{recursive:true});fs.writeFileSync(full,value);}
 return docs;
}
test('Pending Markdown is opaque, and nested documentation examples are not declarations',()=>{
 assert.equal(isPendingDocument('  <!-- pending -->\nOnly prose'),true);
 assert.equal(isPendingDocument('Mention <!-- pending --> later'),false);
 const example='````markdown\n```pending stage Wrong\nprose\n```\n````';
 assert.deepEqual(extractPendingDesigns(example),[]);
 assert.deepEqual(extractPendingDesigns('```pending stage Rest parent Work\n**Undecided**\n```','__Project.md'),[{kind:'stage',name:'Rest',parent:'Work',markdown:'**Undecided**',file:'__Project.md'}]);
});
test('ProjectDocuments passes Pending Stage metadata to Compiler without invented Interfaces',t=>{
 const docs=fixture(t,{
  '__Project.md':'# Test\n```controlled-flow\nstage Work\n```\n```pending stage Rest parent Work\nNo executable design yet\n```'
 });
 const source=loadProjectSource(docs);
 const ir=Flow.parseFlow(source);
 assert.equal(ir.blocks.find(b=>b.label==='Rest').inputs.length,0);
 assert.equal(Flow.validatePlanIR(ir).ok,true);
 fs.writeFileSync(path.join(docs,'__Project.md'),fs.readFileSync(path.join(docs,'__Project.md'),'utf8').replace('parent Work','parent Missing'));
 assert.equal(Flow.validatePlanIR(Flow.parseFlow(loadProjectSource(docs))).ok,false);
 fs.writeFileSync(path.join(docs,'__Project.md'),fs.readFileSync(path.join(docs,'__Project.md'),'utf8').replace('parent Missing','parent Work')+'\n```pending stage Rest parent Work\nOther\n```');
 assert.equal(Flow.validatePlanIR(Flow.parseFlow(loadProjectSource(docs))).ok,false);
});
test('Pure Markdown Pending Environment, Domain and internal file remain navigable without completion errors',t=>{
 const docs=fixture(t,{
 '__Project.md':'# Test\n```controlled-flow\ndeclare environment Draft ENV\n```',
 '_Draft-ENV/_Draft-ENV.md':'<!-- pending -->\nEnvironment boundary is not decided.\n\n```pending\nNested **Markdown** remains prose.\n```',
 '_Draft-ENV/Sketch/Sketch.md':'<!-- pending -->\nDomain responsibility is undecided.',
 '_Draft-ENV/Sketch/idea.md':'<!-- pending -->\nOnly an idea. No pseudocode or source is claimed.'
 });
 const model=loadWorkspaceDocs(docs); const env=model.environments[0];
 assert.equal(env.pending,true);assert.equal(env.parts.domains[0].pending,true);assert.equal(env.parts.domains[0].documents[0].pending,true);
 assert.equal(validateWorkspaceDocs(docs).ok,true,JSON.stringify(validateWorkspaceDocs(docs)));
 assert.equal(Flow.parseFlow(loadProjectSource(docs)).stages.length,0);
});
test('Removing Pending restores ordinary document requirements',t=>{
 const docs=fixture(t,{'__Project.md':'# Test\n```controlled-flow\ndeclare environment Draft ENV\n```','_Draft-ENV/_Draft-ENV.md':'Only prose'});
 assert.throws(()=>loadProjectSource(docs),/无 controlled-flow/);
});
test('Pending fragment does not waive errors in established Stage contracts',()=>{
 const source='```controlled-flow\ndeclare environment Env\n  domain D\n    go()\nstage Ready\n  in D.go()\nstage Broken\n```\n```pending stage Rest\nUnfinished\n```';
 const errors=Flow.validatePlanIR(Flow.parseFlow(source)).errors;
 assert.ok(errors.some(error=>error.includes('Broken')&&error.includes('in')));
 assert.ok(!errors.some(error=>error.includes('Rest')&&error.includes('in')));
});

test('Pending internal implementation remains prose; a ready caller cannot treat it as completed', t=>{
 const docs=fixture(t,{
 '__Project.md':'# Test\n```controlled-flow\ndeclare environment Draft ENV\n```',
 '_Draft-ENV/_Draft-ENV.md':'# Draft\n```controlled-flow\ndeclare environment Draft ENV\n  domain Sketch\n    go()\n```',
 '_Draft-ENV/Sketch/Sketch.md':'# Sketch\n\n## 简介\nAn established boundary with an unfinished implementation.',
 '_Draft-ENV/Sketch/idea.md':'<!-- pending -->\n实现 Interface：`go()`\nOnly prose. Implementation is not known.'
 });
 assert.equal(validateWorkspaceDocs(docs).ok,true,JSON.stringify(validateWorkspaceDocs(docs)));
 const source=loadProjectSource(docs);
 assert.equal(Flow.parseFlow(source).declaredInterfaceBodies.Sketch?.go,undefined);
 const project=path.join(docs,'__Project.md');
 fs.writeFileSync(project,fs.readFileSync(project,'utf8').replace('declare environment Draft ENV','declare environment Draft ENV\nstage Ready\n  in Sketch.go()'));
 const result=validateWorkspaceDocs(docs);
 assert.equal(result.ok,false);
 assert.ok(result.errors.some(error=>error.includes('Pending 执行边界')));
});
