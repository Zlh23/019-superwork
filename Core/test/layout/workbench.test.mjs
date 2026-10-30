import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import React, {act, useState} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createRoot} from 'react-dom/client';
import {JSDOM,VirtualConsole} from 'jsdom';
import {DocumentWorkbench} from '../../src/WorkspaceLayout/components/DocumentWorkbench.tsx';
import {ResizeDivider} from '../../src/shared/ResizeDivider.tsx';
import {InterfaceFeaturePane} from '../../src/ProjectExplorer/components/InterfaceFeaturePane.tsx';
import {readPersistedLayout,writePersistedLayout} from '../../src/WorkspaceLayout/layoutSettings.ts';
import {findSplitDefinition,WORKBENCH_LAYOUT_TREE} from '../../src/WorkspaceLayout/workspace/workbenchLayoutTree.ts';
import {WorkspaceLayoutProvider} from '../../src/WorkspaceLayout/workspace/WorkspaceLayout.tsx';
test('工作台分别呈现源码与问题面板等内容分区',async t=>{
 const dom=new JSDOM('<div id="root"></div>',{url:'http://localhost/'});
 const saved={window:globalThis.window,document:globalThis.document,localStorage:globalThis.localStorage,fetch:globalThis.fetch,Element:globalThis.Element,MutationObserver:globalThis.MutationObserver,ResizeObserver:globalThis.ResizeObserver,getComputedStyle:globalThis.getComputedStyle,requestAnimationFrame:globalThis.requestAnimationFrame,cancelAnimationFrame:globalThis.cancelAnimationFrame,act:globalThis.IS_REACT_ACT_ENVIRONMENT};
 globalThis.window=dom.window;globalThis.document=dom.window.document;globalThis.localStorage=dom.window.localStorage;globalThis.Element=dom.window.Element;globalThis.MutationObserver=dom.window.MutationObserver;globalThis.ResizeObserver=class{observe(){}unobserve(){}disconnect(){}};globalThis.getComputedStyle=dom.window.getComputedStyle.bind(dom.window);globalThis.requestAnimationFrame=callback=>setTimeout(()=>callback(0),0);globalThis.cancelAnimationFrame=clearTimeout;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const root=createRoot(dom.window.document.getElementById('root'));
 t.after(async()=>{await act(()=>root.unmount());dom.window.close();globalThis.window=saved.window;globalThis.document=saved.document;globalThis.localStorage=saved.localStorage;globalThis.fetch=saved.fetch;globalThis.Element=saved.Element;globalThis.MutationObserver=saved.MutationObserver;globalThis.ResizeObserver=saved.ResizeObserver;globalThis.getComputedStyle=saved.getComputedStyle;globalThis.requestAnimationFrame=saved.requestAnimationFrame;globalThis.cancelAnimationFrame=saved.cancelAnimationFrame;globalThis.IS_REACT_ACT_ENVIRONMENT=saved.act;});
 await act(()=>root.render(React.createElement(DocumentWorkbench,{initialProjects:[]})));
 const html=dom.window.document.getElementById('root').innerHTML;
 for(const text of ['项目详情与Environment','Domain 内容','aria-label="Interface 与源码"','问题，共'])assert.ok(html.includes(text));
 assert.doesNotMatch(html,/Alpha 1\.1/);
 assert.match(html,/<section class="workbench-card workbench-left"[^>]*aria-label="项目详情与Environment"><header class="workbench-toolbar" aria-label="Environment 项目工具栏">/);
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
 const snapshot={version:'Alpha 1.24.000',projectVersionLabel:'Alpha 1.24.000',name:'sample',path:'',errors:[],warnings:[],projectDoc:{path:'',markdown:'',headText:''},environments:[]};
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
 assert.match(fs.readFileSync(new URL('../../src/WorkspaceLayout/components/DocumentWorkbench.tsx',import.meta.url),'utf8'),/window\.location\.reload\(\)/,'refresh should reload the complete frontend document');
});
test('backend retry reloads the selected project after a failed snapshot request',async t=>{
 const dom=new JSDOM('<div id="root"></div>',{url:'http://localhost/?project=sample'});
 const saved={window:globalThis.window,document:globalThis.document,localStorage:globalThis.localStorage,fetch:globalThis.fetch,Element:globalThis.Element,HTMLElement:globalThis.HTMLElement,MutationObserver:globalThis.MutationObserver,ResizeObserver:globalThis.ResizeObserver,getComputedStyle:globalThis.getComputedStyle,requestAnimationFrame:globalThis.requestAnimationFrame,cancelAnimationFrame:globalThis.cancelAnimationFrame,act:globalThis.IS_REACT_ACT_ENVIRONMENT};
 globalThis.window=dom.window;globalThis.document=dom.window.document;globalThis.localStorage=dom.window.localStorage;globalThis.Element=dom.window.Element;globalThis.HTMLElement=dom.window.HTMLElement;globalThis.MutationObserver=dom.window.MutationObserver;globalThis.ResizeObserver=class{observe(){}unobserve(){}disconnect(){}};globalThis.getComputedStyle=dom.window.getComputedStyle.bind(dom.window);globalThis.requestAnimationFrame=callback=>setTimeout(()=>callback(0),0);globalThis.cancelAnimationFrame=clearTimeout;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 let projectRequests=0,projectListRequests=0;
 const snapshot={version:'Alpha 1.24.000',projectVersionLabel:'Alpha 1.24.000',name:'sample',path:'',errors:[],warnings:[],projectDoc:{path:'',markdown:'',headText:''},environments:[]};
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
 assert.equal(findSplitDefinition('environmentContent'),undefined);
 assert.deepEqual(findSplitDefinition('readerComposition').sizes,[.28,.72]);
 assert.deepEqual(findSplitDefinition('readerTop').sizes,[.55,.45]);
 assert.equal(findSplitDefinition('readerComposition').axis,'vertical');
 assert.equal(findSplitDefinition('readerTop').axis,'horizontal');
 assert.deepEqual(findSplitDefinition('domainFeatureContent').sizes,[.24,.76]);
 assert.equal(findSplitDefinition('aspectInterfaceContent'),undefined);
});

test('Interface entries render as selectable Feature cards without inline detail',()=>{
 const html=renderToStaticMarkup(React.createElement(WorkspaceLayoutProvider,null,React.createElement(InterfaceFeaturePane,{
  reading:{featureGroups:[{title:'Interface',features:[{summary:'readProject(name: string)',descriptionMarkdown:'读取项目。\n\n### 输入\n- name: string\n\n### 输出\nProjectSnapshot'}]}]},
  openFeatures:['readProject(name: string)'],
 })));
 const document=new JSDOM(`<main>${html}</main>`).window.document;
 assert.equal(document.querySelectorAll('.interface-feature-pane .feature-card').length,1);
 assert.ok(document.querySelector('.interface-feature-pane').textContent.includes('readProject'));
 assert.equal(document.querySelector('.interface-feature-pane').textContent.includes('name: string'),false);
 assert.equal(document.querySelector('.interface-feature-pane__detail'),null);
 assert.equal(document.querySelector('.feature-card__title').getAttribute('aria-pressed'),'true');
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
  aspect:'Aspect',path:'Sample ENV.Api.Aspect',markdown:'',
  reading:{featureGroups:[
   {title:'Runtime',features:[{summary:'Keeps reader',descriptionMarkdown:'detail A'},{summary:'Other feature',descriptionMarkdown:'detail B'}]},
   {title:'Interface',features:[]},
  ]},
 };
 const makeSnapshot=()=>({
  version:'Alpha 1.24.000',projectVersionLabel:'Alpha 1.24.000',name:'sample',path:'',errors:[],warnings:[],

  projectDoc:{path:'',markdown:'简介',headText:'简介'},testOwnership:{},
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
