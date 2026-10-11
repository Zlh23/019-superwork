import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildTourSteps } from '../../../src/Diagram/pathSpark.ts';
globalThis.CSS ||= { escape: s => s };
const attrs = data => ({getAttribute:n=>data[n]??null,hasAttribute:n=>data[n]!=null});
function fixture(tree, reversed=false) {
  const messages=[['m0',100,300,200],['m1',300,100,80]].map(([id,x1,x2,y])=>{
    const line=attrs({x1:String(x1),x2:String(x2),y1:String(y),stroke:'#fff','marker-end':'url(#arrow)'});
    return {...attrs({'data-kind':'message','data-id':id,'data-path-id':'p','data-from':x1===100?'A':'B','data-to':x2===100?'A':'B','data-message-kind':'call','data-self-loop':'false'}),querySelector:q=>q==='line'?line:null,querySelectorAll:()=>[line]};
  });
  const edges=[{...attrs({'data-stay-id':'s0','data-path-id':'p','data-kind':'timeline-lit','data-path-seq':'999',x:'98',width:'4',y:'20',height:'50',fill:'#fff'}),closest:()=>attrs({'data-actor':'A'})}];
  return { messages, svg:{getAttribute:n=>n==='data-execution-tree'&&tree?JSON.stringify(tree):null,
    querySelectorAll:q=>q.includes('timeline-lit')?edges:q.includes('data-kind="message"')?(reversed?[...messages].reverse():messages):q==='[data-id]'?messages:q==='[data-kind], [data-id]'?[...messages,...edges]:[],
    querySelector:q=>attrs({x:q.includes('data-actor="A"')?'98':'298',width:'4'})}};
}
const tree=children=>({kind:'sequence',id:'execution',children:[{kind:'sequence',id:'path',pathId:'p',children}]});
const messageOrder=steps=>steps.filter(s=>s.kind==='move'&&s.el?.getAttribute('data-id')).map(s=>s.el.getAttribute('data-id'));
test('lead 严格使用 Backend children 顺序，即使 Y 和 DOM 顺序相反',()=>{
  const {svg}=fixture(tree([{kind:'message',id:'m0'},{kind:'message',id:'m1'}]),true);
  assert.deepEqual(messageOrder(buildTourSteps(svg,'p')),['m0','m1']);
});
test('改变 Backend 树就改变播放顺序，不从画面重建',()=>{
  const {svg}=fixture(tree([{kind:'message',id:'m1'},{kind:'message',id:'m0'}]));
  assert.deepEqual(messageOrder(buildTourSteps(svg,'p')),['m1','m0']);
});
test('没有执行树就不播放，即使 DOM 有完整消息和激活段',()=>{
  assert.deepEqual(buildTourSteps(fixture(null).svg,'p'),[]);
});
test('嵌套 Interface invocation 保留 Backend 指定的顺序',()=>{
  const {svg}=fixture(tree([{kind:'message',id:'m0'},{kind:'sequence',id:'call:B',callSiteId:'B',children:[{kind:'message',id:'m1'}]}]));
  assert.deepEqual(messageOrder(buildTourSteps(svg,'p')),['m0','m1']);
});
test('仅 Backend 明确 parallel 才产出并行分枝',()=>{
  const {svg}=fixture(tree([{kind:'parallel',id:'par',children:[{kind:'sequence',id:'a',children:[{kind:'message',id:'m0'}]},{kind:'sequence',id:'b',children:[{kind:'message',id:'m1'}]}]}]));
  const steps=buildTourSteps(svg,'p');
  assert.equal(steps[0].kind,'fork');
  assert.deepEqual(steps[0].branches.map(messageOrder),[['m0'],['m1']]);
});
test('choice 的已选臂由 Backend selectedChildId 决定',()=>{
  const {svg}=fixture(tree([{kind:'choice',id:'choice',selectedChildId:'b',children:[{kind:'sequence',id:'a',children:[{kind:'message',id:'m0'}]},{kind:'sequence',id:'b',children:[{kind:'message',id:'m1'}]}]}]));
  assert.deepEqual(buildTourSteps(svg,'p')[0].branches.map(messageOrder),[['m1']]);
});
test('stay 只在树指定位置播放，不使用 seq 或几何推断消息',()=>{
  const {svg}=fixture(tree([{kind:'message',id:'m1'},{kind:'stay',id:'s0'},{kind:'message',id:'m0'}]));
  const steps=buildTourSteps(svg,'p');
  assert.equal(steps[1].el.getAttribute('data-stay-id'),'s0');
  assert.deepEqual(messageOrder(steps),['m1','m0']);
});
test('decorative SVG paths do not turn a compiled call into a self-loop',()=>{
  const {svg,messages}=fixture(tree([{kind:'message',id:'m0'}]));
  const previous=messages[0].querySelector;
  messages[0].querySelector=q=>q==='path'?{getBBox:()=>({x:0,y:0,width:20,height:20})}:previous(q);
  assert.equal(buildTourSteps(svg,'p')[0].kind,'move');
});
test('compiled self-loop plays as pulse independently of drawn shape',()=>{
  const {svg,messages}=fixture(tree([{kind:'message',id:'m0'}]));
  const previous=messages[0].getAttribute;
  messages[0].getAttribute=name=>name==='data-self-loop'?'true':previous(name);
  messages[0].getBBox=()=>({x:100,y:200,width:20,height:20});
  assert.equal(buildTourSteps(svg,'p')[0].kind,'pulse');
});

test('morph text cannot create a missing execution path',()=>{
  const {svg,messages}=fixture(tree([{kind:'message',id:'m0'}]));
  const previous=messages[0].getAttribute;
  messages[0].getAttribute=name=>name==='data-path-id'?null:name==='data-morph-base'?'m\x1fp\x1f_':previous(name);
  assert.deepEqual(buildTourSteps(svg,'p'),[]);
});

test('replaying the same scene reuses execution steps without DOM scans or reparsing',()=>{
  const {svg}=fixture(tree([{kind:'message',id:'m0'},{kind:'stay',id:'s0'}]));
  let scans=0;
  let reads=0;
  const query=svg.querySelectorAll;
  const attribute=svg.getAttribute;
  svg.querySelectorAll=q=>{scans++;return query(q);};
  svg.getAttribute=n=>{if(n==='data-execution-tree')reads++;return attribute(n);};
  const first=buildTourSteps(svg,'p');
  const initialScans=scans;
  assert.equal(buildTourSteps(svg,'p'),first);
  assert.equal(scans,initialScans);
  assert.equal(reads,1);
});
