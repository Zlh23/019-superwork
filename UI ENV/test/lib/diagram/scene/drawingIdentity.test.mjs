import test from 'node:test';
import assert from 'node:assert/strict';
import { stampAllElements } from '../../../../src/Diagram/scene/render/element.ts';
const node=(id)=>({attrs:{'data-kind':'note','data-id':id},getAttribute(key){return this.attrs[key]??null;},setAttribute(key,value){this.attrs[key]=value;},removeAttribute(key){delete this.attrs[key];}});
const part=(id)=>({kind:'note',bindingId:id,identity:`call-site:${id}`,role:'morph',envId:'Browser'});
test('same interface at different call sites binds distinct backend drawing identities',()=>{
  const a=node('first'),b=node('second');
  stampAllElements({querySelectorAll:()=>[a,b]},[part('first'),part('second')]);
  assert.equal(a.attrs['data-drawing-id'],'call-site:first');
  assert.equal(b.attrs['data-drawing-id'],'call-site:second');
  assert.equal(a.attrs['data-env'],'Browser');
});
test('missing and duplicate drawing bindings fail instead of pairing by array order',()=>{
  assert.throws(()=>stampAllElements({querySelectorAll:()=>[node('unknown')]},[]),/未声明/);
  assert.throws(()=>stampAllElements({querySelectorAll:()=>[node('first'),node('first')]},[part('first')]),/重复/);
});
