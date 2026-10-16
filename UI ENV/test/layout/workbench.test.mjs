import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {DocumentWorkbench} from '../../src/Layout/components/DocumentWorkbench.tsx';
import {clampMainSplit,clampDocumentSplit,splitRatioFromDividerCenter} from '../../src/Layout/layoutSettings.ts';
test('Alpha 1.1 renders document and interface panes without graph or agent chrome',()=>{
 const html=renderToStaticMarkup(React.createElement(DocumentWorkbench,{initialProjects:[]}));
 for(const text of ['Alpha 1.1','Environment 和 Domain 内容','Aspect 内容','aria-label="接口"'])assert.ok(html.includes(text));
 assert.doesNotMatch(html,/STAGES|CONTROL|Annotations|项目检查|StageMap|Agent/);
 assert.equal((html.match(/role="separator"/g)||[]).length,2);
});
test('remaining divider ratios clamp finite values and retain the center-based drag formula',()=>{
 assert.equal(clampMainSplit(1),.85);assert.equal(clampDocumentSplit(-1),.25);assert.equal(clampMainSplit(NaN),.72);
 assert.equal(splitRatioFromDividerCenter(500,1000),.5);
});
