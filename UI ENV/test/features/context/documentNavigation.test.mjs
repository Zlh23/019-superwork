import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveDocumentNavigation} from '../../../src/Context/documentNavigation.ts';
const environments=[{name:'UI ENV',parts:{domains:[{name:'Layout',interfaces:[]},{name:'Context',interfaces:[{sig:'startWorkspace()'}]}]}},{name:'Agent ENV',parts:{domains:[{name:'Agent',interfaces:[{sig:'Plan() → Plan'}]}]}}];
test('文档视图直接投影持久化 Focus，不被默认 Domain 覆盖',()=>{
 const focus={envName:'UI ENV',domain:'Context',interface:'interface startWorkspace()',internalFile:'__document__:project-context',rev:3};
 assert.deepEqual(resolveDocumentNavigation(environments,focus),{activeName:'UI ENV',sectionId:'Context',ifaceSig:'startWorkspace()',designTab:'__document__:project-context'});
 assert.equal(focus.rev,3);
});
test('Environment 或 Domain 级 Focus 不制造 Interface 激活',()=>{
 assert.deepEqual(resolveDocumentNavigation(environments,{envName:'Agent ENV',rev:1}),{activeName:'Agent ENV',sectionId:'Agent',ifaceSig:'',designTab:''});
 assert.equal(resolveDocumentNavigation(environments,{envName:'Agent ENV',domain:'Agent',rev:1}).ifaceSig,'');
});
test('空项目和失效路径有阅读回退，但不会把旧子身份附到新 Domain',()=>{
 assert.deepEqual(resolveDocumentNavigation([],null),{activeName:'',sectionId:'',ifaceSig:'',designTab:''});
 assert.deepEqual(resolveDocumentNavigation(environments,{envName:'UI ENV',domain:'Gone',interface:'Plan()',internalFile:'old',rev:1}),{activeName:'UI ENV',sectionId:'Layout',ifaceSig:'',designTab:''});
});
