import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import fs from 'node:fs';
import {renderToStaticMarkup} from 'react-dom/server';
import {InterfaceExplanation,interfaceContract} from '../../../src/Documents/components/InterfaceExplanation.tsx';
test('interface pane renders the complete README as Markdown',()=>{
 const html=renderToStaticMarkup(React.createElement(InterfaceExplanation,{iface:{sig:'read()',markdown:'# read()\n\n**读取说明**\n\n- 返回数据'}}));
 for(const text of ['<h1>read()</h1>','<strong>读取说明</strong>','<li>返回数据</li>'])assert.ok(html.includes(text));
 const styles=fs.readFileSync(new URL('../../../src/Documents/documents.css',import.meta.url),'utf8');
 assert.match(styles,/\.interface-explanation \.markdown-content h1\s*\{\s*display:\s*block/);
 assert.doesNotMatch(html,/<pre class="interface-text"/);
 assert.doesNotMatch(html,/<svg|segmentation|服务端尚未|diagram/);
});
test('HTTP interface cards parse unwrapped route headings and show their documented contract',()=>{
 const contract=interfaceContract({sig:'GET /api/project?name={project}',markdown:'# GET /api/project?name={project}\n\nReads project snapshot.'});
 assert.deepEqual(contract.inputs,[{name:'name',type:'string'}]);
 assert.deepEqual(contract.outputs,[{name:'response',type:'ProjectSnapshotDTO | ErrorResponse'}]);
});
test('Skill interface cards use the Skill name and render its declared input and output',()=>{
 const iface={sig:'alpha-workspace-intake',markdown:'## Interface\n\n**Name:** `alpha-workspace-intake`\n\n**Input:** User request, constraints, and selected project.\n\n**Output:** A confirmed intent brief with acceptance criteria.'};
 const contract=interfaceContract(iface);
 assert.equal(contract.title,'alpha-workspace-intake');
 assert.deepEqual(contract.inputs,[{name:'request',type:'Skill input',description:'User request, constraints, and selected project.'}]);
 assert.deepEqual(contract.outputs,[{name:'result',type:'Skill result',description:'A confirmed intent brief with acceptance criteria.'}]);
});
