import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {buildSourceTree,SourceTree,SourceChangeList} from '../../../src/Documents/components/SourceTree.tsx';

test('source tree distinguishes pending from a real zero-line file and keeps declared identity',()=>{
 const files=['UI ENV/src/Example/future.ts','UI ENV/src/Example/empty.ts'];
 const claims=[{path:files[0],status:'pending',kind:'file',lineCount:null},{path:files[1],status:'existing',kind:'file',lineCount:0}];
 const node=buildSourceTree(files,new Map([[files[1],0]]),claims);
 const html=renderToStaticMarkup(React.createElement(SourceTree,{node,maxLines:0}));
 assert.match(html,/data-source-status="pending"/);
 assert.match(html,/source-file-pending/);
 assert.match(html,/future.ts/);
 assert.match(html,/empty.ts/);
 assert.match(html,/0 行/);
 assert.equal(node.totalLines,0);
});
test('all requested actions and execution states render read-only labels, move destinations and parse errors',()=>{
 const changes=['keep','create','modify','deprecate','delete','move'].map((action,index)=>({id:String(index),action,status:'pending',path:'UI ENV/src/Example/old.ts',reason:'规划',...(action==='move'?{target:'UI ENV/src/Other/new.ts',targetDesign:'_docs/_UI-ENV/Other/new.md'}:{})}));
 const html=renderToStaticMarkup(React.createElement(SourceChangeList,{changes,errors:['坏 YAML']}));
 for(const label of ['保留','新增','修改','不再采用 / 拟弃用','待删除','待移动','pending','Other/new.ts','目标设计','坏 YAML'])assert.ok(html.includes(label),label);
 assert.match(html,/role="alert"/);
 assert.doesNotMatch(html,/<button/);
});
