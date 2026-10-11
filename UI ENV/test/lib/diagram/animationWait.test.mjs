import test from "node:test";
import assert from "node:assert/strict";
import {waitForAnimation, waitForFrames, settleAnimation} from "../../../src/Diagram/animationWait.ts";
function trackedSignal() {
 const controller=new AbortController(); const signal=controller.signal;
 let active=0;
 const add=signal.addEventListener.bind(signal), remove=signal.removeEventListener.bind(signal);
 signal.addEventListener=(...args)=>{active++; return add(...args);};
 signal.removeEventListener=(...args)=>{active--; return remove(...args);};
 return {controller,signal,count:()=>active};
}
test("已完成动画等待不累计取消监听",async()=>{
 const t=trackedSignal();
 for(let i=0;i<3;i++) await waitForAnimation(1,t.signal);
 assert.equal(t.count(),0);
});
test("取消立即完成等待并释放监听",async()=>{
 const t=trackedSignal();const waiting=waitForAnimation(60000,t.signal);
 assert.equal(t.count(),1);t.controller.abort();await waiting;assert.equal(t.count(),0);
});
test("预先取消不注册监听或定时器",async()=>{
 const t=trackedSignal();t.controller.abort();await waitForAnimation(60000,t.signal);assert.equal(t.count(),0);
});

test("帧等待取消只释放所属图的资源，其他图继续", async () => {
 const oldRequest=globalThis.requestAnimationFrame, oldCancel=globalThis.cancelAnimationFrame;
 const frames=new Map();let id=0;
 globalThis.requestAnimationFrame=callback=>{frames.set(++id,callback);return id;};
 globalThis.cancelAnimationFrame=id=>frames.delete(id);
 try {
  const a=trackedSignal(), b=trackedSignal();
  const first=waitForFrames(3,a.signal), second=waitForFrames(2,b.signal);
  a.controller.abort();await first;
  assert.equal(a.count(),0);assert.equal(frames.size,1);
  for(let n=0;n<2;n++) {const current=[...frames];frames.clear();for(const [,callback] of current) callback();}
  await second;assert.equal(b.count(),0);assert.equal(frames.size,0);
 } finally {globalThis.requestAnimationFrame=oldRequest;globalThis.cancelAnimationFrame=oldCancel;}
});

for (const reason of ['finish','cancel','abort','already-aborted']) test(`Web Animation ${reason} releases fill and listeners`,async()=>{
 const t=trackedSignal();const animation=new EventTarget();
 const listeners=new Set();let cancelled=0;
 const add=animation.addEventListener.bind(animation),remove=animation.removeEventListener.bind(animation);
 animation.addEventListener=(kind,...args)=>{listeners.add(kind);add(kind,...args);};
 animation.removeEventListener=(kind,...args)=>{listeners.delete(kind);remove(kind,...args);};
 animation.playState='running';animation.cancel=()=>{cancelled++;animation.playState='idle';};
 if(reason==='already-aborted')t.controller.abort();
 const waiting=settleAnimation(animation,t.signal);
 if(reason==='abort')t.controller.abort();
 else if(reason!=='already-aborted')animation.dispatchEvent(new Event(reason));
 await waiting;assert.equal(t.count(),0);assert.equal(listeners.size,0);assert.equal(cancelled,1);
});
