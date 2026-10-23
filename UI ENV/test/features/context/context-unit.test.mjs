import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import {JSDOM} from 'jsdom';
import {useContextController} from '../../../src/Context/useContextController.ts';
test('a late project response cannot overwrite the current project or its document selection',async t=>{
 const dom=new JSDOM('<div id="root"></div>',{url:'http://localhost/'});
 const saved={window:globalThis.window,document:globalThis.document,localStorage:globalThis.localStorage,fetch:globalThis.fetch,act:globalThis.IS_REACT_ACT_ENVIRONMENT};
 globalThis.window=dom.window;globalThis.document=dom.window.document;globalThis.localStorage=dom.window.localStorage;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const inFlightRequests=new Map();globalThis.fetch=url=>new Promise(resolve=>inFlightRequests.set(new URL(url,'http://localhost').searchParams.get('name'),resolve));
 let controller;const projects=[];
 function Probe(){controller=useContextController(projects);return null;}
 const root=createRoot(document.getElementById('root'));
 t.after(async()=>{await act(()=>root.unmount());dom.window.close();globalThis.window=saved.window;globalThis.document=saved.document;globalThis.localStorage=saved.localStorage;globalThis.fetch=saved.fetch;globalThis.IS_REACT_ACT_ENVIRONMENT=saved.act;});
 await act(()=>root.render(React.createElement(Probe)));
 let first,second;await act(()=>{first=controller.requestProjectSnapshot('first');second=controller.requestProjectSnapshot('second');});
 const payload=name=>({version:'Alpha 1.10.000',projectVersionLabel:'Alpha 1.10.000',name,path:'',errors:[],warnings:[],diagnosticsByTarget:{main:{ok:true,errors:[],warnings:[]},demo:{ok:true,errors:[],warnings:[]}},projectDoc:{path:'',markdown:'',headText:''},demoDoc:{path:'',markdown:'',headText:''},environments:[]});
 await act(async()=>{inFlightRequests.get('second')(Response.json(payload('second')));await second;});
 await act(async()=>{inFlightRequests.get('first')(Response.json(payload('first')));await first;});
 assert.equal(controller.selected,'second');assert.equal(controller.project.name,'second');assert.equal(controller.loading,false);
});
