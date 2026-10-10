import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {buildExecutionTree}=require('../../../../src/Compiler/flow/internal/executionTree.cjs');
const {loadProjectSource}=require('../../../../src/Compiler/loadProjectSource.cjs');
const Flow=require('../../../../src/Compiler/flow/internal/index.cjs');
const leaves=n=>n.children?n.children.flatMap(leaves):[n];
const groups=n=>n.children?[n,...n.children.flatMap(groups)]:[];
test('执行树保留显式 callSite 嵌套、步骤和编译时消息顺序',()=>{
  const cs={nodes:{a:{id:'a',kind:'callSite',domain:'A',interface:'main',parentId:null},op:{id:'op',kind:'call',parentId:'a'},b:{id:'b',kind:'callSite',domain:'B',interface:'sub',parentId:'op'}}};
  const scope=id=>({stage:'Run',eventKey:'Run|A.Begin',callSiteId:id});
  const result=buildExecutionTree({callStructure:cs,sequenceModel:{rows:[{kind:'execution-step',step:{id:'step0',text:'prepare'},executionScope:scope('a')},{kind:'message',message:{from:'A',to:'B'},executionScope:scope('a')},{kind:'note',note:{actors:['B'],text:'interface sub'},executionScope:scope('b')},{kind:'message',message:{from:'B',to:'A'},executionScope:scope('a')}]}});
  const a=groups(result).find(n=>n.callSiteId==='a');
  assert.equal(a.children[2].callSiteId,'b');
  assert.deepEqual(leaves(result).map(n=>n.id),['step0','msg-0','note-0','msg-1']);
});
test('choice 和 parallel 由编译作用域明确区分，不能靠布局判断',()=>{
  const rows=['choice','parallel'].flatMap((kind,index)=>[0,1].map(arm=>({kind:'message',message:{from:'A',to:'B'},executionScope:{stage:'Run',eventKey:'Run|A.Begin',branches:[{id:'b'+index,kind,armId:'b'+index+':'+arm,atSiteId:null}]}})));
  const result=buildExecutionTree({sequenceModel:{rows}});
  assert.deepEqual(result.children[0].children.map(n=>n.kind),['choice','parallel']);
  assert.deepEqual(result.children[0].children.map(n=>n.children.length),[2,2]);
});
test('实际 Stage / Event / 折叠 / Interface 展开的树完整覆盖可见消息且顺序不变',()=>{
  const source=loadProjectSource('./docs');const ir=Flow.parseFlow(source);
  const scenarios=[['Start',null],['End',null],...(ir.handlerGroups.find(g=>g.stage==='Update').tabs.map(t=>['Update',t.id]))];
  for(const [stage,event] of scenarios) for(const folded of [false,true]) {
    const out=Flow.emitGraph(ir,new Set([stage]),event?new Set([event]):null,folded?new Set(['Backend ENV']):new Set(),!folded&&stage==='Update'?{envName:'Backend ENV',domain:'Compiler',interface:'loadProject'}:null);
    const actual=leaves(out.executionTree).filter(n=>n.kind==='message').map(n=>n.id);
    const expected=out.sequenceModel.rows.filter(r=>r.kind==='message').map((_,i)=>'msg-'+i);
    assert.deepEqual(actual,expected,stage+'/'+event+'/'+folded);
    const stayIds=leaves(out.executionTree).filter(n=>n.kind==='stay').map(n=>n.id);
    assert.equal(new Set(stayIds).size,stayIds.length);
    assert.deepEqual([...stayIds].sort(),out.stayEdges.map(e=>e.id).sort());
  }
});
