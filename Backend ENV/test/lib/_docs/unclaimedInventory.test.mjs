import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {readProject}=require('../../../src/ProjectDocuments/readProject.cjs');
const {prepareSourceOwnership}=require('../../../src/FileRules/public.cjs');
const {listSourceFiles}=require('../../../src/FileRules/sourceOwnership.cjs');

test('inventory all retained source and report unclaimed files',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'inventory-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const docsDir=path.join(dir,'_docs');
  fs.mkdirSync(path.join(docsDir,'_Backend-ENV/Example'),{recursive:true});
  fs.writeFileSync(path.join(docsDir,'__Project.md'),'# Demo\n- [Backend ENV](_Backend-ENV/_Backend-ENV.md)');
  fs.writeFileSync(path.join(docsDir,'_Backend-ENV/_Backend-ENV.md'),'# Backend ENV');
  fs.writeFileSync(path.join(docsDir,'_Backend-ENV/Example/Example.md'),'# Example');
  fs.writeFileSync(path.join(docsDir,'_Backend-ENV/Example/one.md'),'# A');
  fs.mkdirSync(path.join(dir,'Backend ENV/src/Example'),{recursive:true});
  fs.writeFileSync(path.join(dir,'Backend ENV/src/Example/one.ts'),'one');
  fs.writeFileSync(path.join(dir,'Backend ENV/src/Example/two.ts'),'two');
  fs.writeFileSync(path.join(dir,'Backend ENV/src/Example/orphan1.ts'),'orphan');
  fs.writeFileSync(path.join(dir,'Backend ENV/src/Example/orphan2.ts'),'orphan2');
  fs.writeFileSync(path.join(docsDir,'__SourceMap.json'),JSON.stringify({
    'Backend ENV/src/Example/one.ts':['Backend ENV/Example/one.md'],
    'Backend ENV/src/Example/two.ts':['Backend ENV/Example/one.md'],
  }));
  const workspace=readProject(docsDir);
  const index=prepareSourceOwnership({projectDir:dir,environments:workspace.environments,options:{docsDir,enforceDomainLayout:true}});
  const allSource=listSourceFiles(dir);
  const unclaimed=index.errors.filter(error=>error.includes('未被任何 Aspect 认领'));
  assert.equal(allSource.length,4);
  assert.equal(unclaimed.length,2);
  assert.ok(unclaimed.some(f=>f.endsWith('orphan1.ts')));
  assert.ok(unclaimed.some(f=>f.endsWith('orphan2.ts')));
  console.log("=== UNCLAIMED SOURCE FILES ===");
  for(const f of unclaimed) console.log(f);
  console.log("=== END INVENTORY ===");
});
