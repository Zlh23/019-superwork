import test from 'node:test';
import assert from 'node:assert/strict';
import { animateFrames } from '../src/Diagram/animationWait.ts';

for (const cancel of [false, true]) test(`animation frames release resources on ${cancel ? 'cancel' : 'finish'}`, async () => {
  const oldRequest = globalThis.requestAnimationFrame;
  const oldCancel = globalThis.cancelAnimationFrame;
  const frames = new Map();
  let id = 0;
  globalThis.requestAnimationFrame = callback => { frames.set(++id, callback); return id; };
  globalThis.cancelAnimationFrame = frame => frames.delete(frame);
  const controller = new AbortController();
  const signal = controller.signal;
  const listeners = new Set();
  const add = signal.addEventListener.bind(signal);
  const remove = signal.removeEventListener.bind(signal);
  signal.addEventListener = (type, callback, options) => { listeners.add(callback); add(type, callback, options); };
  signal.removeEventListener = (type, callback) => { listeners.delete(callback); remove(type, callback); };
  try {
    const progress = [];
    const result = animateFrames(100, signal, value => progress.push(value));
    assert.deepEqual(progress, [0]);
    if (cancel) controller.abort();
    else {
      const [frame, callback] = frames.entries().next().value;
      frames.delete(frame);
      callback(performance.now() + 200);
      assert.equal(progress.at(-1), 1);
    }
    await result;
    assert.equal(frames.size, 0);
    assert.equal(listeners.size, 0);
  } finally {
    globalThis.requestAnimationFrame = oldRequest;
    globalThis.cancelAnimationFrame = oldCancel;
  }
});
