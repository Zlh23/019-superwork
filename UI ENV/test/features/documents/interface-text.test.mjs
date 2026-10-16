import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {InterfaceExplanation} from '../../../src/Documents/components/InterfaceExplanation.tsx';
test('interfaces retain signatures, descriptions and literal pseudocode without diagram prerequisites',()=>{
 const html=renderToStaticMarkup(React.createElement(InterfaceExplanation,{iface:{sig:'read()',desc:'读取说明',pseudo:'$ 读取\nreturn data'}}));
 for(const text of ['read()','读取说明','$ 读取','return data'])assert.ok(html.includes(text));
 assert.doesNotMatch(html,/<svg|segmentation|服务端尚未|diagram/);
});
