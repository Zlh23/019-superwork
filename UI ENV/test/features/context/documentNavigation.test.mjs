import test from 'node:test';
import assert from 'node:assert/strict';
import {interfaceSignature,resolveDocumentNavigation} from '../../../src/Context/documentNavigation.ts';
const environments=[{name:'UI ENV',parts:{domains:[{name:'Layout',documents:[]},{name:'Context',documents:[{path:'project-context',reading:{featureGroups:[{title:'Interface',features:[{summary:'startWorkspace()',descriptionMarkdown:''}]}]}}]}]}},{name:'Backend ENV',parts:{domains:[{name:'Workspace',documents:[{path:'workspace',reading:{featureGroups:[{title:'Interface',features:[{summary:'loadProject() → Plan',descriptionMarkdown:''}]}]}}]}]}}];
test('文档视图直接投影持久化 Focus，不被默认 Domain 覆盖',()=>{
 const focus={envName:'UI ENV',domain:'Context',interface:'interface startWorkspace()',internalFile:'__document__:project-context',rev:3};
 assert.deepEqual(resolveDocumentNavigation(environments,focus),{activeName:'UI ENV',sectionId:'Context',ifaceSig:'startWorkspace()',designTab:'__document__:project-context'});
 assert.equal(focus.rev,3);
});
test('Environment 或 Domain 级 Focus 不制造 Interface 激活',()=>{
 assert.deepEqual(resolveDocumentNavigation(environments,{envName:'Backend ENV',rev:1}),{activeName:'Backend ENV',sectionId:'Workspace',ifaceSig:'',designTab:''});
 assert.equal(resolveDocumentNavigation(environments,{envName:'Backend ENV',domain:'Workspace',rev:1}).ifaceSig,'');
});
test('同名重载接口通过完整签名恢复 Focus',()=>{
 const overloaded=[{name:'Backend ENV',parts:{domains:[{name:'Workspace',documents:[{path:'workspace',reading:{featureGroups:[{title:'Interface',features:[{summary:'read(value: string)',descriptionMarkdown:''},{summary:'read(value: number)',descriptionMarkdown:''}]}]}}]}]}}];
 assert.equal(resolveDocumentNavigation(overloaded,{envName:'Backend ENV',domain:'Workspace',internalFile:'__document__:workspace',interface:'read(value: number)',rev:2}).ifaceSig,'read(value: number)');
});
test('签名比较不合并字符串字面量内部的空格',()=>{
 const overloaded=[{name:'Backend ENV',parts:{domains:[{name:'Workspace',documents:[{path:'workspace',reading:{featureGroups:[{title:'Interface',features:[{summary:'read(value: "a b")',descriptionMarkdown:''},{summary:'read(value: "a  b")',descriptionMarkdown:''}]}]}}]}]}}];
 assert.equal(interfaceSignature('method read(value: "a b")'),'read(value: "a b")');
 assert.equal(resolveDocumentNavigation(overloaded,{envName:'Backend ENV',domain:'Workspace',internalFile:'__document__:workspace',interface:'read(value: "a  b")',rev:3}).ifaceSig,'read(value: "a  b")');
});
test('空项目和失效路径有阅读回退，但不会把旧子身份附到新 Domain',()=>{
 assert.deepEqual(resolveDocumentNavigation([],null),{activeName:'',sectionId:'',ifaceSig:'',designTab:''});
 assert.deepEqual(resolveDocumentNavigation(environments,{envName:'UI ENV',domain:'Gone',interface:'loadProject()',internalFile:'old',rev:1}),{activeName:'UI ENV',sectionId:'Layout',ifaceSig:'',designTab:''});
});
