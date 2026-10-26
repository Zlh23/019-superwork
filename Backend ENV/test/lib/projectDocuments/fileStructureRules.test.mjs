import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {readProject}=require('../../../src/ProjectDocuments/readProject.cjs');
const {validateDocumentRules}=require('../../../src/FileRules/public.cjs');
const {buildSourceOwnershipIndex,listSourceFiles}=require('../../../src/FileRules/sourceOwnership.cjs');
const hashRange=(content,[start,end])=>createHash('sha256').update(content.replace(/\r\n?/g,'\n').split('\n').slice(start-1,end).join('\n')).digest('hex');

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
    schemaVersion: 5,
    name: "Example",
    summaryMarkdown: "Example project",
    versionLabel: "Alpha 1.0.000",
    sourceOwnership: claims,
    environments: [{
      name: "Backend ENV",
      overview: { dependencies: "test", communication: "test", startup: "test" },
      domains: domains.map(d => ({
        name: d.name,
        introMarkdown: "",
        aspects: (d.aspects || []).map(a => {
          const interfaces=(d.interfaces||[]).filter(iface=>(a.implementedInterfaces||[]).includes(iface.sig));
          return {
            aspect: a.aspect,
            featureGroups: [...(a.featureGroups || []), ...(interfaces.length ? [{title:"Interface",features:interfaces.map(i=>({summary:i.sig,title:i.title,descriptionMarkdown:i.markdown||"",isFuture:false}))}] : [])]
          };
        })
      }))
    }]
  };
  fs.writeFileSync(path.join(docsDir, 'project.json'), JSON.stringify(projectJson, null, 2));

  return {dir,docsDir,workspace:readProject(docsDir)};
}

test('当前产品版本必须遵循 Alpha 三段格式并与最新历史记录一致',t=>{
  const {docsDir,workspace}=fixture(t,[],[]);
  workspace.projectVersionLabel='Alpha 2.4.009';
  workspace.versionHistory={entries:[{version:'Alpha 2.4.009',tag:'alpha-2.4.009'}]};
  let warnings=validateDocumentRules(docsDir,{workspace}).warnings.join('\n');
  assert.doesNotMatch(warnings,/versionLabel|versionHistory 最新/);

  workspace.projectVersionLabel='Alpha 2.4.09';
  warnings=validateDocumentRules(docsDir,{workspace}).warnings.join('\n');
  assert.match(warnings,/versionLabel「Alpha 2\.4\.09」格式无效/);

  workspace.projectVersionLabel='Alpha 2.4.010';
  workspace.versionHistory.entries[0]={version:'Alpha 2.4.009',tag:'alpha-2.4.008'};
  warnings=validateDocumentRules(docsDir,{workspace}).warnings.join('\n');
  assert.match(warnings,/与 versionHistory 最新版本「Alpha 2\.4\.009」不一致/);
  assert.match(warnings,/versionHistory 最新 tag「alpha-2\.4\.008」与版本「Alpha 2\.4\.009」不一致/);
});

test('缺少当前产品版本时产生明确警告',t=>{
  const {docsDir,workspace}=fixture(t,[],[]);
  workspace.projectVersionLabel='';
  const warnings=validateDocumentRules(docsDir,{workspace}).warnings.join('\n');
  assert.match(warnings,/项目缺少当前产品版本 versionLabel/);
});

test('Domain names are globally unique',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'domain-unique-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const docsDir=path.join(dir,'.Alpha_Workspace');
  fs.mkdirSync(docsDir,{recursive:true});

  const projectJson = {
    schemaVersion: 5,
    name: "Example",
    summaryMarkdown: "Example",
    sourceOwnership: {},
    environments: [
      { name: "Backend ENV", overview: { dependencies: "test", communication: "test", startup: "test" }, domains: [{ name: "Example", introMarkdown: "", aspects: [] }] },
      { name: "UI ENV", overview: { dependencies: "test", communication: "test", startup: "test" }, domains: [{ name: "Example", introMarkdown: "", aspects: [] }] }
    ]
  };
  fs.writeFileSync(path.join(docsDir, 'project.json'), JSON.stringify(projectJson, null, 2));
  const result=validateDocumentRules(docsDir,{workspace:readProject(docsDir)});
  assert.ok(result.warnings.some(warning=>warning.includes('全局唯一')));
  assert.deepEqual(result.errors, []);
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

test('Interface identity uses the complete signature and keeps distinct overloads separate',t=>{
  const {docsDir,workspace}=fixture(t,[],[
    {
      name: "Example",
      aspects: [
        { aspect: "One", featureGroups: [{title:"Interface",features:[
          {summary:"read(): Project",descriptionMarkdown:"Returns project data."},
          {summary:"read(project: string): Project",descriptionMarkdown:"Returns the selected project."},
        ]}] },
        { aspect: "Two", featureGroups: [{title:"Interface",features:[{summary:"read(): Project",descriptionMarkdown:"Returns project data."}]}] }
      ]
    }
  ]);
  const warnings=validateDocumentRules(docsDir,{workspace}).warnings.join('\n');
  assert.match(warnings,/Backend ENV\/Example\.read\(\): 接口被多个 Aspect 认领/);
  assert.doesNotMatch(warnings,/Backend ENV\/Example\.read\(project: string\): 接口被多个 Aspect 认领/);
});

test('registered Environment and Domain source directories are required',t=>{
  const {docsDir,workspace}=fixture(t,[],[{name:'Example',aspects:[]}]);
  const warnings=validateDocumentRules(docsDir,{workspace}).warnings.join('\n');
  assert.match(warnings,/Backend ENV: Environment 源码目录不存在：Backend ENV\/src/);
  assert.match(warnings,/Backend ENV\.Example: Domain 源码目录不存在：Backend ENV\/src\/Example/);
});

test('源码认领只对发生变化的代码段产生复核警告',t=>{
  const file='Backend ENV/src/Example/segmented.ts';
  const before='const stableA = 1;\nconst stableB = 2;\nconst changedA = 3;\nconst changedB = 4;';
  const after='const stableA = 1;\nconst stableB = 2;\nconst changedA = 30;\nconst changedB = 4;';
  const {docsDir,workspace,dir}=fixture(t,[[file,after]],[{name:'Example',aspects:[{aspect:'Ownership',featureGroups:[{title:'Behavior',features:[{summary:'Stable code',descriptionMarkdown:'Stable.'},{summary:'Mutable code',descriptionMarkdown:'Mutable.'}]}]}]}]);
  const owner=(featureSummary)=>({owner:{kind:'feature',aspect:'Backend ENV.Example.Ownership',groupTitle:'Behavior',featureSummary},ranges:featureSummary==='Stable code'?[[1,2]]:[[3,4]]});
  workspace.sourceOwnership[file]={sha256:createHash('sha256').update(before).digest('hex'),claims:[
    {...owner('Stable code'),segmentHashes:[hashRange(before,[1,2])]},
    {...owner('Mutable code'),segmentHashes:[hashRange(before,[3,4])]}
  ]};
  const index=buildSourceOwnershipIndex(dir,workspace.environments,{docsDir,enforceDomainLayout:true,sourceOwnership:workspace.sourceOwnership});
  const warning=index.warnings.join('\n');
  assert.match(warning,/代码段第 3-4 行已变化，需复核/);
  assert.doesNotMatch(warning,/第 1-2 行/);
  const stats=index.owners.find(item=>item.ownerPath==='Backend ENV.Example.Ownership').document.resolvedImplementationFileStats[0];
  assert.deepEqual(stats.changedRanges,[[3,4]]);
  assert.deepEqual(stats.segmentHashMatches,[true,false]);
  assert.equal(stats.hashMatches,false);
});

test('legacy whole-file drift is reported as an unlocatable one-time baseline, not as every segment changing',t=>{
  const file='Backend ENV/src/Example/legacy.ts';
  const before='const first = 1;\nconst second = 2;';
  const after='const first = 1;\nconst second = 3;';
  const {docsDir,workspace,dir}=fixture(t,[[file,after]],[{name:'Example',aspects:[{aspect:'Ownership',featureGroups:[{title:'Behavior',features:[{summary:'Code',descriptionMarkdown:'Code.'}]}]}]}]);
  workspace.sourceOwnership[file]={sha256:createHash('sha256').update(before).digest('hex'),claims:[{owner:{kind:'feature',aspect:'Backend ENV.Example.Ownership',groupTitle:'Behavior',featureSummary:'Code'},ranges:[[1,2]]}]};
  const warnings=buildSourceOwnershipIndex(dir,workspace.environments,{docsDir,enforceDomainLayout:true,sourceOwnership:workspace.sourceOwnership}).warnings.join('\n');
  assert.match(warnings,/旧版整文件摘要变化，需一次性复核并建立代码段基线/);
  assert.doesNotMatch(warnings,/代码段自上次确认后已变化/);
});

test('interface inputs and outputs without a declared contract are document warnings',t=>{
  const {docsDir,workspace}=fixture(t,[],[{
    name:"Example",
    aspects:[{aspect:"Reader",featureGroups:[],implementedInterfaces:["read(project)","readTyped(project: string): Project"]}],
    interfaces:[
      {sig:"read(project)",markdown:"# read(project)\n\nReads project data."},
      {sig:"readTyped(project: string): Project",markdown:"# readTyped(project: string): Project\n\nReads project data."},
      {sig:"readDocumented(project)",markdown:"# readDocumented(project)\n\nParameters:\n- `project`: string The project name.\n\n**返回值：** Project"},
      {sig:"alpha-skill",markdown:"# alpha-skill\n\n**Input:** User task and project context.\n\n**Output:** A verified result and evidence."},
      {sig:"GET /api/projects",markdown:"# GET /api/projects\n\n返回项目清单。"}
    ]
  }]);
  const warnings=validateDocumentRules(docsDir,{workspace}).warnings.join('\n');
  assert.match(warnings,/read\(project\).*接口输入「project」未注明类型/);
  assert.match(warnings,/read\(project\).*接口输出未注明/);
  assert.doesNotMatch(warnings,/readTyped\(project: string\): Project.*接口(?:输入|输出)未注明/);
  assert.doesNotMatch(warnings,/readDocumented\(project\).*接口(?:输入|输出)未注明/);
  assert.doesNotMatch(warnings,/alpha-skill.*接口输出未注明/);
  assert.doesNotMatch(warnings,/GET \/api\/projects.*接口输出未注明/);
});

test('Agent Skill files and Alpha Workspace Interfaces must have matching names',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'agent-skill-contract-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const docsDir=path.join(dir,'.Alpha_Workspace');fs.mkdirSync(docsDir,{recursive:true});
  const skillRoot=path.join(dir,'Agent/src/Main Agent');
  for(const skill of ['alpha-existing','alpha-missing']){
    const skillFile=path.join(skillRoot,skill,'SKILL.md');fs.mkdirSync(path.dirname(skillFile),{recursive:true});fs.writeFileSync(skillFile,`# ${skill}`);
  }
  fs.writeFileSync(path.join(docsDir,'project.json'),JSON.stringify({schemaVersion: 5,name:'Agent test',summaryMarkdown:'test',sourceOwnership:{},environments:[{
    name:'Agent',overview:{description:'Agent skills',dependencies:'none',communication:'MCP',startup:'none'},domains:[{
      name:'Main Agent',introMarkdown:'',aspects:[{aspect:'Planning',featureGroups:[{title:'Skills',features:[{summary:'Sync Skills',descriptionMarkdown:'Keep Skill and Interface names aligned.'}]},{title:'Interface',features:[{summary:'alpha-existing',descriptionMarkdown:'**Input:** request.\n\n**Output:** result.'},{summary:'alpha-stale',descriptionMarkdown:'**Output:** stale.'}]}]}]
    }]
  }]}));
  const workspace=readProject(docsDir),warnings=validateDocumentRules(docsDir,{workspace}).warnings.join('\n');
  assert.match(warnings,/Agent\.Main Agent\.alpha-missing: 存在 SKILL\.md，但缺少同名 Interface/);
  assert.match(warnings,/Agent\.Main Agent\.alpha-stale: Interface 缺少同名 Skill 文件/);
  assert.doesNotMatch(warnings,/Agent\.Main Agent\.alpha-existing/);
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

test('当前 Feature 展示名无汉字或详情只有标题时产生警告',t=>{
  const {docsDir,workspace}=fixture(t,[],[{
    name:'Example',
    aspects:[{aspect:'Reading',featureGroups:[{title:'Behavior',features:[
      {summary:'English feature name',descriptionMarkdown:'# A heading only'},
      {summary:'中文功能名称',descriptionMarkdown:'# 详情\n\n说明了可观察的行为。'},
    ]}]}],
  }]);
  const warnings=validateDocumentRules(docsDir,{workspace}).warnings.join('\n');
  assert.match(warnings,/Feature 展示名称「English feature name」不含中文字符/);
  assert.match(warnings,/Feature「English feature name」缺少实质性详细描述/);
  assert.doesNotMatch(warnings,/Feature 展示名称「中文功能名称」不含中文字符/);
  assert.doesNotMatch(warnings,/Feature「中文功能名称」缺少实质性详细描述/);
});

test('Interface Feature 使用中文标题校验展示名称而非调用签名',t=>{
  const {docsDir,workspace}=fixture(t,[],[{
    name:'Example',
    aspects:[{aspect:'Reading',featureGroups:[{title:'Interface',features:[{
      summary:'readProject(): Project',title:'读取项目',descriptionMarkdown:'# 读取项目\n\n返回指定项目的数据。',
    }]}]}],
  }]);
  const warnings=validateDocumentRules(docsDir,{workspace}).warnings.join('\n');
  assert.doesNotMatch(warnings,/Feature 展示名称「读取项目」不含中文字符/);
});

test('当前源码认领缺少伪代码时警告且未来 Feature 豁免',t=>{
  const source='Backend ENV/src/Example/reader.ts';
  const content='export const value = 1;\n';
  const notes='Backend ENV/src/Example/notes.md';
  const notesContent='# Feature notes\n';
  const interfaceSource='Backend ENV/src/Example/interface.ts';
  const interfaceContent='export function read() { return 1; }\n';
  const sha256=createHash('sha256').update(content).digest('hex');
  const notesSha256=createHash('sha256').update(notesContent).digest('hex');
  const interfaceSha256=createHash('sha256').update(interfaceContent).digest('hex');
  const {docsDir,workspace}=fixture(t,[[source,content],[notes,notesContent],[interfaceSource,interfaceContent]],[{
    name:'Example',
    aspects:[{aspect:'Reading',featureGroups:[
      {title:'Behavior',features:[
        {summary:'读取功能',descriptionMarkdown:'读取并返回当前值。'},
        {summary:'未来功能',descriptionMarkdown:'未来计划中的行为。',isFuture:true},
      ]},
      {title:'Interface',features:[{summary:'read(): number',title:'读取数值',descriptionMarkdown:'读取并返回数值。'}]},
    ]}],
  }],{
    [source]:{sha256,claims:[{owner:{kind:'feature',aspect:'Backend ENV.Example.Reading',groupTitle:'Behavior',featureSummary:'读取功能'},ranges:[[1,1]]}]},
    [notes]:{sha256:notesSha256,claims:[{owner:{kind:'feature',aspect:'Backend ENV.Example.Reading',groupTitle:'Behavior',featureSummary:'读取功能'},ranges:[[1,1]]}]},
    [interfaceSource]:{sha256:interfaceSha256,claims:[{owner:{kind:'feature',aspect:'Backend ENV.Example.Reading',groupTitle:'Interface',featureSummary:'read(): number'},ranges:[[1,1]]}]},
  });
  const initialWarnings=validateDocumentRules(docsDir,{workspace}).warnings;
  assert.ok(initialWarnings.some(warning=>warning.includes('当前 Feature认领的源码段缺少非空伪代码关联')&&warning.includes(source)));
  assert.ok(initialWarnings.some(warning=>warning.includes('当前 Feature认领的源码段缺少非空伪代码关联')&&warning.includes(interfaceSource)));
  assert.ok(!initialWarnings.some(warning=>warning.includes('当前 Feature认领的源码段缺少非空伪代码关联')&&warning.includes(notes)));
  workspace.sourceOwnership[source].claims[0].pseudocodeSegments=[{range:[1,1],pseudocode:'读取并返回当前值'}];
  workspace.sourceOwnership[interfaceSource].claims[0].pseudocodeSegments=[{range:[1,1],pseudocode:'读取并返回数值'}];
  assert.ok(!validateDocumentRules(docsDir,{workspace}).warnings.some(warning=>warning.includes('当前 Feature认领的源码段缺少非空伪代码关联')));
  workspace.sourceOwnership[source].claims[0].pseudocodeSegments=[];
  workspace.sourceOwnership[interfaceSource].claims[0].pseudocodeSegments=[];
  workspace.environments[0].parts.domains[0].documents[0].reading.featureGroups[0].features[0].isFuture=true;
  workspace.environments[0].parts.domains[0].documents[0].reading.featureGroups[1].features[0].isFuture=true;
  assert.ok(!validateDocumentRules(docsDir,{workspace}).warnings.some(warning=>warning.includes('当前 Feature认领的源码段缺少非空伪代码关联')));
});

test('every current Feature needs its own valid source claim; future Features are exempt',t=>{
  const source='Backend ENV/src/Example/feature.ts';
  const content='export const feature = true;\n';
  const sha256=createHash('sha256').update(content).digest('hex');
  const {docsDir,workspace}=fixture(t,[[source,content]],[{
    name:'Example',
    aspects:[{
      aspect:'Capabilities',
      featureGroups:[{title:'Current',features:[{summary:'The current behavior is implemented.',descriptionMarkdown:'Current behavior.'}]}],
      implementedInterfaces:['read(): void']
    }],
    interfaces:[{sig:'read(): void',markdown:'# read\n\nReturns `void`.'}]
  }],{
    [source]:{
      sha256,
      claims:[{owner:{kind:'feature',aspect:'Backend ENV.Example.Capabilities',groupTitle:'Interface',featureSummary:'read(): void'},ranges:[[1,1]]}]
    }
  });

  const result=validateDocumentRules(docsDir,{workspace});
  assert.ok(result.warnings.some(warning=>warning.includes('当前 Feature「The current behavior is implemented.」没有对应的源码行段')));

  workspace.environments[0].parts.domains[0].documents[0].reading.featureGroups[0].features[0].isFuture=true;
  const futureResult=validateDocumentRules(docsDir,{workspace});
  assert.ok(!futureResult.warnings.some(warning=>warning.includes('当前 Feature「The current behavior is implemented.」没有对应的源码行段')));
});

test('a valid direct Feature source claim satisfies the implementation requirement',t=>{
  const source='Backend ENV/src/Example/feature.ts';
  const content='export const feature = true;\n';
  const sha256=createHash('sha256').update(content).digest('hex');
  const {docsDir,workspace}=fixture(t,[[source,content]],[{
    name:'Example',
    aspects:[{
      aspect:'Capabilities',
      featureGroups:[{title:'Current',features:[{summary:'The current behavior is implemented.',descriptionMarkdown:'Current behavior.'}]}],
      implementedInterfaces:[]
    }],
    interfaces:[]
  }],{
    [source]:{
      sha256,
      claims:[{owner:{kind:'feature',aspect:'Backend ENV.Example.Capabilities',groupTitle:'Current',featureSummary:'The current behavior is implemented.'},ranges:[[1,1]]}]
    }
  });

  const result=validateDocumentRules(docsDir,{workspace});
  assert.ok(!result.warnings.some(warning=>warning.includes('当前 Feature「The current behavior is implemented.」没有对应的源码行段')));
});

test('a direct Interface Feature source claim satisfies the implementation requirement',t=>{
  const source='Backend ENV/src/Example/reader.ts';
  const content='export function read() { return true; }\n';
  const sha256=createHash('sha256').update(content).digest('hex');
  const {docsDir,workspace}=fixture(t,[[source,content]],[{
    name:'Example',
    aspects:[{aspect:'Reading',featureGroups:[{title:'Interface',features:[{summary:'read()',descriptionMarkdown:'Returns the requested value.',implementation:{path:source,line:1}}]}]}]
  }],{
    [source]:{sha256,claims:[{owner:{kind:'feature',aspect:'Backend ENV.Example.Reading',groupTitle:'Interface',featureSummary:'read()'},ranges:[[1,1]]}]}
  });
  const warnings=validateDocumentRules(docsDir,{workspace}).warnings.join('\n');
  assert.doesNotMatch(warnings,/实现源码行必须由对应的 Interface Feature 直接认领/);
});

test('each real source is mapped to an existing Aspect and zero-line files stay zero',t=>{
  const pathName='Backend ENV/src/Example/empty.ts';
  const sha256=createHash('sha256').update('').digest('hex');
  const {docsDir,workspace}=fixture(t,[[pathName,'']],[
    { name: "Example", aspects: [{ aspect: "One", featureGroups: [{title:'Future',features:[{summary:'Future behavior',descriptionMarkdown:'Not implemented yet.',isFuture:true}]}], implementedInterfaces: [] }], interfaces: [] }
  ],{
    [pathName]:{sha256,claims:[{owner:{kind:'feature',aspect:'Backend ENV.Example.One',groupTitle:'Future',featureSummary:'Future behavior'},ranges:[]}]},
  });
  const result=validateDocumentRules(docsDir,{workspace});
  assert.equal(result.ok,true,result.errors.join('\n'));
  const aspect=workspace.environments[0].parts.domains[0].documents[0];
  assert.deepEqual(aspect.resolvedImplementationFiles,[pathName]);
  assert.deepEqual(aspect.resolvedImplementationFileStats.map(({path,lineCount})=>({path,lineCount})),[{path:pathName,lineCount:0}]);
});

test('one shared source can be split between multiple Feature owners without overlap',t=>{
  const file='Backend ENV/src/Example/shared.ts';
  const content='export const first=1;\nexport const second=2;';
  const sha256=createHash('sha256').update(content).digest('hex');
  const {docsDir,workspace}=fixture(t,[[file,content]],[
    {
      name: "Example",
      aspects: [
        { aspect: "One", featureGroups: [{title:'One',features:[{summary:'First behavior',descriptionMarkdown:'First.'}]}], implementedInterfaces: [] },
        { aspect: "Two", featureGroups: [{title:'Two',features:[{summary:'Second behavior',descriptionMarkdown:'Second.'}]}], implementedInterfaces: [] }
      ],
      interfaces: []
    }
  ],{[file]:{sha256,claims:[
    {owner:{kind:'feature',aspect:'Backend ENV.Example.One',groupTitle:'One',featureSummary:'First behavior'},ranges:[[1,1]]},
    {owner:{kind:'feature',aspect:'Backend ENV.Example.Two',groupTitle:'Two',featureSummary:'Second behavior'},ranges:[[2,2]]},
  ]}});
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
  assert.ok(result.warnings.some(warning=>warning.includes('文件尚未被完整认领')&&warning.includes('present.ts')));
  const index=buildSourceOwnershipIndex(dir,workspace.environments,{docsDir,enforceDomainLayout:true,sourceOwnership:workspace.sourceOwnership});
  assert.equal(index.sourceFiles.length,1);
});

test('source map rejects unsafe paths and obsolete Aspect-only claims',t=>{
  const present='Backend ENV/src/Example/one.ts';
  const {docsDir,workspace}=fixture(t,[[present,'']],[
    { name: "Example", aspects: [{ aspect: "One", featureGroups: [], implementedInterfaces: [] }], interfaces: [] }
  ],{
    [present]:['Backend ENV.Example.One','Backend ENV.Example.One','Backend ENV.Example.Missing'],
    'Backend ENV/src/Example/../escape.ts':['Backend ENV.Example.One'],
  });
  const warnings=validateDocumentRules(docsDir,{workspace}).warnings.join('\n');
  assert.match(warnings,/非法源码路径/);
  assert.match(warnings,/认领记录格式过时/);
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
  const sha256=createHash('sha256').update('').digest('hex');
  const sourceClaim={owner:{kind:'feature',aspect:'Backend ENV.Example.One',groupTitle:'Interface',featureSummary:'read(): void'},ranges:[]};
  const sourceOwnership=Object.fromEntries(files.map(([file])=>[file,{sha256,claims:[sourceClaim]}]));
  const projectJson = {
    schemaVersion: 5,
    name: "Example",
    summaryMarkdown: "",
    sourceOwnership,
    environments: [{
      name: "Backend ENV",
      overview: { dependencies: "test", communication: "test", startup: "test" },
      domains: [{ name: "Example", introMarkdown: "", aspects: [{ aspect: "One", featureGroups: [{title:'Interface',features:[{summary:'read(): void',descriptionMarkdown:''}]}] }] }]
    }, {
      name: "UI ENV",
      overview: { dependencies: "test", communication: "test", startup: "test" },
      domains: []
    }]
  };
  fs.writeFileSync(path.join(docsDir, 'project.json'), JSON.stringify(projectJson, null, 2));
  const workspace = readProject(docsDir);
  const index=buildSourceOwnershipIndex(dir,workspace.environments,{docsDir,enforceDomainLayout:true,sourceOwnership:workspace.sourceOwnership});
  assert.ok(index.warnings.some(warning=>warning.includes('其他 Domain')));
  assert.ok(index.warnings.some(warning=>warning.includes('其他 Environment')));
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
