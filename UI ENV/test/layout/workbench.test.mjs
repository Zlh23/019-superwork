import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import React, {act, useState} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createRoot} from 'react-dom/client';
import {JSDOM,VirtualConsole} from 'jsdom';
import {DocumentWorkbench} from '../../src/Layout/components/DocumentWorkbench.tsx';
import {ResizeDivider} from '../../src/Layout/components/ResizeDivider.tsx';
import {VersionComparison} from '../../src/Layout/components/VersionComparison.tsx';
import {DesignDescription} from '../../src/Documents/components/DesignDescription.tsx';
import {getFeatureId} from '../../src/Context/featureFocus.ts';
import {InterfaceFeaturePane} from '../../src/Documents/components/InterfaceFeaturePane.tsx';
import {VersionedTextDetail} from '../../src/Layout/components/VersionedTextDetail.tsx';
import {readPersistedLayout,writePersistedLayout} from '../../src/Layout/layoutSettings.ts';
import {findSplitDefinition,WORKBENCH_LAYOUT_TREE} from '../../src/Layout/workspace/workbenchLayoutTree.ts';
import {WorkspaceLayoutProvider} from '../../src/Layout/workspace/WorkspaceLayout.tsx';
test('工作台分别呈现源码与问题面板等内容分区',async t=>{
 const dom=new JSDOM('<div id="root"></div>',{url:'http://localhost/'});
 const saved={window:globalThis.window,document:globalThis.document,localStorage:globalThis.localStorage,fetch:globalThis.fetch,Element:globalThis.Element,MutationObserver:globalThis.MutationObserver,ResizeObserver:globalThis.ResizeObserver,getComputedStyle:globalThis.getComputedStyle,requestAnimationFrame:globalThis.requestAnimationFrame,cancelAnimationFrame:globalThis.cancelAnimationFrame,act:globalThis.IS_REACT_ACT_ENVIRONMENT};
 globalThis.window=dom.window;globalThis.document=dom.window.document;globalThis.localStorage=dom.window.localStorage;globalThis.Element=dom.window.Element;globalThis.MutationObserver=dom.window.MutationObserver;globalThis.ResizeObserver=class{observe(){}unobserve(){}disconnect(){}};globalThis.getComputedStyle=dom.window.getComputedStyle.bind(dom.window);globalThis.requestAnimationFrame=callback=>setTimeout(()=>callback(0),0);globalThis.cancelAnimationFrame=clearTimeout;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const root=createRoot(dom.window.document.getElementById('root'));
 t.after(async()=>{await act(()=>root.unmount());dom.window.close();globalThis.window=saved.window;globalThis.document=saved.document;globalThis.localStorage=saved.localStorage;globalThis.fetch=saved.fetch;globalThis.Element=saved.Element;globalThis.MutationObserver=saved.MutationObserver;globalThis.ResizeObserver=saved.ResizeObserver;globalThis.getComputedStyle=saved.getComputedStyle;globalThis.requestAnimationFrame=saved.requestAnimationFrame;globalThis.cancelAnimationFrame=saved.cancelAnimationFrame;globalThis.IS_REACT_ACT_ENVIRONMENT=saved.act;});
 await act(()=>root.render(React.createElement(DocumentWorkbench,{initialProjects:[]})));
 const html=dom.window.document.getElementById('root').innerHTML;
 for(const text of ['Environment 和 Domain 内容','Aspect 内容','aria-label="Interface 与源码"','问题，共'])assert.ok(html.includes(text));
 assert.doesNotMatch(html,/Alpha 1\.1/);
 assert.match(html,/<section class="workbench-card workbench-left"[^>]*aria-label="Environment 和 Domain 内容"><header class="workbench-toolbar" aria-label="Environment 项目工具栏">/);
 assert.doesNotMatch(html,/<div class="workbench-root"><header class="workbench-toolbar"/);
 assert.doesNotMatch(html,/STAGES|Annotations|项目检查|Agent/);
 assert.equal((html.match(/role="separator"/g)||[]).length,4);
});
test('refresh control reloads the complete frontend document',async t=>{
 const virtualConsole=new VirtualConsole();
 virtualConsole.on('jsdomError',()=>{});
 const dom=new JSDOM('<div id="root"></div>',{url:'http://localhost/?project=sample',virtualConsole});
 const saved={window:globalThis.window,document:globalThis.document,localStorage:globalThis.localStorage,fetch:globalThis.fetch,Element:globalThis.Element,HTMLElement:globalThis.HTMLElement,MutationObserver:globalThis.MutationObserver,ResizeObserver:globalThis.ResizeObserver,getComputedStyle:globalThis.getComputedStyle,requestAnimationFrame:globalThis.requestAnimationFrame,cancelAnimationFrame:globalThis.cancelAnimationFrame,act:globalThis.IS_REACT_ACT_ENVIRONMENT};
 globalThis.window=dom.window;globalThis.document=dom.window.document;globalThis.localStorage=dom.window.localStorage;globalThis.Element=dom.window.Element;globalThis.HTMLElement=dom.window.HTMLElement;globalThis.MutationObserver=dom.window.MutationObserver;globalThis.ResizeObserver=class{observe(){}unobserve(){}disconnect(){}};globalThis.getComputedStyle=dom.window.getComputedStyle.bind(dom.window);globalThis.requestAnimationFrame=callback=>setTimeout(()=>callback(0),0);globalThis.cancelAnimationFrame=clearTimeout;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const requests=[];
 const snapshot={version:'Alpha 1.21.000',projectVersionLabel:'Alpha 1.21.000',name:'sample',path:'',errors:[],warnings:[],projectDoc:{path:'',markdown:'',headText:''},environments:[]};
 globalThis.fetch=async(input,init)=>{
  const url=new URL(String(input),'http://localhost/');requests.push({path:url.pathname,cache:init?.cache});
  if(url.pathname==='/api/projects')return Response.json({projects:['sample','020']});
  if(url.pathname==='/api/project')return Response.json(snapshot);
  return Response.json({});
 };
 const root=createRoot(dom.window.document.getElementById('root'));
 const flush=()=>new Promise(resolve=>setTimeout(resolve,0));
 t.after(async()=>{await act(()=>root.unmount());dom.window.close();globalThis.window=saved.window;globalThis.document=saved.document;globalThis.localStorage=saved.localStorage;globalThis.fetch=saved.fetch;globalThis.Element=saved.Element;globalThis.HTMLElement=saved.HTMLElement;globalThis.MutationObserver=saved.MutationObserver;globalThis.ResizeObserver=saved.ResizeObserver;globalThis.getComputedStyle=saved.getComputedStyle;globalThis.requestAnimationFrame=saved.requestAnimationFrame;globalThis.cancelAnimationFrame=saved.cancelAnimationFrame;globalThis.IS_REACT_ACT_ENVIRONMENT=saved.act;});
 await act(async()=>{root.render(React.createElement(DocumentWorkbench,{initialProjects:['sample']}));await flush();});
 await act(async()=>{await flush();});
 assert.ok(dom.window.document.querySelector('.workbench-refresh'));
 const toolbarProject=dom.window.document.querySelector('.workbench-toolbar-project');
 assert.deepEqual([...toolbarProject.children].map(element=>element.className),['project-dock-inline','workbench-refresh','workbench-harness-button']);
 assert.ok(dom.window.document.querySelector('.workbench-toolbar-version .workbench-current-version'));
 await act(async()=>{dom.window.document.querySelector('.workbench-refresh').click();await flush();await flush();});
 assert.equal(dom.window.document.querySelector('.workbench-refresh')?.getAttribute('aria-label'),'重新载入前端页面');
 assert.equal(requests.filter(request=>request.path==='/api/projects').length,0);
 assert.equal(requests.filter(request=>request.path==='/api/project').length,1);
 assert.match(fs.readFileSync(new URL('../../src/Layout/components/DocumentWorkbench.tsx',import.meta.url),'utf8'),/window\.location\.reload\(\)/,'refresh should reload the complete frontend document');
});
test('backend retry reloads the selected project after a failed snapshot request',async t=>{
 const dom=new JSDOM('<div id="root"></div>',{url:'http://localhost/?project=sample'});
 const saved={window:globalThis.window,document:globalThis.document,localStorage:globalThis.localStorage,fetch:globalThis.fetch,Element:globalThis.Element,HTMLElement:globalThis.HTMLElement,MutationObserver:globalThis.MutationObserver,ResizeObserver:globalThis.ResizeObserver,getComputedStyle:globalThis.getComputedStyle,requestAnimationFrame:globalThis.requestAnimationFrame,cancelAnimationFrame:globalThis.cancelAnimationFrame,act:globalThis.IS_REACT_ACT_ENVIRONMENT};
 globalThis.window=dom.window;globalThis.document=dom.window.document;globalThis.localStorage=dom.window.localStorage;globalThis.Element=dom.window.Element;globalThis.HTMLElement=dom.window.HTMLElement;globalThis.MutationObserver=dom.window.MutationObserver;globalThis.ResizeObserver=class{observe(){}unobserve(){}disconnect(){}};globalThis.getComputedStyle=dom.window.getComputedStyle.bind(dom.window);globalThis.requestAnimationFrame=callback=>setTimeout(()=>callback(0),0);globalThis.cancelAnimationFrame=clearTimeout;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 let projectRequests=0,projectListRequests=0;
 const snapshot={version:'Alpha 1.21.000',projectVersionLabel:'Alpha 1.21.000',name:'sample',path:'',errors:[],warnings:[],projectDoc:{path:'',markdown:'',headText:''},environments:[]};
 globalThis.fetch=async input=>{
  const url=new URL(String(input),'http://localhost/');
  if(url.pathname==='/api/projects'){projectListRequests+=1;return Response.json({projects:['sample']});}
  if(url.pathname==='/api/project'){
   projectRequests+=1;
   if(projectRequests===1)return Response.json({error:'Backend 服务暂不可用'},{status:503});
   return Response.json(snapshot);
  }
  return Response.json({});
 };
 const root=createRoot(dom.window.document.getElementById('root'));
 const flush=()=>new Promise(resolve=>setTimeout(resolve,0));
 t.after(async()=>{await act(()=>root.unmount());dom.window.close();globalThis.window=saved.window;globalThis.document=saved.document;globalThis.localStorage=saved.localStorage;globalThis.fetch=saved.fetch;globalThis.Element=saved.Element;globalThis.HTMLElement=saved.HTMLElement;globalThis.MutationObserver=saved.MutationObserver;globalThis.ResizeObserver=saved.ResizeObserver;globalThis.getComputedStyle=saved.getComputedStyle;globalThis.requestAnimationFrame=saved.requestAnimationFrame;globalThis.cancelAnimationFrame=saved.cancelAnimationFrame;globalThis.IS_REACT_ACT_ENVIRONMENT=saved.act;});
 await act(async()=>{root.render(React.createElement(DocumentWorkbench,{initialProjects:['sample']}));await flush();await flush();});
 assert.ok(dom.window.document.querySelector('.workbench-backend-retry'));
 await act(async()=>{dom.window.document.querySelector('.workbench-backend-retry').click();await flush();await flush();});
 assert.equal(projectListRequests,1);
 assert.equal(projectRequests,2);
 assert.equal(dom.window.document.querySelector('.workbench-backend-retry'),null);
});
test('layout split defaults are defined by the shared workbench tree',()=>{
 assert.deepEqual(WORKBENCH_LAYOUT_TREE.sizes,[.324,.676]);
 assert.deepEqual(findSplitDefinition('environmentContent').sizes,[.3,.7]);
 assert.deepEqual(findSplitDefinition('readerComposition').sizes,[.28,.72]);
 assert.deepEqual(findSplitDefinition('readerTop').sizes,[.55,.45]);
 assert.equal(findSplitDefinition('readerComposition').axis,'vertical');
 assert.equal(findSplitDefinition('readerTop').axis,'horizontal');
 assert.deepEqual(findSplitDefinition('aspectFeatureContent').sizes,[.3,.7]);
 assert.equal(findSplitDefinition('aspectInterfaceContent'),undefined);
});

test('version comparison tag selector is an inline workbench control, not a separate view',()=>{
 const html=renderToStaticMarkup(React.createElement(VersionComparison,{projectId:'sample',onClose:()=>{},onHistoryProjectChange:()=>{}}));
 assert.match(html,/<div class="version-comparison-stack" aria-label="历史版本对比">/);
 assert.match(html,/<div class="version-comparison-controls">/);
 assert.match(html,/>对比<\/span>/);
 assert.doesNotMatch(html,/role="dialog"|aria-modal|version-comparison-overlay|version-comparison-body/);
});

test('Feature change markers do not render descriptions inline',()=>{
 const html=renderToStaticMarkup(React.createElement(DesignDescription,{
  comparisonActive:true,currentVersionLabel:'Alpha 1.1.061',previousVersionLabel:'Alpha 1.1.060',
  reading:{featureGroups:[{title:'项目能力',features:[{summary:'保留能力',descriptionMarkdown:'当前说明'},{summary:'新增能力',descriptionMarkdown:'新增说明'}]}]},
  previousReading:{featureGroups:[{title:'项目能力',features:[{summary:'保留能力',descriptionMarkdown:'历史说明'},{summary:'移除能力',descriptionMarkdown:'旧能力说明'}]}]},
  openFeatures:[getFeatureId('保留能力')]
 }));
 const document=new JSDOM(`<main>${html}</main>`).window.document;
 const cards=[...document.querySelectorAll('.feature-card')];
 const card=summary=>cards.find(item=>item.querySelector(':scope > .feature-card__title').textContent.includes(summary));
 assert.match(card('新增能力').querySelector(':scope > .feature-card__title').textContent,/\+/);
 assert.equal(card('新增能力').querySelector('.versioned-detail'),null);
 assert.equal(card('新增能力').querySelector('.feature-card__body'),null);
 assert.match(card('移除能力').querySelector(':scope > .feature-card__title').textContent,/−/);
 assert.equal(card('移除能力').querySelector('.versioned-detail'),null);
 assert.equal(card('移除能力').querySelector('.feature-card__body'),null);
 assert.match(card('保留能力').querySelector(':scope > .feature-card__title').textContent,/~/);
 assert.equal(card('保留能力').querySelector('.feature-card__body'),null);
 assert.equal(card('保留能力').textContent.includes('当前说明'),false);
 assert.equal(card('保留能力').textContent.includes('历史说明'),false);
});

test('Interface entries render as selectable Feature cards without inline detail',()=>{
 const html=renderToStaticMarkup(React.createElement(WorkspaceLayoutProvider,null,React.createElement(InterfaceFeaturePane,{
  reading:{featureGroups:[{title:'Interface',features:[{summary:'readProject(name: string)',descriptionMarkdown:'读取项目。\n\n### 输入\n- name: string\n\n### 输出\nProjectSnapshot'}]}]},
  openFeatures:[getFeatureId('readProject(name: string)')],
 })));
 const document=new JSDOM(`<main>${html}</main>`).window.document;
 assert.equal(document.querySelectorAll('.interface-feature-pane .feature-card').length,1);
 assert.ok(document.querySelector('.interface-feature-pane').textContent.includes('readProject'));
 assert.equal(document.querySelector('.interface-feature-pane').textContent.includes('name: string'),false);
 assert.equal(document.querySelector('.interface-feature-pane__detail'),null);
 assert.equal(document.querySelector('.feature-card__title').getAttribute('aria-pressed'),'true');
});

test('Environment and Domain text details render one unified Git-style diff with line counts',()=>{
 const html=renderToStaticMarkup(React.createElement(VersionedTextDetail,{
  currentLabel:'Alpha 1.3.000',previousLabel:'Alpha 1.2.000',entityName:'Domain',contentLabel:'简介',
  currentText:'标题\n当前行为\n保留内容',previousText:'标题\n历史行为\n旧内容\n保留内容',currentPresent:true,previousPresent:true,
 }));
 const document=new JSDOM(`<main>${html}</main>`).window.document;
 assert.equal(document.querySelectorAll('.versioned-detail__side').length,1);
 assert.equal(document.querySelectorAll('.version-text-diff__line.is-context').length,2);
 assert.equal(document.querySelectorAll('.version-text-diff__line.is-added').length,1);
 assert.equal(document.querySelectorAll('.version-text-diff__line.is-removed:not(.is-blank)').length,2);
 assert.ok(document.querySelector('.version-text-diff__counts').textContent.includes('~1'));
 assert.ok(document.querySelector('.versioned-detail__side').textContent.includes('旧内容'));
 assert.equal(document.querySelectorAll('.version-text-diff__field-label').length,1);
});

test('an absent entity with empty historical content keeps its deletion status',()=>{
 const html=renderToStaticMarkup(React.createElement(VersionedTextDetail,{
  currentLabel:'当前',previousLabel:'历史',entityName:'Domain',currentText:null,previousText:'',currentPresent:false,previousPresent:true,
 }));
 assert.ok(html.includes('该Domain已删除，历史内容为空'));
});

test('an existing Feature with a changed description remains marked without inline details',()=>{
 const html=renderToStaticMarkup(React.createElement(DesignDescription,{
  comparisonActive:true,
  reading:{featureGroups:[{title:'项目能力',features:[{summary:'已有能力',descriptionMarkdown:'补充后的说明'}]}]},
  previousReading:{featureGroups:[{title:'项目能力',features:[{summary:'已有能力',descriptionMarkdown:''}]}]},
  openFeatures:[getFeatureId('已有能力')],
 }));
 const document=new JSDOM(`<main>${html}</main>`).window.document;
 const card=document.querySelector('.feature-card');
 assert.match(card.querySelector(':scope > .feature-card__title').textContent,/~/);
 assert.equal(card.querySelector('.feature-card__body'),null);
 assert.equal(card.textContent.includes('补充后的说明'),false);
});

test('tag comparison stays in the original panes and lets history-only details be selected',async t=>{
 const tag='alpha-1.1.060';
 const makeSnapshot=(historical=false)=>({
  version:'Alpha 1.21.000',projectVersionLabel:historical?'Alpha 1.1.060':'Alpha 1.1.061',name:'sample',path:'',errors:[],warnings:[],
  projectDoc:{path:'',markdown:'',headText:''},sourceOwnership:{'src/shared.ts':['Comparison Env.Api.Aspect'],[historical?'src/old.ts':'src/new.ts']:['Comparison Env.Api.Aspect']},

  ...(historical?{tag}:{}),
  environments:[{name:'Comparison Env',scope:'main',file:'',markdown:'',overview:{description:'A comparison environment',dependencies:historical?'Old dependencies':'New dependencies',communication:'Stable communication',startup:'Start command'},parts:{intro:historical?'Old environment':'New environment',domains:[
   {name:'Api',intro:historical?'Old domain':'New domain',documents:[
    {aspect:'Aspect',path:'Comparison Env.Api.Aspect',markdown:'',resolvedImplementationFiles:['src/shared.ts',historical?'src/old.ts':'src/new.ts'],resolvedImplementationFileStats:[{path:'src/shared.ts',lineCount:8},{path:historical?'src/old.ts':'src/new.ts',lineCount:3}],reading:{featureGroups:[{title:'Runtime behavior',features:historical?[{summary:'Keeps state',descriptionMarkdown:'Old state detail'},{summary:'Removed capability',descriptionMarkdown:'Old removed detail'}]:[{summary:'Keeps state',descriptionMarkdown:'New state detail'},{summary:'Added capability',descriptionMarkdown:'New added detail'}]},{title:'Interface',features:historical?[{summary:'interface run()',title:'历史运行标题',descriptionMarkdown:'## 输入\n无\n\n## 输出\n结果\n\n## 描述\nOld README'},{summary:'interface retired()',descriptionMarkdown:'## 输入\n无\n\n## 输出\n结果\n\n## 描述\nRetired README'}]:[{summary:'interface run()',title:'当前运行标题',descriptionMarkdown:'## 输入\n无\n\n## 输出\n结果\n\n## 描述\nNew README'}]}]}}
   ]},...(historical?[{name:'Removed Domain',intro:'Only historical domain detail',documents:[{aspect:'Archive',path:'Comparison Env.Removed Domain.Archive',markdown:'',resolvedImplementationFiles:[],reading:{featureGroups:[{title:'Archive features',features:[{summary:'Historical-only Feature',descriptionMarkdown:'Historical-only detail'}]}]}}]}]:[])
  ]}}]
 });
 const current=makeSnapshot(false),history=makeSnapshot(true);
 current.testOwnership={'Backend ENV/test/layout/state.test.mjs':{sha256:'a'.repeat(64),claims:[{owner:{kind:'feature',aspect:'Comparison Env.Api.Aspect',groupTitle:'Runtime behavior',featureSummary:'Keeps state'},tests:[{name:'keepsStateThroughReload',ranges:[[4,4]],scenario:'刷新后保留用户输入的编辑状态',input:'输入标题“新项目”并刷新页面。',expectedOutput:'刷新后标题仍显示“新项目”。',evidence:'测试断言刷新前后的标题文本一致。'}]}]}};
 const dom=new JSDOM('<div id="root"></div>',{url:'http://localhost/?project=sample'});
 const saved={window:globalThis.window,document:globalThis.document,localStorage:globalThis.localStorage,fetch:globalThis.fetch,Element:globalThis.Element,HTMLElement:globalThis.HTMLElement,MutationObserver:globalThis.MutationObserver,ResizeObserver:globalThis.ResizeObserver,Event:globalThis.Event,CustomEvent:globalThis.CustomEvent,getComputedStyle:globalThis.getComputedStyle,requestAnimationFrame:globalThis.requestAnimationFrame,cancelAnimationFrame:globalThis.cancelAnimationFrame,act:globalThis.IS_REACT_ACT_ENVIRONMENT};
 const sourceRequests=[];
 globalThis.window=dom.window;globalThis.document=dom.window.document;globalThis.localStorage=dom.window.localStorage;globalThis.Element=dom.window.Element;globalThis.HTMLElement=dom.window.HTMLElement;globalThis.MutationObserver=dom.window.MutationObserver;globalThis.ResizeObserver=class{observe(){}unobserve(){}disconnect(){}};globalThis.Event=dom.window.Event;globalThis.CustomEvent=dom.window.CustomEvent;globalThis.getComputedStyle=dom.window.getComputedStyle.bind(dom.window);globalThis.requestAnimationFrame=callback=>setTimeout(()=>callback(0),0);globalThis.cancelAnimationFrame=clearTimeout;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 globalThis.fetch=async input=>{
  const url=new URL(String(input),'http://localhost/');
  if(url.pathname==='/api/project')return Response.json(current);
  if(url.pathname==='/api/project/tags')return Response.json({tags:[tag]});
  if(url.pathname==='/api/project/compare')return Response.json(history);
  if(url.pathname==='/api/project/source'){sourceRequests.push(url);return Response.json({path:url.searchParams.get('path'),content:"test('keepsStateThroughReload', () => {});",ranges:[[4,4]]});}
  return Response.json({status:'unknown'});
 };
 const root=createRoot(dom.window.document.getElementById('root'));
 const flush=()=>new Promise(resolve=>setTimeout(resolve,0));
 t.after(async()=>{await act(()=>root.unmount());dom.window.close();globalThis.window=saved.window;globalThis.document=saved.document;globalThis.localStorage=saved.localStorage;globalThis.fetch=saved.fetch;globalThis.Element=saved.Element;globalThis.HTMLElement=saved.HTMLElement;globalThis.MutationObserver=saved.MutationObserver;globalThis.ResizeObserver=saved.ResizeObserver;globalThis.Event=saved.Event;globalThis.CustomEvent=saved.CustomEvent;globalThis.getComputedStyle=saved.getComputedStyle;globalThis.requestAnimationFrame=saved.requestAnimationFrame;globalThis.cancelAnimationFrame=saved.cancelAnimationFrame;globalThis.IS_REACT_ACT_ENVIRONMENT=saved.act;});
 await act(async()=>{root.render(React.createElement(DocumentWorkbench,{initialProjects:['sample']}));await flush();});
 await act(async()=>{await flush(); await flush();});
 const selector=dom.window.document.querySelector('.version-comparison-tag-select select');
 assert.ok(selector,'历史版本选择器应直接出现在工具栏');
 await act(async()=>{selector.value=tag;selector.dispatchEvent(new dom.window.Event('change',{bubbles:true}));await flush();});
 await act(async()=>{await flush(); await flush();});
 const body=dom.window.document.getElementById('root');
 assert.equal(body.querySelectorAll('.workbench-card').length,3);
 assert.ok(body.querySelector('.workbench-toolbar'));
 assert.equal(body.querySelector('[role="dialog"]'),null);
 assert.ok(body.textContent.includes('New domain'));
 assert.ok(body.textContent.includes('Old domain'));
 assert.ok([...body.querySelectorAll('.workbench-reading-tab')].some(tab=>tab.textContent.includes('详情')));
 assert.equal([...body.querySelectorAll('.workbench-reading-tab')].some(tab=>tab.textContent.includes('伪代码')),false);
 const dependencyTab=[...body.querySelectorAll('[role="tab"]')].find(tab=>tab.textContent.trim()==='依赖');
 assert.ok(dependencyTab);
 await act(async()=>{dependencyTab.click();await flush();});
 const envDiff=body.querySelector('.env-overview-scroll .versioned-detail--text-diff');
 assert.ok(envDiff?.querySelector('.version-text-diff__line.is-added'));
 assert.ok(envDiff?.querySelector('.version-text-diff__line.is-removed'));
 const domainDiff=body.querySelector('.env-domain-scroll .versioned-detail--text-diff');
 assert.ok(domainDiff?.querySelector('.version-text-diff__line.is-added'));
 assert.ok(domainDiff?.querySelector('.version-text-diff__line.is-removed'));
 const interfaceCard=body.querySelector('.interface-feature-pane .feature-card__title');
 await act(async()=>{interfaceCard.click();await flush();});
 assert.equal(body.querySelector('.workbench-reading-focus__label')?.textContent.trim(),'当前运行标题');
 assert.equal(body.querySelector('.workbench-reading-panel').textContent.includes('interface run()'),true);
 assert.equal(body.querySelector('.workbench-reading-panel').textContent.includes('New README'),true);
 const retainedFeature=[...body.querySelectorAll('.feature-card')].find(card=>card.textContent.includes('Keeps state'));
 await act(async()=>{retainedFeature.querySelector('.feature-card__title').click();await flush();});
 assert.equal(body.querySelector('.feature-card__body'),null);
 assert.ok(body.querySelector('.workbench-reading-panel').textContent.includes('New state detail'));
 assert.ok(body.querySelector('.workbench-reading-panel').textContent.includes('Old state detail'));
 assert.ok(body.querySelector('.workbench-reading-panel .versioned-detail--text-diff'));
 assert.ok(body.textContent.includes('New state detail'));
 assert.ok(body.textContent.includes('Old state detail'));
 assert.ok(body.textContent.includes('Added capability'));
 assert.ok(body.textContent.includes('Removed capability'));
 const testsTab=body.querySelector('#workbench-reading-tab-tests');
 await act(async()=>{testsTab.click();await flush();});
 assert.equal(body.querySelector('.workbench-reading-panel').textContent.includes('刷新后保留用户输入的编辑状态'),true);
 await act(async()=>{body.querySelector('.workbench-reading-test__summary').click();await flush();});
 assert.ok(body.querySelector('.workbench-reading-panel').textContent.includes("test('keepsStateThroughReload'"));
 assert.ok(body.querySelector('.workbench-reading-panel').textContent.includes('对应测试正文：第 4 行'));
 assert.equal(sourceRequests[0]?.searchParams.get('path'),'Backend ENV/test/layout/state.test.mjs');
 assert.equal(sourceRequests[0]?.searchParams.get('testName'),'keepsStateThroughReload');
 assert.equal(body.querySelector('#workbench-reading-tab-tests').getAttribute('aria-selected'),'true');
 await act(async()=>{interfaceCard.click();await flush();});
 assert.equal(body.querySelector('#workbench-reading-tab-tests').getAttribute('aria-selected'),'true','changing Feature Focus does not change the reader tab');
 const removedDomain=body.querySelector('[data-distribution-level="Domain"] [data-tab-id="Removed Domain"] button');
 await act(async()=>{removedDomain.click();await flush();});
 assert.ok(body.textContent.includes('Only historical domain detail'));
 const historyOnlyFeature=[...body.querySelectorAll('.feature-card')].find(card=>card.textContent.includes('Historical-only Feature'));
 await act(async()=>{body.querySelector('#workbench-reading-tab-details').click();await flush();});
 await act(async()=>{historyOnlyFeature.querySelector('.feature-card__title').click();await flush();});
 assert.ok(body.querySelector('.workbench-reading-panel').textContent.includes('Historical-only detail'));
});

test('workbench separators keep keyboard controls and accessible bounds',async t=>{
 const dom=new JSDOM('<div id="root"></div>',{url:'http://localhost/'});
 const saved={window:globalThis.window,document:globalThis.document,Element:globalThis.Element,HTMLElement:globalThis.HTMLElement,act:globalThis.IS_REACT_ACT_ENVIRONMENT};
 globalThis.window=dom.window;globalThis.document=dom.window.document;globalThis.Element=dom.window.Element;globalThis.HTMLElement=dom.window.HTMLElement;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const root=createRoot(dom.window.document.getElementById('root'));
 t.after(async()=>{await act(()=>root.unmount());dom.window.close();globalThis.window=saved.window;globalThis.document=saved.document;globalThis.Element=saved.Element;globalThis.HTMLElement=saved.HTMLElement;globalThis.IS_REACT_ACT_ENVIRONMENT=saved.act;});
 let value=.5;
 function Probe(){
  const [current,setCurrent]=useState(value);
  value=current;
  return React.createElement(ResizeDivider,{className:'split',orientation:'vertical',label:'结构与接口',min:.45,max:.85,value:current,onValueChange:setCurrent,onPointerDown:()=>{},onPointerMove:()=>{},onPointerUp:()=>{},onPointerCancel:()=>{}});
 }
 await act(()=>root.render(React.createElement(Probe)));
 const divider=dom.window.document.querySelector('[role="separator"]');
 assert.equal(divider.getAttribute('aria-orientation'),'vertical');
 assert.equal(divider.getAttribute('aria-valuemin'),'45');
 assert.equal(divider.getAttribute('aria-valuemax'),'85');
 await act(()=>divider.dispatchEvent(new dom.window.KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true})));
 assert.equal(value,.52);
 await act(()=>divider.dispatchEvent(new dom.window.KeyboardEvent('keydown',{key:'End',bubbles:true})));
 assert.equal(value,.85);
});

test('saved workbench ratios restore within the supported numeric range',t=>{
 const dom=new JSDOM('',{url:'http://localhost/'});
 const saved={window:globalThis.window,localStorage:globalThis.localStorage};
 globalThis.window=dom.window;
 globalThis.localStorage=dom.window.localStorage;
 t.after(()=>{dom.window.close();globalThis.window=saved.window;globalThis.localStorage=saved.localStorage;});
 writePersistedLayout({splits:{workspace:[.6,.4],readerComposition:[.7,.3]}});
 const loaded=readPersistedLayout();
 assert.deepEqual(loaded.splits.workspace,[.6,.4]);
 assert.deepEqual(loaded.splits.readerComposition,[.7,.3]);
 writePersistedLayout({splits:{workspace:[1.5,-1],sourceReader:[Number.NaN,Number.NaN]}});
 const loaded2=readPersistedLayout();
 assert.ok(loaded2.splits.workspace.every(value=>value>0&&value<1));
 assert.ok(Math.abs(loaded2.splits.workspace.reduce((sum,value)=>sum+value,0)-1)<1e-9);
 assert.deepEqual(loaded2.splits.readerComposition,[.28,.72]);
});

test('reader tab selection restores from URL and stays when Focus changes',async t=>{
 const aspect={
  aspect:'Aspect',path:'Sample ENV.Api.Aspect',markdown:'',resolvedImplementationFiles:[],resolvedImplementationFileStats:[],
  reading:{featureGroups:[
   {title:'Runtime',features:[{summary:'Keeps reader',descriptionMarkdown:'detail A'},{summary:'Other feature',descriptionMarkdown:'detail B'}]},
   {title:'Interface',features:[]},
  ]},
 };
 const makeSnapshot=()=>({
  version:'Alpha 1.21.000',projectVersionLabel:'Alpha 1.21.000',name:'sample',path:'',errors:[],warnings:[],

  projectDoc:{path:'',markdown:'简介',headText:'简介'},sourceOwnership:{},testOwnership:{},
  environments:[{name:'Sample ENV',scope:'main',file:'',markdown:'',overview:{description:'d',dependencies:'',communication:'',startup:''},parts:{intro:'',domains:[{name:'Api',intro:'domain',documents:[aspect]}]}}],
 });
 const dom=new JSDOM('<div id="root"></div>',{url:'http://localhost/?project=sample&reader=tests'});
 const saved={window:globalThis.window,document:globalThis.document,localStorage:globalThis.localStorage,fetch:globalThis.fetch,Element:globalThis.Element,HTMLElement:globalThis.HTMLElement,CustomEvent:globalThis.CustomEvent,MutationObserver:globalThis.MutationObserver,ResizeObserver:globalThis.ResizeObserver,getComputedStyle:globalThis.getComputedStyle,requestAnimationFrame:globalThis.requestAnimationFrame,cancelAnimationFrame:globalThis.cancelAnimationFrame,act:globalThis.IS_REACT_ACT_ENVIRONMENT};
 globalThis.window=dom.window;globalThis.document=dom.window.document;globalThis.localStorage=dom.window.localStorage;globalThis.Element=dom.window.Element;globalThis.HTMLElement=dom.window.HTMLElement;globalThis.CustomEvent=dom.window.CustomEvent;globalThis.MutationObserver=dom.window.MutationObserver;globalThis.ResizeObserver=class{observe(){}unobserve(){}disconnect(){}};globalThis.getComputedStyle=dom.window.getComputedStyle.bind(dom.window);globalThis.requestAnimationFrame=callback=>setTimeout(()=>callback(0),0);globalThis.cancelAnimationFrame=clearTimeout;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 globalThis.fetch=async input=>{const url=new URL(String(input),'http://localhost/');return url.pathname==='/api/project'?Response.json(makeSnapshot()):Response.json({tags:[],entries:[],snapshot:null});};
 const root=createRoot(dom.window.document.getElementById('root'));
 const flush=()=>new Promise(resolve=>setTimeout(resolve,0));
 t.after(async()=>{await act(()=>root.unmount());dom.window.close();globalThis.window=saved.window;globalThis.document=saved.document;globalThis.localStorage=saved.localStorage;globalThis.fetch=saved.fetch;globalThis.Element=saved.Element;globalThis.HTMLElement=saved.HTMLElement;globalThis.CustomEvent=saved.CustomEvent;globalThis.MutationObserver=saved.MutationObserver;globalThis.ResizeObserver=saved.ResizeObserver;globalThis.getComputedStyle=saved.getComputedStyle;globalThis.requestAnimationFrame=saved.requestAnimationFrame;globalThis.cancelAnimationFrame=saved.cancelAnimationFrame;globalThis.IS_REACT_ACT_ENVIRONMENT=saved.act;});
 await act(async()=>{root.render(React.createElement(DocumentWorkbench,{initialProjects:['sample']}));await flush();await flush();});
 assert.equal(dom.window.document.querySelector('#workbench-reading-tab-tests')?.getAttribute('aria-selected'),'true');
 assert.equal(new URL(dom.window.location.href).searchParams.get('reader'),'tests');
 await act(async()=>{dom.window.document.querySelector('#workbench-reading-tab-details').click();await flush();});
 assert.equal(new URL(dom.window.location.href).searchParams.get('reader'),'details');
 const first=[...dom.window.document.querySelectorAll('.feature-card')].find(card=>card.textContent.includes('Keeps reader'));
 const second=[...dom.window.document.querySelectorAll('.feature-card')].find(card=>card.textContent.includes('Other feature'));
 assert.ok(first&&second);
 await act(async()=>{first.querySelector('.feature-card__title').click();await flush();});
 await act(async()=>{dom.window.document.querySelector('#workbench-reading-tab-source').click();await flush();});
 await act(async()=>{second.querySelector('.feature-card__title').click();await flush();});
 assert.equal(dom.window.document.querySelector('#workbench-reading-tab-source')?.getAttribute('aria-selected'),'true');
 assert.equal(new URL(dom.window.location.href).searchParams.get('reader'),'source');
});

test('comparison tag restores from URL and loads the historical snapshot',async t=>{
 const tag='alpha-1.1.060';
 const documents=[{aspect:'Aspect',path:'Cmp ENV.Api.Aspect',markdown:'',resolvedImplementationFiles:[],reading:{featureGroups:[{title:'Runtime',features:[{summary:'Same',descriptionMarkdown:'now'}]},{title:'Interface',features:[]}]}}];
 const current={
  version:'Alpha 1.21.000',projectVersionLabel:'Alpha 1.21.000',name:'sample',path:'',errors:[],warnings:[],

  projectDoc:{path:'',markdown:'',headText:''},sourceOwnership:{},testOwnership:{},
  environments:[{name:'Cmp ENV',scope:'main',file:'',markdown:'',overview:{description:'now',dependencies:'',communication:'',startup:''},parts:{intro:'',domains:[{name:'Api',intro:'now domain',documents}]}}],
 };
 const history={...current,tag,projectVersionLabel:'Alpha 1.1.060',environments:[{...current.environments[0],overview:{...current.environments[0].overview,description:'was'},parts:{intro:'',domains:[{name:'Api',intro:'was domain',documents}]}}]};
 const compareCalls=[];
 const dom=new JSDOM('<div id="root"></div>',{url:`http://localhost/?project=sample&compareTag=${tag}`});
 const saved={window:globalThis.window,document:globalThis.document,localStorage:globalThis.localStorage,fetch:globalThis.fetch,Element:globalThis.Element,HTMLElement:globalThis.HTMLElement,CustomEvent:globalThis.CustomEvent,MutationObserver:globalThis.MutationObserver,ResizeObserver:globalThis.ResizeObserver,getComputedStyle:globalThis.getComputedStyle,requestAnimationFrame:globalThis.requestAnimationFrame,cancelAnimationFrame:globalThis.cancelAnimationFrame,act:globalThis.IS_REACT_ACT_ENVIRONMENT};
 globalThis.window=dom.window;globalThis.document=dom.window.document;globalThis.localStorage=dom.window.localStorage;globalThis.Element=dom.window.Element;globalThis.HTMLElement=dom.window.HTMLElement;globalThis.CustomEvent=dom.window.CustomEvent;globalThis.MutationObserver=dom.window.MutationObserver;globalThis.ResizeObserver=class{observe(){}unobserve(){}disconnect(){}};globalThis.getComputedStyle=dom.window.getComputedStyle.bind(dom.window);globalThis.requestAnimationFrame=callback=>setTimeout(()=>callback(0),0);globalThis.cancelAnimationFrame=clearTimeout;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 globalThis.fetch=async input=>{
  const url=new URL(String(input),'http://localhost/');
  if(url.pathname==='/api/project')return Response.json(current);
  if(url.pathname==='/api/project/tags')return Response.json({tags:[tag]});
  if(url.pathname==='/api/project/compare'){compareCalls.push(url.searchParams.get('tag'));return Response.json(history);}
  return Response.json({entries:[],snapshot:null});
 };
 const root=createRoot(dom.window.document.getElementById('root'));
 const flush=()=>new Promise(resolve=>setTimeout(resolve,0));
 t.after(async()=>{await act(()=>root.unmount());dom.window.close();globalThis.window=saved.window;globalThis.document=saved.document;globalThis.localStorage=saved.localStorage;globalThis.fetch=saved.fetch;globalThis.Element=saved.Element;globalThis.HTMLElement=saved.HTMLElement;globalThis.CustomEvent=saved.CustomEvent;globalThis.MutationObserver=saved.MutationObserver;globalThis.ResizeObserver=saved.ResizeObserver;globalThis.getComputedStyle=saved.getComputedStyle;globalThis.requestAnimationFrame=saved.requestAnimationFrame;globalThis.cancelAnimationFrame=saved.cancelAnimationFrame;globalThis.IS_REACT_ACT_ENVIRONMENT=saved.act;});
 await act(async()=>{root.render(React.createElement(DocumentWorkbench,{initialProjects:['sample']}));await flush();await flush();await flush();});
 assert.equal(new URL(dom.window.location.href).searchParams.get('compareTag'),tag);
 assert.ok(compareCalls.includes(tag));
 const selector=dom.window.document.querySelector('.version-comparison-tag-select select');
 assert.equal(selector?.value,tag);
 assert.ok(dom.window.document.body.textContent.includes('was domain'));
 assert.ok(dom.window.document.body.textContent.includes('now domain'));
});
