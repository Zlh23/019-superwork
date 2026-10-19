import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
const require=createRequire(import.meta.url);
const {readProject}=require('../../../src/ProjectDocuments/readProject.cjs');
const {prepareSourceOwnership}=require('../../../src/FileRules/public.cjs');
const {listSourceFiles}=require('../../../src/FileRules/sourceOwnership.cjs');

function fixture(t, aspects, sourceClaims) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'inventory-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const docsDir=path.join(dir,'.Alpha_Workspace');
  fs.mkdirSync(docsDir,{recursive:true});
  const projectJson={
    schemaVersion: 4,
    name:"Demo",
    summaryMarkdown:"Demo",
    sourceOwnership:sourceClaims||{},
    environments:[{
      name:"Backend ENV",
      overview:{dependencies:"",communication:"",startup:""},
      domains:[{
        name:"Example",
        introMarkdown:"",
        aspects:aspects||[],
        interfaces:[]
      }]
    }]
  };
  fs.writeFileSync(path.join(docsDir,'project.json'),JSON.stringify(projectJson,null,2));
  return {dir,docsDir};
}

test('inventory all retained source and report unclaimed files',t=>{
  const {dir,docsDir}=fixture(t,[{aspect: 'One',featureGroups:[{title:'Inventory',features:[{summary:'Read inventoried files',descriptionMarkdown:'Reads each claimed source file.'}]}],implementedInterfaces:[]}],{});
  fs.mkdirSync(path.join(dir,'Backend ENV/src/Example'),{recursive:true});
  fs.writeFileSync(path.join(dir,'Backend ENV/src/Example/one.ts'),'one');
  fs.writeFileSync(path.join(dir,'Backend ENV/src/Example/two.ts'),'two');
  fs.writeFileSync(path.join(dir,'Backend ENV/src/Example/orphan1.ts'),'orphan');
  fs.writeFileSync(path.join(dir,'Backend ENV/src/Example/orphan2.ts'),'orphan2');
  const projectFile=path.join(docsDir,'project.json');
  const project=JSON.parse(fs.readFileSync(projectFile,'utf8'));
  for(const file of ['one.ts','two.ts']){
    const relative=`Backend ENV/src/Example/${file}`;
    const content=fs.readFileSync(path.join(dir,relative));
    project.sourceOwnership[relative]={
      sha256:createHash('sha256').update(content).digest('hex'),
      claims:[{owner:{kind:'feature',aspect:'Backend ENV.Example.One',groupTitle:'Inventory',featureSummary:'Read inventoried files'},ranges:[[1,1]]}],
    };
  }
  fs.writeFileSync(projectFile,JSON.stringify(project,null,2));
  const workspace=readProject(docsDir);
  const index=prepareSourceOwnership({projectDir:dir,environments:workspace.environments,options:{docsDir,enforceDomainLayout:true,sourceOwnership:workspace.sourceOwnership}});
  const allSource=listSourceFiles(dir);
  const unclaimed=index.warnings.filter(warning=>warning.includes('源码未被任何 Feature 或接口完整认领'));
  assert.equal(allSource.length,4);
  assert.equal(unclaimed.length,2);
  assert.ok(unclaimed.some(f=>f.endsWith('orphan1.ts')));
  assert.ok(unclaimed.some(f=>f.endsWith('orphan2.ts')));
});
