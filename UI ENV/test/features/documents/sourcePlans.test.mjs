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

test('directories sort by descendant lines descending, stable name tie-break',()=>{
 const files=['a/big/x.ts','a/big/y.ts','b/small.ts','c/medium.ts'];
 const lineCounts=new Map([['a/big/x.ts',100],['a/big/y.ts',50],['b/small.ts',10],['c/medium.ts',50]]);
 const node=buildSourceTree(files,lineCounts);
 const dirNames=node.directories.map(d=>d.name);
 assert.deepEqual(dirNames,['a','c','b'],'directories should be sorted by total lines descending');
});

test('files sort by own line count descending, stable name tie-break',()=>{
 const files=['dir/z.ts','dir/a.ts','dir/m.ts'];
 const lineCounts=new Map([['dir/z.ts',10],['dir/a.ts',100],['dir/m.ts',50]]);
 const node=buildSourceTree(files,lineCounts);
 const dir=node.directories.find(d=>d.name==='dir');
 const fileNames=dir.files.map(f=>f.name);
 assert.deepEqual(fileNames,['a.ts','m.ts','z.ts'],'files should be sorted by line count descending');
});

test('pending files sort below existing files regardless of name',()=>{
 const files=['dir/a.ts','dir/z.ts','dir/pending.ts'];
 const claims=[{path:'dir/a.ts',status:'existing',kind:'file',lineCount:10},{path:'dir/z.ts',status:'existing',kind:'file',lineCount:5},{path:'dir/pending.ts',status:'pending',kind:'file',lineCount:null}];
 const lineCounts=new Map([['dir/a.ts',10],['dir/z.ts',5]]);
 const node=buildSourceTree(files,lineCounts,claims);
 const dir=node.directories.find(d=>d.name==='dir');
 const fileNames=dir.files.map(f=>f.name);
 assert.deepEqual(fileNames,['a.ts','z.ts','pending.ts'],'pending files should sort last');
});

test('single-child directory chain compresses when no files at intermediate levels',()=>{
 const files=['a/b/c/d/file.ts'];
 const lineCounts=new Map([['a/b/c/d/file.ts',42]]);
 const node=buildSourceTree(files,lineCounts);
 const html=renderToStaticMarkup(React.createElement(SourceTree,{node,maxLines:42}));
 assert.match(html,/a\/b\/c\/d/,'deep single-child chain should compress into one summary');
 assert.match(html,/file.ts/);
});

test('no compression when intermediate directory contains files',()=>{
 const files=['a/mid.ts','a/b/file.ts'];
 const lineCounts=new Map([['a/mid.ts',10],['a/b/file.ts',20]]);
 const node=buildSourceTree(files,lineCounts);
 const html=renderToStaticMarkup(React.createElement(SourceTree,{node,maxLines:20}));
 assert.match(html,/a<\/span>/,'directory a summary label should be visible');
 assert.match(html,/b<\/span>/,'nested directory b summary label should be visible');
 assert.doesNotMatch(html,/a\/b<\/span>/,'a and b should be separate summaries, not compressed');
});

test('file indices are stable and reflect input order despite display sorting',()=>{
 const files=['dir/z.ts','dir/a.ts'];
 const lineCounts=new Map([['dir/z.ts',10],['dir/a.ts',100]]);
 const node=buildSourceTree(files,lineCounts);
 const dir=node.directories.find(d=>d.name==='dir');
 const indexMap=new Map(dir.files.map(f=>[f.name,f.index]));
 assert.equal(indexMap.get('z.ts'),0,'z.ts was first in input');
 assert.equal(indexMap.get('a.ts'),1,'a.ts was second in input');
 const html=renderToStaticMarkup(React.createElement(SourceTree,{node,maxLines:100}));
 assert.ok(html.includes('1'),'badge for index 0');
 assert.ok(html.includes('2'),'badge for index 1');
});

test('background share is relative to maxLines for this design',()=>{
 const files=['dir/big.ts','dir/small.ts'];
 const lineCounts=new Map([['dir/big.ts',100],['dir/small.ts',25]]);
 const node=buildSourceTree(files,lineCounts);
 const html=renderToStaticMarkup(React.createElement(SourceTree,{node,maxLines:100}));
 assert.match(html,/--source-share:100%/);
 assert.match(html,/--source-share:25%/);
});

test('maxLines=0 produces 0% background for all files',()=>{
 const files=['dir/file.ts'];
 const lineCounts=new Map([['dir/file.ts',10]]);
 const node=buildSourceTree(files,lineCounts);
 const html=renderToStaticMarkup(React.createElement(SourceTree,{node,maxLines:0}));
 assert.match(html,/--source-share:0%/);
});

test('empty root node renders just children without fabricated wrapper',()=>{
 const node=buildSourceTree([],new Map());
 const html=renderToStaticMarkup(React.createElement(SourceTree,{node,maxLines:0}));
 assert.ok(html.includes('source-tree-children'));
 assert.doesNotMatch(html,/source-tree-directory/,'root should not render as directory');
});

test('equal line count tie-break uses stable name sort',()=>{
 const files=['dir/b.ts','dir/a.ts'];
 const lineCounts=new Map([['dir/b.ts',10],['dir/a.ts',10]]);
 const node=buildSourceTree(files,lineCounts);
 const dir=node.directories.find(d=>d.name==='dir');
 const fileNames=dir.files.map(f=>f.name);
 assert.deepEqual(fileNames,['a.ts','b.ts'],'equal lines should sort by name');
});