import test from "node:test";
import assert from "node:assert/strict";
import {createRequire} from "node:module";
const {buildTestTree}=createRequire(import.meta.url)("../../../src/ProjectDocuments/loadWorkspaceDocs.cjs");
test("测试目录按层级统计通过数量且保留无测试接口",()=>{
 const tree=buildTestTree({phases:[]},[{name:"Any",file:"env.md",markdown:"## Environment Verification\n| Test | Action | Expected evidence | Result |\n| --- | --- | --- | --- |\n| E1 | open | ready | - [x] |",parts:{phases:[],domains:[{name:"Service",implMarkdown:"",interfaces:[{sig:"run()",phases:[{rows:[{title:"one",status:"fail",in:"input",out:"output"},{title:"two",status:"pass"}]}]},{sig:"empty()",phases:[]}]}]}}]);
 assert.equal(tree.total,3);assert.equal(tree.passed,2);
 assert.equal(tree.children[0].children[0].total,2);
 assert.equal(tree.children[0].children[0].children[1].total,0);
 assert.deepEqual(tree.children[0].children[0].children[0].focus,{envName:"Any",domain:"Service",interface:"run()"});
});
