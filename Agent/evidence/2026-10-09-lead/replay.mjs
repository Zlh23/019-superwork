import fs from 'node:fs';
import assert from 'node:assert/strict';
import {buildTourSteps} from '/home/zlh/projects/010-my-ai-workspace/UI ENV/src/Diagram/pathSpark.ts';
globalThis.CSS={escape:s=>s};
const root='/home/zlh/projects/010-my-ai-workspace/Agent/evidence/2026-10-09-lead/';
const traces={};
for(const stage of ['Start','Update']){
 const d=JSON.parse(fs.readFileSync(root+stage+'-dom.json','utf8'));
 const element=a=>({getAttribute:n=>a?.[n]??null,hasAttribute:n=>a?.[n]!=null});
 const msgs=d.messages.map(m=>({...element(m.attrs),querySelector:q=>q==='line'?element(m.lines[0]):null,querySelectorAll:()=>m.lines.map(element)}));
 const edges=d.edges.map(e=>({...element(e.attrs),closest:()=>element({'data-actor':e.actor})}));
 const notes=d.notes.map(n=>({...element(n.attrs),querySelector:()=>element(n.rect)}));
 const svg={querySelectorAll:q=>q.includes('timeline-lit')?edges:q.includes('data-kind="message"')?msgs:q.includes('data-kind="note"')?notes:[],querySelector:q=>{const id=/data-actor="([^"]+)"/.exec(q)?.[1]; const a=d.actors.find(a=>a.actor===id);return a?element(a.attrs):null;}};
 const paths=[...new Set(d.edges.map(e=>e.attrs['data-path-id']))];
 const flatten=s=>s.flatMap(x=>x.kind==='fork'?flatten(x.branches.flat()):[x]);
 const moves=paths.flatMap(p=>flatten(buildTourSteps(svg,p))).filter(s=>s.kind==='move'&&msgs.includes(s.el));
 const ids=moves.map(s=>s.el.getAttribute('data-id'));
 assert.deepEqual(ids,d.messages.map(m=>m.attrs['data-id']));
 for(const m of d.messages){
  const cx=id=>{const a=d.actors.find(a=>a.actor===id)?.attrs;return Number(a.x)+Number(a.width)/2;};
  const line=m.lines.find(l=>l['marker-end']);
  assert.equal(Math.sign(Number(line.x2)-Number(line.x1)),Math.sign(cx(m.attrs['data-to'])-cx(m.attrs['data-from'])));
 }
 traces[stage]=moves.map(s=>({id:s.el.getAttribute('data-id'),from:s.el.getAttribute('data-from'),to:s.el.getAttribute('data-to'),x0:s.x0,x1:s.x1,y:s.y0}));
}
fs.writeFileSync(root+'lead-trace.json',JSON.stringify(traces,null,2));
console.log(JSON.stringify(traces,null,2));
