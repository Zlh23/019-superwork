import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import React, {act, useState} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createRoot} from 'react-dom/client';
import {JSDOM,VirtualConsole} from 'jsdom';
import {DocumentWorkbench} from '../../../Frontend/src/WorkspaceLayout/components/DocumentWorkbench.tsx';
import {mergeAgentTurns} from '../../../Frontend/src/WorkspaceLayout/components/ProjectAgentPanel.tsx';
import {ResizeDivider} from '../../../Frontend/src/shared/ResizeDivider.tsx';
import {InterfaceFeaturePane} from '../../../Frontend/src/ProjectExplorer/components/InterfaceFeaturePane.tsx';
import {readPersistedLayout,writePersistedLayout} from '../../../Frontend/src/WorkspaceLayout/layoutSettings.ts';
import {findSplitDefinition,WORKBENCH_LAYOUT_TREE} from '../../../Frontend/src/WorkspaceLayout/workspace/workbenchLayoutTree.ts';
import {WorkspaceLayoutProvider} from '../../../Frontend/src/WorkspaceLayout/workspace/WorkspaceLayout.tsx';
const projectSnapshot={project:{id:'sample',name:'sample',purposeMarkdown:'A sample workbench.',startupInstructionsMarkdown:'npm run dev',projectGraph:{environments:[],externalEnvironments:[],domains:[],interfaces:[],callbackRelations:[],communications:[],domainRelations:[]}},environments:[],rootErrors:[],rootWarnings:[]};
test('Agent turn merge deduplicates repeated snapshots and keeps the latest turn revision',()=>{
 const id='01a1b2f9-acec-7310-aa3d-9d53ab942f28';
 const initial={id,timestamp:1800000000,status:'inProgress',userMessages:[{id:'user-1',text:'处理任务'}],workItems:[],finalAnswer:'旧内容'};
 const latest={...initial,status:'completed',finalAnswer:'最新答复'};
 const model=mergeAgentTurns([initial],[latest,latest]);
 assert.equal(model.length,1);
 assert.deepEqual(model.map(turn=>turn.id),[id]);
 assert.equal(model[0].status,'completed');
 assert.equal(model[0].finalAnswer,'最新答复');
});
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
 assert.doesNotMatch(html,/STAGES|Annotations|项目检查/);
 assert.equal((html.match(/role="separator"/g)||[]).length,5);
});
test('workbench toolbar does not expose a page refresh control',async t=>{
 const virtualConsole=new VirtualConsole();
 virtualConsole.on('jsdomError',()=>{});
 const dom=new JSDOM('<div id="root"></div>',{url:'http://localhost/?project=sample',virtualConsole});
 const saved={window:globalThis.window,document:globalThis.document,localStorage:globalThis.localStorage,fetch:globalThis.fetch,EventSource:globalThis.EventSource,Element:globalThis.Element,HTMLElement:globalThis.HTMLElement,MutationObserver:globalThis.MutationObserver,ResizeObserver:globalThis.ResizeObserver,getComputedStyle:globalThis.getComputedStyle,requestAnimationFrame:globalThis.requestAnimationFrame,cancelAnimationFrame:globalThis.cancelAnimationFrame,act:globalThis.IS_REACT_ACT_ENVIRONMENT};
 globalThis.window=dom.window;globalThis.document=dom.window.document;globalThis.localStorage=dom.window.localStorage;globalThis.Element=dom.window.Element;globalThis.HTMLElement=dom.window.HTMLElement;globalThis.MutationObserver=dom.window.MutationObserver;globalThis.ResizeObserver=class{observe(){}unobserve(){}disconnect(){}};globalThis.getComputedStyle=dom.window.getComputedStyle.bind(dom.window);globalThis.requestAnimationFrame=callback=>setTimeout(()=>callback(0),0);globalThis.cancelAnimationFrame=clearTimeout;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const snapshot=projectSnapshot;
 let agentSnapshotRequests=0;
 globalThis.fetch=async input=>{
  const url=new URL(String(input),'http://localhost/');
  if(url.pathname==='/api/projects')return Response.json({projects:[{id:'sample',name:'sample'},{id:'020',name:'020'}]});
  if(url.pathname==='/api/project')return Response.json(snapshot);
  if(url.pathname==='/api/roadmap' && url.searchParams.has('versions'))return Response.json({repository:'Zlh23/019-superwork',versions:[]});
  if(url.pathname==='/api/roadmap')return Response.json({document:{schemaVersion:6,roadmap:{milestones:[{id:'milestone-one',title:'Milestone one',details:'',status:'in_progress'}]},launchPlans:{current:{summary:'暂无计划',overview:'',milestoneIds:['milestone-one'],tasks:[{id:'task-one',title:'Plan task one',details:'Task one details',milestoneIds:['milestone-one'],acceptanceCriteria:['Task one is complete'],status:'planned',relatedDocuments:[],testTargets:[],acceptanceEvidence:[]},{id:'task-two',title:'Plan task two',details:'Task two details',milestoneIds:['milestone-one'],acceptanceCriteria:['Task two is complete'],status:'planned',relatedDocuments:[],testTargets:[],acceptanceEvidence:[]}]}}}});
  if(url.pathname==='/api/project/agent' && url.searchParams.get('settings')==='1')return Response.json({models:[{model:'dynamic-model',displayName:'Dynamic Model',description:'实时发现的模型简介',reasoningEfforts:[{effort:'low',description:'轻量推理'},{effort:'high',description:'深入推理'}],defaultReasoningEffort:'high',isDefault:true}],configuration:{model:'dynamic-model',reasoningEffort:'high'},isSaved:true});
  if(url.pathname==='/api/project/agent'){agentSnapshotRequests+=1;return Response.json({turns:[]});}
  if(url.pathname==='/api/test-runs')return Response.json({runs:[]});
  if(url.pathname==='/api/test-runs/current')return Response.json({projectKey:'sample',observedAt:'2026-11-02T00:00:00.000Z',sourceRevision:'a'.repeat(64),state:'untested',summary:{total:0,passed:0,failed:0,untested:0},cases:[]});
  return Response.json({});
 };
 const agentStreams=[];
 globalThis.EventSource=class{constructor(url){this.url=url;this.listeners=new Map();this.closed=false;agentStreams.push(this);}addEventListener(type,listener){this.listeners.set(type,listener);}close(){this.closed=true;}emit(value){this.onmessage?.({data:JSON.stringify(value)});this.listeners.get(value.type)?.({data:JSON.stringify(value)});}};
 const root=createRoot(dom.window.document.getElementById('root'));
 const flush=()=>new Promise(resolve=>setTimeout(resolve,0));
 t.after(async()=>{await act(()=>root.unmount());dom.window.close();globalThis.window=saved.window;globalThis.document=saved.document;globalThis.localStorage=saved.localStorage;globalThis.fetch=saved.fetch;globalThis.EventSource=saved.EventSource;globalThis.Element=saved.Element;globalThis.HTMLElement=saved.HTMLElement;globalThis.MutationObserver=saved.MutationObserver;globalThis.ResizeObserver=saved.ResizeObserver;globalThis.getComputedStyle=saved.getComputedStyle;globalThis.requestAnimationFrame=saved.requestAnimationFrame;globalThis.cancelAnimationFrame=saved.cancelAnimationFrame;globalThis.IS_REACT_ACT_ENVIRONMENT=saved.act;});
 await act(async()=>{root.render(React.createElement(DocumentWorkbench,{initialProjects:[{id:'sample',name:'sample'}]}));await flush();});
 await act(async()=>{await flush();});
 assert.equal(dom.window.document.querySelector('.workbench-refresh'),null);
 const toolbarProject=dom.window.document.querySelector('.workbench-task-toolbar');
 assert.deepEqual([...toolbarProject.children].map(element=>element.className),['project-dock-inline','workbench-problems-disclosure','project-agent-trigger']);
 const agentButton=toolbarProject.querySelector('.project-agent-trigger');
 await act(async()=>{agentButton.click();await flush();await flush();});
 const settingsWindow=dom.window.document.querySelector('.project-agent-settings-window');
 assert.ok(settingsWindow,'顶部 Agent 按钮打开独立配置窗口');
 assert.match(settingsWindow.textContent,/Dynamic Model/);
 assert.match(settingsWindow.textContent,/实时发现的模型简介/);
 assert.equal(dom.window.document.querySelector('.project-plan-page-tabs'),null,'没有任务列表之外的项目级 Agent 对话页');
 await act(async()=>{settingsWindow.querySelector('button[aria-label="关闭 Agent 配置"]').click();await flush();});
 assert.equal(agentStreams.filter(source=>source.url.includes('/api/project/agent')).length,0,'任务 Agent 页签关闭时不创建会话流');
 const taskBrowser=dom.window.document.querySelector('.project-plan-task-browser');
 assert.ok(taskBrowser,'Launch Plan uses a dedicated left task browser');
 assert.deepEqual([...taskBrowser.querySelectorAll('[role="tab"]')].map(tab=>tab.textContent),['未完成2','已完成0']);
 const taskChoices=[...taskBrowser.querySelectorAll('.project-plan-task-browser__item')];
 assert.equal(taskChoices.length,2);
 assert.equal(taskChoices[0].getAttribute('aria-pressed'),'true','首个未完成任务默认选中');
 await act(async()=>{taskChoices[0].click();await flush();});
 const taskDetail=dom.window.document.querySelector('.project-plan-task-detail');
 assert.ok(taskDetail,'Selecting a task displays its contents in the right pane');
 assert.deepEqual([...taskDetail.querySelectorAll('[role="tab"]')].map(tab=>tab.textContent),['简介','Agent','关联']);
 assert.match(taskDetail.textContent,/Task one details/);
 assert.match(taskDetail.textContent,/Task one is complete/);
 await act(async()=>{taskDetail.querySelector('[role="tab"]:nth-child(2)').click();await flush();});
 const agentStream=agentStreams.find(source=>source.url.includes('events=1'));
 assert.ok(agentStream,'Agent conversation uses its SSE event stream');
 assert.match(agentStream.url,/taskId=task-one/);
 const conversation=taskDetail.querySelector('.project-agent-conversation');
 assert.ok(conversation);
 let contentHeight=1200;
 Object.defineProperties(conversation,{scrollHeight:{configurable:true,get:()=>contentHeight},clientHeight:{configurable:true,value:300}});
 const snapshotTurns=[
  {id:'01a1b2f9-acec-7310-aa3d-9d53ab942f28',timestamp:1800000000,status:'completed',userMessages:[{id:'user-1',text:'完成项目维护'}],workItems:[{id:'work-1',text:'读取当前项目计划',status:'completed'}],finalAnswer:'已完成维护。'},
  {id:'running-turn',timestamp:1800000001,status:'inProgress',statusText:'正在执行项目任务',userMessages:[{id:'user-2',text:'正在进行第二项工作'}],workItems:[{id:'work-2',text:'正在调用项目工具',status:'running'}],finalAnswer:''},
  {id:'01a1b2f9-acec-7310-aa3d-9d53ab942f28',timestamp:1800000000,status:'inProgress',statusText:'正在恢复后继续',userMessages:[{id:'user-1-latest',text:'完成项目维护'}],workItems:[{id:'work-1',text:'读取并更新当前项目计划',status:'running'}],finalAnswer:'已完成维护并提交最新答复。'},
 ];
 const originalConsoleError=console.error;
 const reactWarnings=[];
 console.error=(...args)=>{reactWarnings.push(args.join(' '));originalConsoleError(...args);};
 try { await act(async()=>{agentStream.emit({type:'snapshot',conversation:{turns:snapshotTurns}});await flush();}); }
 finally { console.error=originalConsoleError; }
 assert.equal(reactWarnings.some(message=>/same key|duplicate key/i.test(message)),false,'重复历史 ID 不产生 React key warning');
 assert.equal(conversation.scrollTop,900,'首次加载定位到对话底部');
 conversation.scrollTop=400;
 conversation.dispatchEvent(new dom.window.Event('scroll',{bubbles:true}));
 contentHeight=1300;
 await act(async()=>{agentStream.emit({type:'workItem',item:{id:'work-2',text:'更新中的项目工具摘要',status:'running'}});await flush();});
 assert.equal(conversation.scrollTop,400,'用户上滑阅读时新工作项不能改变对话流位置');
 conversation.scrollTop=contentHeight-conversation.clientHeight;
 conversation.dispatchEvent(new dom.window.Event('scroll',{bubbles:true}));
 contentHeight=1400;
 await act(async()=>{agentStream.emit({type:'workItem',item:{id:'work-2',text:'更新后的项目工具摘要',status:'running'}});await flush();});
 assert.equal(conversation.scrollTop,contentHeight-conversation.clientHeight,'用户在底部时新内容到来后继续跟随最新行');
 assert.equal(dom.window.document.querySelector('.project-agent-page'),null);
 assert.equal(conversation.textContent.includes('项目专属对话'),false);
 assert.equal(conversation.textContent.includes('只读'),false);
 assert.equal(conversation.querySelectorAll('.project-agent-turn').length,2);
 assert.equal(conversation.querySelectorAll('[data-message-id="01a1b2f9-acec-7310-aa3d-9d53ab942f28:agent"]').length,1);
 assert.match(conversation.textContent,/已完成维护并提交最新答复/,'重复 ID 的最新答复内容被渲染');
 await act(async()=>{agentStream.emit({type:'turn',turn:{...snapshotTurns[2],status:'inProgress',statusText:'正在恢复后继续',finalAnswer:'连续更新后的答复'}});await flush();});
 assert.equal(conversation.querySelectorAll('[data-message-id="01a1b2f9-acec-7310-aa3d-9d53ab942f28:agent"]').length,1);
 assert.match(conversation.textContent,/连续更新后的答复/);
 assert.equal(conversation.querySelector('[data-turn-status="inProgress"] .project-agent-status')?.textContent,'正在恢复后继续');
 await act(async()=>{agentStream.emit({type:'done',turnId:'01a1b2f9-acec-7310-aa3d-9d53ab942f28',reply:'完成事件确认的最终答复'});await flush();});
 assert.equal(conversation.querySelectorAll('[data-message-id="01a1b2f9-acec-7310-aa3d-9d53ab942f28:agent"]').length,1,'完成事件更新也保持稳定 ID 唯一');
 assert.match(conversation.textContent,/完成事件确认的最终答复/);
 assert.equal(conversation.querySelector('[data-message-id="01a1b2f9-acec-7310-aa3d-9d53ab942f28:agent"]')?.closest('.project-agent-turn')?.getAttribute('data-turn-status'),'completed');
 const messageCards=[...conversation.querySelectorAll('.project-agent-message')];
 assert.ok(messageCards.length>=3);
 assert.ok(!messageCards[0].querySelector('.project-agent-card__body').classList.contains('is-expanded'),'对话消息默认收起');
 const latestAgentCard=messageCards.at(-1);
 await act(async()=>{latestAgentCard.querySelector('.project-agent-card-toggle').click();await flush();});
 const expandedBody=latestAgentCard.querySelector('.project-agent-card__body.is-expanded');
 assert.ok(expandedBody,'消息内容可在卡片内展开');
 const workProcessToggle=latestAgentCard.querySelector('.project-agent-work__toggle');
 assert.equal(workProcessToggle.getAttribute('aria-expanded'),'false','每轮工作过程默认收起');
 await act(async()=>{workProcessToggle.click();await flush();});
 assert.equal(workProcessToggle.getAttribute('aria-expanded'),'true','工作过程可在对应回复卡片内展开');
 let expandedBodyHeight=1200;
 Object.defineProperties(expandedBody,{scrollHeight:{configurable:true,get:()=>expandedBodyHeight},clientHeight:{configurable:true,value:300}});
 const innerScrollEvent=()=>expandedBody.dispatchEvent(new dom.window.Event('scroll',{bubbles:true}));
 const outerScrollAtExpansion=conversation.scrollTop;
 expandedBody.scrollTop=120;innerScrollEvent();
 for(let index=0;index<8;index++){
  expandedBodyHeight+=20;
  await act(async()=>{agentStream.emit({type:'workDelta',itemId:'work-2',text:`增量${index}`});await flush();});
  assert.equal(expandedBody.scrollTop,120,'用户在展开卡片内阅读时连续 SSE 增量不能改变卡片 scrollTop');
  assert.equal(conversation.scrollTop,outerScrollAtExpansion,'展开时外层对话流不接管滚动位置');
 }
 expandedBody.scrollTop=expandedBodyHeight-expandedBody.clientHeight-10;innerScrollEvent();
 for(let index=0;index<4;index++){
  expandedBodyHeight+=25;
  await act(async()=>{agentStream.emit({type:'workDelta',itemId:'work-2',text:`底部${index}`});await flush();});
  assert.equal(expandedBody.scrollTop,expandedBodyHeight-expandedBody.clientHeight,'展开卡片内接近底部时增量后继续跟随到底部');
  assert.equal(conversation.scrollTop,outerScrollAtExpansion,'卡片内跟随更新时外层滚动位置不变');
 }
 const stylesheet=fs.readFileSync(new URL('../../../Frontend/src/WorkspaceLayout/layout.css',import.meta.url),'utf8');
 assert.match(stylesheet,/\.project-agent-message\s*\{[^}]*width:\s*100%/s,'用户和 Agent 消息使用整列宽度，避免右对齐 shrink-to-fit');
 assert.doesNotMatch(stylesheet,/\.project-agent-user-message\s*\{[^}]*align-self:\s*flex-end/s);
 assert.match(stylesheet,/\.project-plan-launch__tab-content\s*\{[^}]*grid-template-columns:/s,'Plan uses a fixed two-column task layout');
 assert.match(stylesheet,/\.project-plan-task-detail-content\[role="tabpanel"\]\s*\{[^}]*flex:\s*1 1 auto[^}]*overflow:\s*hidden/s,'All task tabs share the same bounded detail viewport');
 assert.match(stylesheet,/\.project-plan-task-detail-panel\s*\{[^}]*overflow-y:\s*auto/s,'Task details scroll inside the shared right pane');
 assert.match(stylesheet,/\.project-agent-conversation:has\(\.project-agent-message--expanded\)\s*\{[^}]*overflow-y:\s*hidden/s,'展开消息后由卡片正文承担滚动，避免外层对话流同时滚动');
 assert.equal(dom.window.document.querySelector('.workbench-root')?.classList.contains('workbench-root--project-agent-open'),false,'Agent 对话页不改变工作台分栏');
 assert.equal(dom.window.document.querySelector('.workbench-split--project-agent-open'),null);
 assert.equal(dom.window.document.querySelectorAll('.project-agent-turn').length,2);
 assert.equal(dom.window.document.querySelector('.project-agent-page'),null);
 assert.equal(taskDetail.querySelector('.project-agent-conversation').textContent.includes('项目专属对话'),false);
 await act(async()=>{taskChoices[1].click();await flush();});
 const secondTaskDetail=dom.window.document.querySelector('.project-plan-task-detail');
 assert.match(secondTaskDetail.textContent,/Task two details/);
 await act(async()=>{secondTaskDetail.querySelector('[role="tab"]:nth-child(2)').click();await flush();});
 assert.equal(agentStreams.filter(source=>source.url.includes('/api/project/agent')).length,2,'切换任务后按需打开新的 Agent 实时流');
 assert.equal(agentStreams.find(source=>source.url.includes('taskId=task-one'))?.closed,true,'切换任务时关闭前一个任务的实时流');
 assert.equal(agentStreams.find(source=>source.url.includes('taskId=task-two'))?.closed,false,'当前任务使用自己的实时流');
 assert.equal(dom.window.document.querySelectorAll('.project-agent-conversation').length,1,'任务切换只显示当前任务的对话面板');
 assert.equal(agentSnapshotRequests,0,'对话不轮询 Agent 快照');
 await act(async()=>{secondTaskDetail.querySelector('[role="tab"]:nth-child(3)').click();await flush();});
 assert.match(secondTaskDetail.textContent,/关联里程/);
 assert.doesNotMatch(fs.readFileSync(new URL('../../../Frontend/src/WorkspaceLayout/components/DocumentWorkbench.tsx',import.meta.url),'utf8'),/window\.location\.reload\(\)/);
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
