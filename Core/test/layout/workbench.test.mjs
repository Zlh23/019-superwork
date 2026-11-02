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
const projectSnapshot={project:{id:'sample',name:'sample',purposeMarkdown:'A sample workbench.',startupInstructionsMarkdown:'npm run dev',projectGraph:{environments:[],externalEnvironments:[],domains:[],interfaces:[],callbackRelations:[],communications:[],domainRelations:[]}},environments:[],rootErrors:[],rootWarnings:[]};
test('工作台分别呈现源码与问题面板等内容分区',async t=>{
 const dom=new JSDOM('<div id="root"></div>',{url:'http://localhost/'});
 const saved={window:globalThis.window,document:globalThis.document,localStorage:globalThis.localStorage,fetch:globalThis.fetch,Element:globalThis.Element,MutationObserver:globalThis.MutationObserver,ResizeObserver:globalThis.ResizeObserver,getComputedStyle:globalThis.getComputedStyle,requestAnimationFrame:globalThis.requestAnimationFrame,cancelAnimationFrame:globalThis.cancelAnimationFrame,act:globalThis.IS_REACT_ACT_ENVIRONMENT};
 globalThis.window=dom.window;globalThis.document=dom.window.document;globalThis.localStorage=dom.window.localStorage;globalThis.Element=dom.window.Element;globalThis.MutationObserver=dom.window.MutationObserver;globalThis.ResizeObserver=class{observe(){}unobserve(){}disconnect(){}};globalThis.getComputedStyle=dom.window.getComputedStyle.bind(dom.window);globalThis.requestAnimationFrame=callback=>setTimeout(()=>callback(0),0);globalThis.cancelAnimationFrame=clearTimeout;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const root=createRoot(dom.window.document.getElementById('root'));
 t.after(async()=>{await act(()=>root.unmount());dom.window.close();globalThis.window=saved.window;globalThis.document=saved.document;globalThis.localStorage=saved.localStorage;globalThis.fetch=saved.fetch;globalThis.Element=saved.Element;globalThis.MutationObserver=saved.MutationObserver;globalThis.ResizeObserver=saved.ResizeObserver;globalThis.getComputedStyle=saved.getComputedStyle;globalThis.requestAnimationFrame=saved.requestAnimationFrame;globalThis.cancelAnimationFrame=saved.cancelAnimationFrame;globalThis.IS_REACT_ACT_ENVIRONMENT=saved.act;});
 await act(()=>root.render(React.createElement(DocumentWorkbench,{initialProjects:[]})));
 const html=dom.window.document.getElementById('root').innerHTML;
 for(const text of ['项目详情与Environment','Domain 内容','aria-label="Interface 与源码"'])assert.ok(html.includes(text));
 assert.doesNotMatch(html,/Alpha 1\.1/);
 const document=dom.window.document;
 assert.ok(document.querySelector('.workbench-source-panel__header'));
 assert.equal(document.querySelector('.workbench-left > .workbench-toolbar'),null);
 assert.doesNotMatch(html,/STAGES|Annotations|项目检查|Agent/);
 assert.equal((html.match(/role="separator"/g)||[]).length,5);
});
test('workbench toolbar does not expose a page refresh control',async t=>{
 const virtualConsole=new VirtualConsole();
 virtualConsole.on('jsdomError',()=>{});
 const dom=new JSDOM('<div id="root"></div>',{url:'http://localhost/?project=sample',virtualConsole});
 const saved={window:globalThis.window,document:globalThis.document,localStorage:globalThis.localStorage,fetch:globalThis.fetch,EventSource:globalThis.EventSource,Element:globalThis.Element,HTMLElement:globalThis.HTMLElement,MutationObserver:globalThis.MutationObserver,ResizeObserver:globalThis.ResizeObserver,getComputedStyle:globalThis.getComputedStyle,requestAnimationFrame:globalThis.requestAnimationFrame,cancelAnimationFrame:globalThis.cancelAnimationFrame,act:globalThis.IS_REACT_ACT_ENVIRONMENT};
 globalThis.window=dom.window;globalThis.document=dom.window.document;globalThis.localStorage=dom.window.localStorage;globalThis.Element=dom.window.Element;globalThis.HTMLElement=dom.window.HTMLElement;globalThis.MutationObserver=dom.window.MutationObserver;globalThis.ResizeObserver=class{observe(){}unobserve(){}disconnect(){}};globalThis.getComputedStyle=dom.window.getComputedStyle.bind(dom.window);globalThis.requestAnimationFrame=callback=>setTimeout(()=>callback(0),0);globalThis.cancelAnimationFrame=clearTimeout;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const snapshot=projectSnapshot;
 globalThis.fetch=async input=>{
  const url=new URL(String(input),'http://localhost/');
  if(url.pathname==='/api/projects')return Response.json({projects:[{id:'sample',name:'sample'},{id:'020',name:'020'}]});
  if(url.pathname==='/api/project')return Response.json(snapshot);
  if(url.pathname==='/api/roadmap' && url.searchParams.has('versions'))return Response.json({repository:'Zlh23/019-superwork',versions:[]});
  if(url.pathname==='/api/roadmap')return Response.json({document:{schemaVersion:6,roadmap:{milestones:[]},launchPlans:{current:{summary:'暂无计划',overview:'',milestoneIds:[],tasks:[]}}}});
  if(url.pathname==='/api/test-runs')return Response.json({runs:[]});
  if(url.pathname==='/api/test-runs/current')return Response.json({projectKey:'sample',observedAt:'2026-11-02T00:00:00.000Z',sourceRevision:'a'.repeat(64),state:'untested',summary:{total:0,passed:0,failed:0,untested:0},cases:[]});
  return Response.json({});
 };
 const root=createRoot(dom.window.document.getElementById('root'));
 const flush=()=>new Promise(resolve=>setTimeout(resolve,0));
 t.after(async()=>{await act(()=>root.unmount());dom.window.close();globalThis.window=saved.window;globalThis.document=saved.document;globalThis.localStorage=saved.localStorage;globalThis.fetch=saved.fetch;globalThis.Element=saved.Element;globalThis.HTMLElement=saved.HTMLElement;globalThis.MutationObserver=saved.MutationObserver;globalThis.ResizeObserver=saved.ResizeObserver;globalThis.getComputedStyle=saved.getComputedStyle;globalThis.requestAnimationFrame=saved.requestAnimationFrame;globalThis.cancelAnimationFrame=saved.cancelAnimationFrame;globalThis.IS_REACT_ACT_ENVIRONMENT=saved.act;});
 await act(async()=>{root.render(React.createElement(DocumentWorkbench,{initialProjects:[{id:'sample',name:'sample'}]}));await flush();});
 await act(async()=>{await flush();});
 assert.equal(dom.window.document.querySelector('.workbench-refresh'),null);
 const toolbarProject=dom.window.document.querySelector('.workbench-task-toolbar');
 assert.deepEqual([...toolbarProject.children].map(element=>element.className),['project-dock-inline','workbench-problems-disclosure']);
 assert.doesNotMatch(fs.readFileSync(new URL('../../src/WorkspaceLayout/components/DocumentWorkbench.tsx',import.meta.url),'utf8'),/window\.location\.reload\(\)/);
});
test('project stream reconnect automatically retries a failed project snapshot',async t=>{
 const dom=new JSDOM('<div id="root"></div>',{url:'http://localhost/?project=sample'});
 const saved={window:globalThis.window,document:globalThis.document,localStorage:globalThis.localStorage,fetch:globalThis.fetch,EventSource:globalThis.EventSource,Element:globalThis.Element,HTMLElement:globalThis.HTMLElement,MutationObserver:globalThis.MutationObserver,ResizeObserver:globalThis.ResizeObserver,getComputedStyle:globalThis.getComputedStyle,requestAnimationFrame:globalThis.requestAnimationFrame,cancelAnimationFrame:globalThis.cancelAnimationFrame,act:globalThis.IS_REACT_ACT_ENVIRONMENT};
 globalThis.window=dom.window;globalThis.document=dom.window.document;globalThis.localStorage=dom.window.localStorage;globalThis.Element=dom.window.Element;globalThis.HTMLElement=dom.window.HTMLElement;globalThis.MutationObserver=dom.window.MutationObserver;globalThis.ResizeObserver=class{observe(){}unobserve(){}disconnect(){}};globalThis.getComputedStyle=dom.window.getComputedStyle.bind(dom.window);globalThis.requestAnimationFrame=callback=>setTimeout(()=>callback(0),0);globalThis.cancelAnimationFrame=clearTimeout;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 let projectRequests=0,projectListRequests=0;
 const snapshot=projectSnapshot;
 globalThis.fetch=async input=>{
  const url=new URL(String(input),'http://localhost/');
  if(url.pathname==='/api/projects'){projectListRequests+=1;return Response.json({projects:[{id:'sample',name:'sample'}]});}
  if(url.pathname==='/api/project'){
   projectRequests+=1;
   if(projectRequests===1)return Response.json({error:'本地项目数据服务暂不可用'},{status:503});
   return Response.json(snapshot);
  }
  if(url.pathname==='/api/roadmap' && url.searchParams.has('versions'))return Response.json({repository:'Zlh23/019-superwork',versions:[]});
  if(url.pathname==='/api/roadmap')return Response.json({document:{schemaVersion:6,roadmap:{milestones:[]},launchPlans:{current:{summary:'暂无计划',overview:'',milestoneIds:[],tasks:[]}}}});
  if(url.pathname==='/api/test-runs')return Response.json({runs:[]});
  if(url.pathname==='/api/test-runs/current')return Response.json({projectKey:'sample',observedAt:'2026-11-02T00:00:00.000Z',sourceRevision:'a'.repeat(64),state:'untested',summary:{total:0,passed:0,failed:0,untested:0},cases:[]});
  return Response.json({});
 };
 const root=createRoot(dom.window.document.getElementById('root'));
 const flush=()=>new Promise(resolve=>setTimeout(resolve,0));
 const eventSources=[];
 globalThis.EventSource=class{constructor(url){this.url=url;this.listeners=new Map();eventSources.push(this);}addEventListener(type,listener){this.listeners.set(type,listener);}close(){}emit(type,value){this.listeners.get(type)?.({data:JSON.stringify(value)});}};
 t.after(async()=>{await act(()=>root.unmount());dom.window.close();globalThis.window=saved.window;globalThis.document=saved.document;globalThis.localStorage=saved.localStorage;globalThis.fetch=saved.fetch;globalThis.EventSource=saved.EventSource;globalThis.Element=saved.Element;globalThis.HTMLElement=saved.HTMLElement;globalThis.MutationObserver=saved.MutationObserver;globalThis.ResizeObserver=saved.ResizeObserver;globalThis.getComputedStyle=saved.getComputedStyle;globalThis.requestAnimationFrame=saved.requestAnimationFrame;globalThis.cancelAnimationFrame=saved.cancelAnimationFrame;globalThis.IS_REACT_ACT_ENVIRONMENT=saved.act;});
 await act(async()=>{root.render(React.createElement(DocumentWorkbench,{initialProjects:[{id:'sample',name:'sample'}]}));await flush();await flush();});
 assert.match(dom.window.document.querySelector('.workbench-error')?.textContent||'',/自动重试/);
 assert.equal(dom.window.document.querySelector('.workbench-project-retry'),null);
 const projectStream=eventSources.find(source=>source.url.includes('name=sample'));
 assert.ok(projectStream);
 await act(async()=>{projectStream.emit('snapshot',{type:'snapshot',project:'sample'});projectStream.emit('snapshot',{type:'snapshot',project:'sample'});await new Promise(resolve=>setTimeout(resolve,150));await flush();});
 assert.equal(projectListRequests,1);
 assert.equal(projectRequests,2);
 assert.equal(dom.window.document.querySelector('.workbench-error'),null);
});
test('layout split defaults are defined by the shared workbench tree',()=>{
 assert.deepEqual(WORKBENCH_LAYOUT_TREE.sizes,[.22,.78]);
 assert.deepEqual(findSplitDefinition('mainWorkbench').sizes,[.324,.676]);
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
  entities:[{id:'read-project',title:'读取项目',subtitle:'GET /api/project',descriptionMarkdown:'读取项目。\n\n### 输入\n- name: string\n\n### 输出\nProjectSnapshot',scope:'internal'}],
  openFeatures:['read-project'],
 })));
 const document=new JSDOM(`<main>${html}</main>`).window.document;
 assert.equal(document.querySelectorAll('.interface-feature-pane .feature-card').length,1);
 assert.ok(document.querySelector('.interface-feature-pane').textContent.includes('读取项目'));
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
 writePersistedLayout({splits:{workspaceShell:[.6,.4],readerComposition:[.7,.3]}});
 const loaded=readPersistedLayout();
 assert.deepEqual(loaded.splits.workspaceShell,[.6,.4]);
 assert.deepEqual(loaded.splits.readerComposition,[.7,.3]);
 writePersistedLayout({splits:{workspaceShell:[1.5,-1],sourceReader:[Number.NaN,Number.NaN]}});
 const loaded2=readPersistedLayout();
 assert.ok(loaded2.splits.workspaceShell.every(value=>value>0&&value<1));
 assert.ok(Math.abs(loaded2.splits.workspaceShell.reduce((sum,value)=>sum+value,0)-1)<1e-9);
 assert.deepEqual(loaded2.splits.readerComposition,[.28,.72]);
});
