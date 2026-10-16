import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {readDocumentFile,withDocumentFiles}=require('../../../src/shared/documentFiles.cjs');

test('document reads are reused within a request and isolated across concurrent requests',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'document-files-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'document.md');
 fs.writeFileSync(file,'first');
 let releaseFirst;
 const firstGate=new Promise(resolve=>{releaseFirst=resolve;});
 const firstRequest=withDocumentFiles(async()=>{
  const before=readDocumentFile(file);
  await firstGate;
  return [before,withDocumentFiles(()=>readDocumentFile(file))];
 });
 await new Promise(resolve=>setImmediate(resolve));
 fs.writeFileSync(file,'second');
 const secondRequest=withDocumentFiles(()=>readDocumentFile(file));
 releaseFirst();
 assert.deepEqual(await firstRequest,['first','first']);
 assert.equal(await secondRequest,'second');
 assert.equal(readDocumentFile(file),'second');
});
