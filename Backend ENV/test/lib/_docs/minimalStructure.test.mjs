import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {readProject}=require('../../../src/ProjectDocuments/readProject.cjs');
const {validateDocumentRules}=require('../../../src/FileRules/public.cjs');

function fixture(t, projectJson) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'minimal-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const docs=path.join(dir,'_docs');
  fs.mkdirSync(docs,{recursive:true});
  fs.writeFileSync(path.join(docs,'project.json'),JSON.stringify(projectJson,null,2));
  return {dir,docs};
}

const baseJson = {
  schemaVersion: 1,
  name: "Demo",
  summaryMarkdown: "Demo",
  sourceOwnership: {},
  environments: [{
    name: "Backend ENV",
    introMarkdown: "Environment 简介",
    domains: [{
      name: "Example",
      introMarkdown: "Domain 简介",
      aspects: [{
        id: "read.md",
        title: "读取",
        featureGroups: [{ title: "Feature Group", features: ["Users can read the data.", "The reader reports failures."] }],
        implementedInterfaces: ["read() → {{Data}}"]
      }],
      interfaces: [{ sig: "read() → {{Data}}", markdown: "# read() → {{Data}}\n\n读取数据。" }]
    }]
  }]
};

test('loads all six entities without a flow source or compiler',t=>{
  const {docs}=fixture(t,baseJson);
  const model=readProject(docs);
  const env=model.environments[0];
  const domain=env.parts.domains[0];
  const aspect=domain.documents[0];
  assert.equal(env.name,'Backend ENV');
  assert.equal(domain.name,'Example');
  assert.equal(domain.intro,'Domain 简介');
  assert.deepEqual(aspect.reading.featureGroups,[{title:'Feature Group',features:['Users can read the data.','The reader reports failures.']}]);
  assert.equal(aspect.implementedInterfaces.length,1);
  assert.equal(aspect.implementedInterfaces[0],'read() → {{Data}}');
  const iface=domain.interfaces[0];
  assert.equal(iface.sig,'read() → {{Data}}');
  assert.ok(iface.markdown.includes('读取数据'));
});

test('interface arguments are preserved from JSON',t=>{
  const json=JSON.parse(JSON.stringify(baseJson));
  json.environments[0].domains[0].aspects[0].implementedInterfaces=['read(left, right) → {{Data}}','write(value)'];
  const {docs}=fixture(t,json);
  const aspect=readProject(docs).environments[0].parts.domains[0].documents[0];
  assert.deepEqual(aspect.implementedInterfaces,['read(left, right) → {{Data}}','write(value)']);
});
