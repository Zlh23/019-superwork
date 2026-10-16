import assert from 'node:assert/strict';
import test from 'node:test';
import React, {act, useState} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createRoot} from 'react-dom/client';
import {JSDOM} from 'jsdom';
import {DocumentWorkbench,WorkbenchDivider} from '../../src/Layout/components/DocumentWorkbench.tsx';
import {clampMainSplit,clampDocumentSplit,splitRatioFromDividerCenter,readPersistedLayout,writePersistedLayout} from '../../src/Layout/layoutSettings.ts';
test('workbench keeps project selection in the Environment toolbar without a hardcoded project version',()=>{
 const html=renderToStaticMarkup(React.createElement(DocumentWorkbench,{initialProjects:[]}));
 for(const text of ['Environment 和 Domain 内容','Aspect 内容','aria-label="接口"'])assert.ok(html.includes(text));
 assert.doesNotMatch(html,/Alpha 1\.1/);
 assert.match(html,/<section class="workbench-card workbench-left"[^>]*aria-label="Environment 和 Domain 内容"><header class="workbench-toolbar" aria-label="Environment 项目工具栏">/);
 assert.doesNotMatch(html,/<div class="workbench-root"><header class="workbench-toolbar"/);
 assert.doesNotMatch(html,/STAGES|CONTROL|Annotations|项目检查|StageMap|Agent/);
 assert.equal((html.match(/role="separator"/g)||[]).length,2);
});
test('remaining divider ratios clamp finite values and retain the center-based drag formula',()=>{
 assert.equal(clampMainSplit(1),.85);assert.equal(clampDocumentSplit(-1),.25);assert.equal(clampMainSplit(NaN),.72);
 assert.equal(splitRatioFromDividerCenter(500,1000),.5);
});

test('workbench separators keep keyboard controls and accessible bounds',async t=>{
 const dom=new JSDOM('<div id="root"></div>',{url:'http://localhost/'});
 const saved={window:globalThis.window,document:globalThis.document,act:globalThis.IS_REACT_ACT_ENVIRONMENT};
 globalThis.window=dom.window;globalThis.document=dom.window.document;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const root=createRoot(dom.window.document.getElementById('root'));
 t.after(async()=>{await act(()=>root.unmount());dom.window.close();globalThis.window=saved.window;globalThis.document=saved.document;globalThis.IS_REACT_ACT_ENVIRONMENT=saved.act;});
 let value=.5;
 function Probe(){
  const [current,setCurrent]=useState(value);
  value=current;
  return React.createElement(WorkbenchDivider,{className:'split',orientation:'vertical',label:'结构与接口',min:.45,max:.85,value:current,onValueChange:setCurrent,onPointerDown:()=>{},onPointerMove:()=>{},onPointerUp:()=>{},onPointerCancel:()=>{}});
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

test('saved workbench ratios restore with the configured limits',t=>{
 const dom=new JSDOM('',{url:'http://localhost/'});
 const saved=globalThis.localStorage;
 globalThis.localStorage=dom.window.localStorage;
 t.after(()=>{dom.window.close();globalThis.localStorage=saved;});
 writePersistedLayout({mainSplit:.99,documentSplit:.1,envSplit:.4});
 assert.deepEqual(readPersistedLayout(),{mainSplit:.85,documentSplit:.25,envSplit:.4});
});
