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

function fixture(t,files,domains,claims={}) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'structure-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  for(const [name,content] of files) {
    const file=path.join(dir,name);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,content);
  }
  const docsDir=path.join(dir,'.Alpha_Workspace');
  fs.mkdirSync(docsDir,{recursive:true});

  // Write project.json in new format
  const projectJson = {
    schemaVersion: 3,
    name: "Demo",
    summaryMarkdown: "Demo project",
    sourceOwnership: claims,
    environments: [{
      name: "Backend ENV",
      overview: { dependencies: "test", communication: "test", startup: "test" },
      domains: domains.map(d => ({
        name: d.name,
        introMarkdown: "",
        aspects: (d.aspects || []).map(a => ({
          aspect: a.aspect,
          featureGroups: a.featureGroups || [],
          implementedInterfaces: a.implementedInterfaces || []
        })),
        interfaces: (d.interfaces || []).map(i => ({
          sig: i.sig,
          markdown: i.markdown || ""
        }))
      }))
    }]
  };
  fs.writeFileSync(path.join(docsDir, 'project.json'), JSON.stringify(projectJson, null, 2));

  return {dir,docsDir,workspace:readProject(docsDir)};
}

test('Domain names are globally unique',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'domain-unique-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const docsDir=path.join(dir,'.Alpha_Workspace');
  fs.mkdirSync(docsDir,{recursive:true});

  const projectJson = {
    schemaVersion: 3,
    name: "Demo",
    summaryMarkdown: "Demo",
    sourceOwnership: {},
    environments: [
      { name: "Backend ENV", overview: { dependencies: "test", communication: "test", startup: "test" }, domains: [{ name: "Example", introMarkdown: "", aspects: [], interfaces: [] }] },
      { name: "UI ENV", overview: { dependencies: "test", communication: "test", startup: "test" }, domains: [{ name: "Example", introMarkdown: "", aspects: [], interfaces: [] }] }
    ]
  };
  fs.writeFileSync(path.join(docsDir, 'project.json'), JSON.stringify(projectJson, null, 2));
  const result=validateDocumentRules(docsDir,{workspace:readProject(docsDir)});
  assert.ok(result.warnings.some(warning=>warning.includes('全局唯一')));
  assert.deepEqual(result.errors, []);
});

test('Demo project detail validates against the normalized project snapshot',t=>{
  const {docsDir}=fixture(t,[],[]);
  const projectFile=path.join(docsDir,'project.json');
  const project=JSON.parse(fs.readFileSync(projectFile,'utf8'));
  project.demoSummaryMarkdown='独立 Demo 详情';
  project.environments[0].scope='demo';
  fs.writeFileSync(projectFile,JSON.stringify(project));
  const workspace=readProject(docsDir);
  const result=validateDocumentRules(docsDir,{workspace});
  assert.equal(workspace.demoDoc.markdown,'独立 Demo 详情');
  assert.ok(!result.warnings.some(warning=>warning.includes('Demo 项目详情 demoSummaryMarkdown 为空')));
});

test('Demo project detail remains a warning when its normalized content is empty',t=>{
  const {docsDir}=fixture(t,[],[]);
  const projectFile=path.join(docsDir,'project.json');
  const project=JSON.parse(fs.readFileSync(projectFile,'utf8'));
  project.environments[0].scope='demo';
  fs.writeFileSync(projectFile,JSON.stringify(project));
  const result=validateDocumentRules(docsDir,{workspace:readProject(docsDir)});
  assert.ok(result.warnings.some(warning=>warning.includes('Demo 项目详情 demoSummaryMarkdown 为空')));
});

test('Aspect display names are unique within their Domain',t=>{
  const {docsDir,workspace}=fixture(t,[],[{
    name:"Example",
    aspects:[
      {aspect:"Repeated",featureGroups:[],implementedInterfaces:[]},
      {aspect:"Repeated",featureGroups:[],implementedInterfaces:[]}
    ],
    interfaces:[]
  }]);
  assert.ok(validateDocumentRules(docsDir,{workspace}).warnings.some(warning=>warning.includes('Aspect 名称在同一 Domain 内必须唯一')));
});

test('every Aspect must have at least one Feature Group',t=>{
  const {docsDir,workspace}=fixture(t,[],[{
    name:"Example",
    aspects:[{aspect:"Capabilities",featureGroups:[],implementedInterfaces:[]}],
    interfaces:[]
  }]);
  const result=validateDocumentRules(docsDir,{workspace});
  assert.ok(result.warnings.some(warning=>warning.includes('Backend ENV.Example.Capabilities: Aspect 必须至少包含一个 Feature Group')));
  assert.deepEqual(result.errors,[]);
});

test('interface implementation remains unique and every interface has an Aspect',t=>{
  const {docsDir,workspace}=fixture(t,[],[
    {
      name: "Example",
      aspects: [
        { aspect: "One", featureGroups: [], implementedInterfaces: ["read()"] },
        { aspect: "Two", featureGroups: [], implementedInterfaces: ["read()"] }
      ],
      interfaces: [
        { sig: "write()", markdown: "" }
      ]
    }
  ]);
  const warnings=validateDocumentRules(docsDir,{workspace}).warnings.join('\n');
  assert.match(warnings,/接口被多个 Aspect 认领/);
  assert.match(warnings,/write\(\).*接口缺少实现 Aspect/);
});

test('every Feature Group must contain at least one project Feature',t=>{
  const {docsDir,workspace}=fixture(t,[],[
    {
      name: "Example",
      aspects: [
        {
          aspect: "Capabilities",
          featureGroups: [
            { title: "Project reading", features: [{ summary: "The workspace lists available projects.", descriptionMarkdown: "The catalog excludes directories without a valid project JSON entry." }] },
            { title: "Empty group", features: [] }
          ],
          implementedInterfaces: []
        }
      ]
    }
  ]);
  const result=validateDocumentRules(docsDir,{workspace});
  assert.ok(result.warnings.some(warning=>warning.includes('Feature Group「Empty group」必须至少包含一个 Feature')));
  assert.deepEqual(result.errors, []);
});

test('each real source is mapped to an existing Aspect and zero-line files stay zero',t=>{
  const pathName='Backend ENV/src/Example/empty.ts';
  const {docsDir,workspace}=fixture(t,[[pathName,'']],[
    { name: "Example", aspects: [{ aspect: "One", featureGroups: [], implementedInterfaces: [] }], interfaces: [] }
  ],{
    [pathName]:['Backend ENV.Example.One'],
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
    {
      name: "Example",
      aspects: [
        { aspect: "One", featureGroups: [], implementedInterfaces: [] },
        { aspect: "Two", featureGroups: [], implementedInterfaces: [] }
      ],
      interfaces: []
    }
  ],{[file]:['Backend ENV.Example.One','Backend ENV.Example.Two']});
  const result=validateDocumentRules(docsDir,{workspace});
  assert.equal(result.ok,true,result.errors.join('\n'));
  assert.deepEqual(workspace.environments[0].parts.domains[0].documents.map(aspect=>aspect.resolvedImplementationFiles),[[file],[file]]);
});

test('missing and unclaimed files are diagnosed independently',t=>{
  const file='Backend ENV/src/Example/present.ts';
  const {dir,docsDir,workspace}=fixture(t,[[file,'']],[
    { name: "Example", aspects: [{ aspect: "One", featureGroups: [], implementedInterfaces: [] }], interfaces: [] }
  ],{
    'Backend ENV/src/Example/missing.ts':['Backend ENV.Example.One'],
  });
  const result=validateDocumentRules(docsDir,{workspace});
  assert.ok(result.warnings.some(warning=>warning.includes('映射目标不存在')&&warning.includes('missing.ts')));
  assert.ok(result.warnings.some(warning=>warning.includes('未被任何 Aspect 认领')&&warning.includes('present.ts')));
  const index=buildSourceOwnershipIndex(dir,workspace.environments,{docsDir,enforceDomainLayout:true,sourceOwnership:workspace.sourceOwnership});
  assert.equal(index.sourceFiles.length,1);
});

test('source map rejects unsafe paths, duplicate owners and unknown Aspects',t=>{
  const present='Backend ENV/src/Example/one.ts';
  const {docsDir,workspace}=fixture(t,[[present,'']],[
    { name: "Example", aspects: [{ aspect: "One", featureGroups: [], implementedInterfaces: [] }], interfaces: [] }
  ],{
    [present]:['Backend ENV.Example.One','Backend ENV.Example.One','Backend ENV.Example.Missing'],
    'Backend ENV/src/Example/../escape.ts':['Backend ENV.Example.One'],
  });
  const warnings=validateDocumentRules(docsDir,{workspace}).warnings.join('\n');
  assert.match(warnings,/非法源码路径/);
  assert.match(warnings,/重复/);
  assert.match(warnings,/Aspect 不存在/);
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
  const docsDir=path.join(dir,'.Alpha_Workspace');fs.mkdirSync(docsDir,{recursive:true});
  const sourceOwnership={
    'Backend ENV/src/Other/one.ts':['Backend ENV.Example.One'],
    'Backend ENV/src/shared/common.ts':['Backend ENV.Example.One'],
    'UI ENV/src/Example/foreign.ts':['Backend ENV.Example.One'],
  };
  const projectJson = {
    schemaVersion: 3,
    name: "Demo",
    summaryMarkdown: "",
    sourceOwnership,
    environments: [{
      name: "Backend ENV",
      overview: { dependencies: "test", communication: "test", startup: "test" },
      domains: [{ name: "Example", introMarkdown: "", aspects: [{ aspect: "One", featureGroups: [], implementedInterfaces: [] }], interfaces: [] }]
    }, {
      name: "UI ENV",
      overview: { dependencies: "test", communication: "test", startup: "test" },
      domains: []
    }]
  };
  fs.writeFileSync(path.join(docsDir, 'project.json'), JSON.stringify(projectJson, null, 2));
  const workspace = readProject(docsDir);
  const index=buildSourceOwnershipIndex(dir,workspace.environments,{docsDir,enforceDomainLayout:true,sourceOwnership:workspace.sourceOwnership});
  assert.ok(index.warnings.some(warning=>warning.includes('跨 Domain')));
  assert.ok(index.warnings.some(warning=>warning.includes('跨 Environment')));
});

test('source tree symlinks are rejected and excluded from inventory',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'source-link-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const base=path.join(dir,'Backend ENV/src/Example');fs.mkdirSync(base,{recursive:true});
  fs.writeFileSync(path.join(base,'real.ts'),'');fs.symlinkSync(path.join(base,'real.ts'),path.join(base,'link.ts'));
  const docsDir=path.join(dir,'.Alpha_Workspace');fs.mkdirSync(docsDir,{recursive:true});
  fs.writeFileSync(path.join(docsDir,'project.json'),JSON.stringify({environments:[{name:'Backend ENV'}]}));
  assert.deepEqual(listSourceFiles(dir),['Backend ENV/src/Example/real.ts']);
  const env=[{name:'Backend ENV',parts:{domains:[]}}];
  const warnings=buildSourceOwnershipIndex(dir,env,{docsDir:path.join(dir,'.Alpha_Workspace'),sourceOwnership:{}}).warnings.join('\n');
  assert.match(warnings,/禁止符号链接/);
});

test('source validation is read-only',t=>{
  const file='Backend ENV/src/Example/one.ts';
  const {docsDir}=fixture(t,[[file,'source']],[
    { name: "Example", aspects: [{ aspect: "One", featureGroups: [], implementedInterfaces: [] }], interfaces: [] }
  ],{
    [file]:['Backend ENV.Example.One'],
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
  fs.mkdirSync(path.join(dir,'.Alpha_Workspace'),{recursive:true});
  const index=buildSourceOwnershipIndex(dir,[{name:'Backend ENV',parts:{domains:[]}}],{docsDir:path.join(dir,'.Alpha_Workspace'),sourceOwnership:{}});
  assert.ok(index.warnings.some(warning=>warning.includes('测试文件不得位于 src/')));
});
