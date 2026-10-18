/** 动画等待结束即释放取消监听，避免长流程累计已完成的监听。 */
export function waitForAnimation(ms: number, signal?: AbortSignal): Promise<void> {
 return new Promise(resolve => {
  if (signal?.aborted) { resolve(); return; }
  const finish = () => {
   clearTimeout(timer);
   signal?.removeEventListener("abort", finish);
   resolve();
  };
  const timer = setTimeout(finish, ms);
  signal?.addEventListener("abort", finish, {once:true});
 });
}

/** Shared frame lifecycle; drawing and easing remain with the caller. */
export function animateFrames(ms: number, signal: AbortSignal,
  draw: (progress: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) { resolve(); return; }
    let frame = 0;
    const start = performance.now();
    const finish = (error?: unknown) => {
      cancelAnimationFrame(frame);
      signal.removeEventListener("abort", onAbort);
      if (error) reject(error); else resolve();
    };
    const onAbort = () => finish();
    const tick = (now: number) => {
      if (signal.aborted) return;
      const progress = Math.min(1, (now - start) / ms);
      try { draw(progress); } catch (error) { finish(error); return; }
      if (progress < 1) frame = requestAnimationFrame(tick);
      else finish();
    };
    try { draw(0); } catch (error) { finish(error); return; }
    signal.addEventListener("abort", onAbort, { once: true });
    frame = requestAnimationFrame(tick);
  });
}

/** Layout settling uses the same cancellation lifecycle as playback. */
export function waitForFrames(count: number, signal: AbortSignal): Promise<void> {
 return new Promise(resolve => {
  if (signal.aborted) { resolve(); return; }
  let frame = 0;
  const finish = () => {
   cancelAnimationFrame(frame);
   signal.removeEventListener("abort", finish);
   resolve();
  };
  const tick = () => {
   if (--count <= 0) finish();
   else frame = requestAnimationFrame(tick);
  };
  signal.addEventListener("abort", finish, {once:true});
  frame = requestAnimationFrame(tick);
 });
}

/** Finish and cancellation share cleanup; no completed fill animation remains. */
export function settleAnimation(animation: Animation, signal: AbortSignal): Promise<void> {
 return new Promise(resolve => {
  let settled = false;
  const finish = () => {
   if (settled) return;
   settled = true;
   signal.removeEventListener("abort", finish);
   animation.removeEventListener("finish", finish);
   animation.removeEventListener("cancel", finish);
   animation.cancel();
   resolve();
  };
  signal.addEventListener("abort", finish, {once:true});
  animation.addEventListener("finish", finish, {once:true});
  animation.addEventListener("cancel", finish, {once:true});
  if (signal.aborted || animation.playState === "finished" || animation.playState === "idle") finish();
 });
}

export function prefersReducedMotion(): boolean {
 if (typeof window === "undefined") return false;
 return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
