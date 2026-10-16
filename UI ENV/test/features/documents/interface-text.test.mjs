import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import fs from 'node:fs';
import {renderToStaticMarkup} from 'react-dom/server';
import {InterfaceExplanation} from '../../../src/Documents/components/InterfaceExplanation.tsx';
test('interface pane renders the complete README as Markdown',()=>{
 const html=renderToStaticMarkup(React.createElement(InterfaceExplanation,{iface:{sig:'read()',markdown:'# read()\n\n**读取说明**\n\n- 返回数据'}}));
 for(const text of ['<h1>read()</h1>','<strong>读取说明</strong>','<li>返回数据</li>'])assert.ok(html.includes(text));
 const styles=fs.readFileSync(new URL('../../../src/Documents/documents.css',import.meta.url),'utf8');
 assert.match(styles,/\.interface-explanation \.markdown-content h1\s*\{\s*display:\s*block/);
 assert.doesNotMatch(html,/<pre class="interface-text"/);
 assert.doesNotMatch(html,/<svg|segmentation|服务端尚未|diagram/);
});
