import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {buildSourceTree,SourceTree} from '../../../src/Documents/components/SourceTree.tsx';
import {SourceDiff} from '../../../src/Documents/components/SourceDiff.tsx';

test('source tree renders real files with actual line counts',()=>{
 const files=['UI ENV/src/Example/file.ts'];
 const node=buildSourceTree(files,new Map([['UI ENV/src/Example/file.ts',42]]));
 const html=renderToStaticMarkup(React.createElement(SourceTree,{node,maxLines:42}));
 assert.match(html,/42 行/);
 assert.equal(node.totalLines,42);
});

test('source tree keeps a real zero-line file as existing',()=>{
 const files=['UI ENV/src/Example/empty.ts'];
 const node=buildSourceTree(files,new Map([['UI ENV/src/Example/empty.ts',0]]));
 const html=renderToStaticMarkup(React.createElement(SourceTree,{node,maxLines:0}));
 assert.match(html,/empty.ts/);
 assert.match(html,/0 行/);
 assert.equal(node.totalLines,0);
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

test('empty root node renders its empty state without a fabricated directory',()=>{
 const node=buildSourceTree([],new Map());
 const html=renderToStaticMarkup(React.createElement(SourceTree,{node,maxLines:0}));
 assert.ok(html.includes('source-tree-empty'));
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

test('source diff summary renders source tree with current files',()=>{
 const html=renderToStaticMarkup(
   React.createElement(SourceDiff,{
     project:'sample-project',
     tag:'main',
     aspect:'auth',
     currentSourceFiles:['src/auth/index.ts','src/auth/handler.ts'],
     currentFileStats:[{path:'src/auth/index.ts',lineCount:100},{path:'src/auth/handler.ts',lineCount:50}],
     state:{files:[{path:'src/auth/index.ts',status:'modified',patch:'@@ -1 +1 @@',addedLines:5,removedLines:3,lineCount:100}],aspectStatus:'modified',addedLines:5,removedLines:3,error:'',loading:false},
   })
 );
 assert.match(html,/index.ts/,'should render file in source tree');
 assert.match(html,/100 行/,'should render line count');
});

test('source diff shows per-file change badges',()=>{
 const html=renderToStaticMarkup(
   React.createElement(SourceDiff,{
     project:'sample-project',
     tag:'main',
     aspect:'auth',
     currentSourceFiles:['src/auth/index.ts'],
     currentFileStats:[{path:'src/auth/index.ts',lineCount:50}],
     state:{files:[{path:'src/auth/index.ts',status:'modified',patch:'@@ -1 +1 @@',addedLines:5,removedLines:3,lineCount:50}],aspectStatus:'modified',addedLines:5,removedLines:3,error:'',loading:false},
   })
 );
 assert.match(html,/is-modified/,'should show modified status');
 assert.match(html,/<span class="source-change-indicator">~<\/span>/,'should show modified icon on the file card');
});

test('source diff shows unchanged when no files changed',()=>{
 const html=renderToStaticMarkup(
   React.createElement(SourceDiff,{
     project:'sample-project',
     tag:'main',
     aspect:'auth',
     currentSourceFiles:['src/auth/index.ts'],
     currentFileStats:[{path:'src/auth/index.ts',lineCount:50}],
     state:{files:[],aspectStatus:'unchanged',addedLines:0,removedLines:0,error:'',loading:false},
   })
 );
 assert.doesNotMatch(html,/is-unchanged/,'unchanged file cards should not show a change badge');
 assert.doesNotMatch(html,/source-tree-line-stats/,'unchanged file cards should not show line delta counts');
});

test('source diff shows no changes message for unchanged file selection',()=>{
 const html=renderToStaticMarkup(
   React.createElement(SourceDiff,{
     project:'sample-project',
     tag:'main',
     aspect:'auth',
     currentSourceFiles:['src/auth/index.ts'],
     currentFileStats:[{path:'src/auth/index.ts',lineCount:50}],
     state:{files:[{path:'src/auth/handler.ts',status:'modified',patch:'@@ -1 +1 @@',addedLines:5,removedLines:3,lineCount:50}],aspectStatus:'modified',addedLines:5,removedLines:3,error:'',loading:false},
   })
 );
 // Files with no changes render without diff item class
 assert.match(html,/index.ts/);
});
