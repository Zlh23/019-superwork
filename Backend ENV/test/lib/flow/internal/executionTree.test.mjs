import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {buildExecutionTree}=require('../../../../src/Compiler/flow/internal/executionTree.cjs');
const {loadProjectSource}=require('../../../../src/ProjectDocuments/loadProjectSource.cjs');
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
  const source=loadProjectSource('./_docs');const ir=Flow.parseFlow(source);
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

test('execution tree consumes compiled element identities', () => {
  const result = buildExecutionTree({sequenceModel:{rows:[
    {kind:'message',message:{id:'request:custom',from:'A',to:'B'}},
    {kind:'note',note:{id:'interface:custom',actors:['B'],text:'interface work'}},
    {kind:'switch',decision:{id:'decision:custom'}},
  ]}});
  assert.deepEqual(leaves(result).map(n=>n.id), ['request:custom','interface:custom','decision:custom']);
});

test('expansion membership includes nested returns but excludes adjacent independent calls', () => {
  const {projectExpansionMembership} = require('../../../../src/Compiler/flow/internal/executionTree.cjs');
  const callStructure={nodes:{root:{parentId:null},step:{parentId:'root'},nested:{parentId:'step'},other:{parentId:null}}};
  const rows=[
    {kind:'message',message:{id:'request',callSiteId:'step'},executionScope:{callSites:['root']}},
    {kind:'message',message:{id:'nested-return'},executionScope:{callSiteId:'nested'}},
    {kind:'message',message:{id:'root-return'},executionScope:{callSiteId:'root'}},
    {kind:'message',message:{id:'unrelated'},executionScope:{callSiteId:'other'}},
  ];
  assert.deepEqual(projectExpansionMembership({sequenceModel:{rows},callStructure,rootCallSiteId:'root',steps:[{stepId:'step'}]}),{
    messageIds:['request','nested-return','root-return'],stepMessageIds:{step:['request','nested-return']}
  });
});

test('Plan compatibility AST links its request and return to the resolved cross op without mutating FlowIR', () => {
  const ir=Flow.parseFlow(loadProjectSource('./_docs'));
  const before=JSON.stringify(ir);
  const target={envName:'Agent ENV',domain:'Agent',interface:'Plan'};
  const compile=()=>Flow.emitGraph(ir,new Set(['Plan']),null,new Set(),target);
  const first=compile();
  const step=first.interfaceExpansion.steps.find(step=>step.text.startsWith('Mcp.cross('));
  assert.ok(step);
  const messages=first.sequenceModel.rows.filter(row=>row.kind==='message');
  const requestReturn=messages.filter(row=>row.message.callSiteId===step.stepId);
  assert.deepEqual(first.interfaceExpansion.membership.stepMessageIds[step.stepId],requestReturn.map(row=>row.message.id));
  assert.ok(requestReturn.length >= 4, '跨 Gateway、Workspace 与编译链路的调用消息都应属于同一请求步骤');
  assert.deepEqual(compile().interfaceExpansion.membership,first.interfaceExpansion.membership);
  assert.equal(JSON.stringify(ir),before,'投影不能把运行标记写回源FlowIR');
});

test('real document expansion matches repeated body text to distinct op identities', () => {
  const docs=require('../../../../src/ProjectDocuments/loadWorkspaceDocs.cjs').loadWorkspaceDocs('./_docs');
  const ir=Flow.parseFlow(loadProjectSource('./_docs'));
  require('../../../../src/Workspace/prepareWorkspaceModel.cjs').prepareWorkspaceModel('./_docs',docs,ir);
  for (const env of docs.environments) for (const domain of env.parts.domains) for (const iface of domain.interfaces) {
    const out=Flow.emitGraph(ir,new Set(['Plan']),null,new Set(),{envName:env.name,domain:domain.name,interface:iface.sig,steps:iface.steps||[]});
    assert.equal(out.interfaceExpansion.segmentation.ok,true,env.name+'/'+domain.name+'/'+iface.sig+': '+out.interfaceExpansion.segmentation.errors.join(';'));
    const ids=out.interfaceExpansion.steps.map(step=>step.stepId);
    assert.equal(new Set(ids).size,ids.length);
  }
});
