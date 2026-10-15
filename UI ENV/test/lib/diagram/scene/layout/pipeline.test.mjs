import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks, createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
const root=fileURLToPath(new URL('../../../../../../',import.meta.url));
// Resolve the same aliases/extensions as the product for this isolated Node test process.
const hooks=registerHooks({resolve(spec,context,next){
 let url;
 if(spec.startsWith('@/'))url=pathToFileURL(root+'UI ENV/src/'+spec.slice(2)).href;
 else if(spec.startsWith('@backend/'))url=pathToFileURL(root+'Backend ENV/src/'+spec.slice(9)).href;
 else if(spec.startsWith('.')&&context.parentURL)url=new URL(spec,context.parentURL).href;
 if(url?.startsWith('file:'))for(const ext of ['', '.ts', '/index.ts'])
  if(existsSync(fileURLToPath(url+ext)))return next(fileURLToPath(url+ext),context);
 return next(spec,context);
}});
const require=createRequire(root+'Backend ENV/src/Compiler/flow/project.ts');
globalThis.require=require;
const {project}=await import(pathToFileURL(root+'Backend ENV/src/Compiler/flow/project.ts').href);
const {layoutSceneFromSequence}=await import('../../../../../src/Diagram/geometry/layout/fromGraph.ts');
const {projectScene}=await import('../../../../../src/Diagram/geometry/projectScene.ts');
const {buildSceneMeta}=await import('../../../../../src/Diagram/geometry/buildMeta.ts');
const Flow=require(root+'Backend ENV/src/Compiler/flow.cjs');
const source=require(root+'Backend ENV/src/ProjectDocuments/loadProjectSource.cjs').loadProjectSource(root+'_docs');
hooks.deregister();
const ir=Flow.parseFlow(source);
for(const stage of ['Start','Update','End','Plan','Build'])for(const collapsed of [[],['Backend ENV'],['UI ENV'],['Agent ENV']])
 test(`single layout pipeline: ${stage} / ${collapsed.join(',')||'expanded'}`,()=>{
  const vm=project(ir,{openStages:new Set([stage]),activeTabs:null,collapsedEnvs:new Set(collapsed)});
  const original=layoutSceneFromSequence(vm.sequenceModel,buildSceneMeta(vm));
  const projected=JSON.parse(JSON.stringify(projectScene(vm)));
  assert.equal(projected.modelVersion,4);
  const scene=projected.scene;
  const geometry = structuredClone(scene);
  delete geometry.drawingElements;
  delete geometry.overlayObstacles;
  for (const env of geometry.environments) delete env.colors;
  for (const message of geometry.messages) delete message.labelPlacement;
  const originalGeometry = JSON.parse(JSON.stringify(original));
  delete originalGeometry.overlayObstacles;
  assert.deepEqual(geometry, originalGeometry, 'client layout preserves the existing geometry for the same logical model');
  // Final overlay snapshot: verify projectScene's refreshed snapshot tracks final labelPlacement and StageRail curves
  if (scene.overlayObstacles) {
    const labelObs = scene.overlayObstacles.filter(o => o.kind === 'label' && o.id.startsWith('label:call'));
    for (const obs of labelObs) {
      const msg = scene.messages.find(m => m.id === obs.id.slice(6));
      if (msg && msg.labelPlacement) {
        assert.ok(Math.abs(obs.box.x - (msg.labelPlacement.midX - obs.box.width / 2)) < 2, 'label obstacle must track final labelPlacement.midX');
        assert.ok(Math.abs(obs.box.y - (msg.labelPlacement.aboveY - obs.box.height / 2)) < 2 || Math.abs(obs.box.y - (msg.labelPlacement.belowY - obs.box.height / 2)) < 2, 'label obstacle must track final labelPlacement aboveY or belowY');
      }
    }
    const stagerailObs = scene.overlayObstacles.filter(o => o.id.startsWith('stagerail:'));
    for (const obs of stagerailObs) {
      const curveId = obs.id.slice(10);
      const curve = scene.stageRail ? scene.stageRail.curves.find(c => c.id === curveId) : null;
      if (curve) {
        assert.ok(obs.box.x <= Math.min(curve.x1, curve.x2) + 2 && obs.box.x + obs.box.width >= Math.max(curve.x1, curve.x2) - 2, 'stagerail obstacle must span final curve x bounds');
        assert.ok(obs.box.y <= Math.min(curve.y1, curve.y2) + 2 && obs.box.y + obs.box.height >= Math.max(curve.y1, curve.y2) - 2, 'stagerail obstacle must span final curve y bounds');
      }
    }
  }
  assert.ok(scene.tabGroups.every(group => vm.tabGroups.find(def => def.id === group.id)?.displayFrame !== false));
  assert.ok(Number.isFinite(scene.width)&&Number.isFinite(scene.height));
  const actors=new Map(scene.actors.map(actor=>[actor.id,actor]));
  const messages=new Map(scene.messages.map(message=>[message.id,message]));
  for(const actor of scene.actors)if(actor.kind==='env-stub')
   assert.equal(vm.sequenceModel.actors.find(item=>item.name===actor.id)?.collapsed,true);
  for(const message of scene.messages){
   assert.ok([message.x1,message.x2,message.y].every(Number.isFinite));
   const note=scene.notes.find(note=>note.id===message.targetInterfaceNoteId);
   if(note&&note.role==='interface'&&!message.selfLoop)
    assert.equal(message.y,note.box.y+note.box.height/2);
  }
  for(const span of vm.awaitSpans){
   const activation=scene.activations.find(item=>item.id===span.id);
   if(!activation)continue;
   assert.equal(activation.box.y,messages.get(span.startMessageId).y);
   assert.equal(activation.box.height,Math.max(12,messages.get(span.endMessageId).y-activation.box.y));
   assert.equal(activation.box.x+activation.box.width/2,actors.get(activation.actorId).centerX);
  }
  for(const group of vm.tabGroups)for(const tab of group.tabs){
   const env=ir.moduleEnv[tab.domains?.[0]];
   if(env&&vm.collapsedStubs[env])assert.equal(tab.anchorDomain,vm.collapsedStubs[env]);
  }
 });

for (const [name, docs] of [['workspace',root+'_docs']]) {
 test(`different documents preserve authoritative execution and drawing identities: ${name}`,()=>{
  const parsed=Flow.parseFlow(require(root+'Backend ENV/src/ProjectDocuments/loadProjectSource.cjs').loadProjectSource(docs));
  let count=0;
  for(const stage of parsed.stages) {
   const vm=project(parsed,{openStages:new Set([stage]),activeTabs:null,collapsedEnvs:new Set()});
   const projected=projectScene(vm);
   assert.deepEqual(projected.executionTree,vm.executionTree);
   const identities=projected.scene.drawingElements.map(part=>part.identity);
   assert.equal(new Set(identities).size,identities.length);
   for(const message of projected.scene.messages) assert.ok([message.labelPlacement.midX,message.labelPlacement.aboveY,message.labelPlacement.belowY].every(Number.isFinite));
   count+=projected.scene.messages.length;
  }
  assert.ok(count>0,'project has calls to verify');
 });
}
