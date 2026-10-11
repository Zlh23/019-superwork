import test from 'node:test';
import assert from 'node:assert/strict';
import { updateOverlay } from '../../../../src/Diagram/scene/render/overlayNodes.ts';
class Node {
  constructor(tag,attrs={}) {this.tagName=tag;this.attrs={...attrs};this.children=[];this.parent=null;this.textContent='';}
  get attributes(){return Object.entries(this.attrs).map(([name,value])=>({name,value}));}
  getAttribute(key){return this.attrs[key]??null;}
  hasAttribute(key){return key in this.attrs;}
  setAttribute(key,value){this.attrs[key]=value;}
  removeAttribute(key){delete this.attrs[key];}
  appendChild(node){node.remove();node.parent=this;this.children.push(node);return node;}
  remove(){if(this.parent){this.parent.children=this.parent.children.filter(node=>node!==this);this.parent=null;}}
}
test('resize updates an existing IO curve and preserves its animation target',()=>{
 const old=new Node('svg'),curve=old.appendChild(new Node('path',{'data-kind':'stage-io-curve','data-id':'return',d:'old',style:'opacity:0.5'}));
 const next=new Node('svg'),replacement=next.appendChild(new Node('path',{'data-kind':'stage-io-curve','data-id':'return',d:'new'}));
 const mapping=updateOverlay(old,next);
 assert.equal(old.children[0],curve);
 assert.equal(mapping.get(replacement),curve);
 assert.equal(curve.getAttribute('d'),'new');
 assert.equal(curve.getAttribute('style'),'opacity:0.5');
});
test('obsolete IO identities are removed, new identities are appended once',()=>{
 const old=new Node('svg');old.appendChild(new Node('path',{'data-id':'obsolete'}));
 const next=new Node('svg');const current=next.appendChild(new Node('path',{'data-id':'current'}));
 updateOverlay(old,next);
 assert.deepEqual(old.children,[current]);
});
