import assert from 'node:assert/strict';
import test from 'node:test';
import React, {act, useState} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createRoot} from 'react-dom/client';
import {JSDOM} from 'jsdom';
import {DocumentWorkbench} from '../../../Frontend/src/WorkspaceLayout/components/DocumentWorkbench.tsx';
import {ResizeDivider} from '../../../Frontend/src/shared/ResizeDivider.tsx';
import {InterfaceFeaturePane} from '../../../Frontend/src/ProjectExplorer/components/InterfaceFeaturePane.tsx';
import {readPersistedLayout,writePersistedLayout} from '../../../Frontend/src/WorkspaceLayout/layoutSettings.ts';
import {findSplitDefinition,WORKBENCH_LAYOUT_TREE} from '../../../Frontend/src/shared/workbenchLayoutTree.ts';
import {WorkspaceLayoutProvider} from '../../../Frontend/src/WorkspaceLayout/workspace/WorkspaceLayout.tsx';
const projectSnapshot={project:{id:'sample',name:'sample',purposeMarkdown:'A sample workbench.',startupInstructionsMarkdown:'npm run dev',projectGraph:{environments:[],externalEnvironments:[],domains:[],interfaces:[],callbackRelations:[],communications:[],domainRelations:[]}},environments:[],rootErrors:[],rootWarnings:[]};;
test('工作台分别呈现源码与问题面板等内容分区',async t=>{
 const dom=new JSDOM('<div id="root"></div>',{url:'http://localhost/'});
 const saved={window:globalThis.window,document:globalThis.document,localStorage:globalThis.localStorage,fetch:globalThis.fetch,Element:globalThis.Element,MutationObserver:globalThis.MutationObserver,ResizeObserver:globalThis.ResizeObserver,getComputedStyle:globalThis.getComputedStyle,requestAnimationFrame:globalThis.requestAnimationFrame,cancelAnimationFrame:globalThis.cancelAnimationFrame,act:globalThis.IS_REACT_ACT_ENVIRONMENT};
 globalThis.window=dom.window;globalThis.document=dom.window.document;globalThis.localStorage=dom.window.localStorage;globalThis.Element=dom.window.Element;globalThis.MutationObserver=dom.window.MutationObserver;globalThis.ResizeObserver=class{observe(){}unobserve(){}disconnect(){}};globalThis.getComputedStyle=dom.window.getComputedStyle.bind(dom.window);globalThis.requestAnimationFrame=callback=>setTimeout(()=>callback(0),0);globalThis.cancelAnimationFrame=clearTimeout;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const root=createRoot(dom.window.document.getElementById('root'));
 t.after(async()=>{await act(()=>root.unmount());dom.window.close();globalThis.window=saved.window;globalThis.document=saved.document;globalThis.localStorage=saved.localStorage;globalThis.fetch=saved.fetch;globalThis.Element=saved.Element;globalThis.MutationObserver=saved.MutationObserver;globalThis.ResizeObserver=saved.ResizeObserver;globalThis.getComputedStyle=saved.getComputedStyle;globalThis.requestAnimationFrame=saved.requestAnimationFrame;globalThis.cancelAnimationFrame=saved.cancelAnimationFrame;globalThis.IS_REACT_ACT_ENVIRONMENT=saved.act;});
 await act(()=>root.render(React.createElement(DocumentWorkbench,{initialProjects:[]})));
 const html=dom.window.document.getElementById('root').innerHTML;
 for(const text of ['Domain 内容','aria-label="项目里程"','aria-label="文档阅读器"','aria-label="项目与文档工作区"'])assert.ok(html.includes(text),`missing current workbench region: ${text}`);
 assert.doesNotMatch(html,/Alpha 1\.1/);
 const document=dom.window.document;
 assert.ok(document.querySelector('.workbench-global-toolbar-row'));
 assert.equal(document.querySelector('.workbench-left > .workbench-toolbar'),null);
 assert.doesNotMatch(html,/STAGES|Annotations|项目检查/);
 assert.equal((html.match(/role="separator"/g)||[]).length,3);
 assert.doesNotMatch(html,/workbench-right-tab-(?:roadmap|reader)|aria-label="右侧工作区"/);
});;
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
 assert.deepEqual(WORKBENCH_LAYOUT_TREE.sizes,[.31,.22,.47]);
 assert.deepEqual(findSplitDefinition('environmentColumn').sizes,[.42,.58]);
 assert.deepEqual(findSplitDefinition('roadmapReaderSections').sizes,[.56,.44]);
 assert.equal(findSplitDefinition('environmentContent'),undefined);
 assert.equal(findSplitDefinition('roadmapReaderSections').axis,'vertical');
 assert.deepEqual(findSplitDefinition('domainFeatureContent').sizes,[.24,.76]);
 assert.deepEqual(findSplitDefinition('domainDataFeature').sizes,[.42,.58]);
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
 writePersistedLayout({splits:{workspaceShell:[.3,.2,.5],roadmapReaderSections:[.7,.3]}});
 const loaded=readPersistedLayout();
 assert.deepEqual(loaded.splits.workspaceShell,[.3,.2,.5]);
 assert.deepEqual(loaded.splits.roadmapReaderSections,[.7,.3]);
 writePersistedLayout({splits:{workspaceShell:[1.5,-1],sourceReader:[Number.NaN,Number.NaN]}});
 const loaded2=readPersistedLayout();
 assert.ok(loaded2.splits.workspaceShell.every(value=>value>0&&value<1));
 assert.ok(Math.abs(loaded2.splits.workspaceShell.reduce((sum,value)=>sum+value,0)-1)<1e-9);
 assert.deepEqual(loaded2.splits.roadmapReaderSections,[.56,.44]);
});

test("里程碑卡片呈现说明和所属任务，任务详情独立渲染", async () => {
  const { MilestoneTaskView, CurrentVersionTaskDetail } = await import("../../../Frontend/src/WorkspaceLayout/components/LaunchPlanTaskView.tsx");
  const { groupMilestoneTasks } = await import("../../../Frontend/src/WorkspaceLayout/workspace/milestoneTasks.ts");
  const milestones = [
    {id:"active", title:"当前里程碑", details:"验证当前行为。", status:"current"},
    {id:"planned", title:"其他里程碑", details:"", status:"planned"},
  ];
  const task = (id, title, status, milestoneIds) => ({ id, title, status, milestoneIds,
    details:"任务记录", acceptanceCriteria:["验收项"], acceptanceEvidence:[], relatedDocuments:[], testTargets:[] });
  const tasks = [
    task("done", "已完成任务", "completed", ["active"]),
    task("fix", "修复中任务", "in_progress", ["active", "planned"]),
    task("separate", "其他计划任务", "planned", ["planned"]),
  ];
  assert.deepEqual(groupMilestoneTasks(milestones, tasks).map(group => group.tasks.map(item => item.id)), [
    ["fix", "done"], ["fix", "separate"],
  ]);
  const tree = { id:"fixture", kind:"project", title:"Fixture", cases:[], children:[], coverageIds:[] };
  const content = renderToStaticMarkup(React.createElement(MilestoneTaskView, {
    tasks, milestones, onSelectTask(){},
  }));
  const dom = new JSDOM(content);
  const browser = dom.window.document.querySelector('[aria-label="里程碑及所属任务"]');
  assert.deepEqual([...browser.querySelector('[role="group"]').querySelectorAll("button span")].map(node => node.textContent), ["当前", "计划", "暂停", "完成"]);
  const group = browser.querySelector("details.project-plan-milestone");
  assert.equal(group.hasAttribute("open"), false);
  assert.match(group.querySelector('[aria-label="里程碑说明"]').textContent, /验证当前行为/u);
  assert.match(group.querySelector('[aria-label="所属任务"]').textContent, /修复中任务.*已完成任务/u);
  assert.doesNotMatch(group.textContent, /其他计划任务|验收项/u);
  const detail = renderToStaticMarkup(React.createElement(CurrentVersionTaskDetail, {
    task: tasks[1], milestones, testTree: tree, hasTestRun:false, projectName:"Fixture", environments:[], domains:[],
    onOpenTests(){}, onOpenDocument(){},
  }));
  assert.match(detail, /任务上下文.*验收项/u);
  assert.match(detail, />关联</u);
  dom.window.close();
});
