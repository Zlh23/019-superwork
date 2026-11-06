"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef, type HTMLAttributes, type ReactNode, type UIEvent } from "react";

type Props = Omit<HTMLAttributes<HTMLDivElement>, "children" | "className" | "onScroll" | "ref"> & {
  children: ReactNode;
  className?: string;
  viewportClassName?: string;
  onScroll?: (event: UIEvent<HTMLDivElement>) => void;
};

export const ScrollFadeViewport = forwardRef<HTMLDivElement, Props>(function ScrollFadeViewport(
  { children, className = "", viewportClassName = "", onScroll, ...viewportProps },
  forwardedRef,
) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const regionRef = useRef<HTMLDivElement>(null);

  useImperativeHandle(forwardedRef, () => viewportRef.current as HTMLDivElement, []);

  useEffect(() => {
    const viewport = viewportRef.current;
    const region = regionRef.current;
    if (!viewport || !region) return;

    let frame = 0;
    const update = () => {
      frame = 0;
      const maxTop = viewport.scrollHeight - viewport.clientHeight;
      const canScroll = maxTop > 1 && /auto|scroll/.test(getComputedStyle(viewport).overflowY);
      region.dataset.edgeTop = String(canScroll && viewport.scrollTop > 1);
      region.dataset.edgeBottom = String(canScroll && viewport.scrollTop < maxTop - 1);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    const resize = new ResizeObserver(schedule);
    resize.observe(viewport);
    const observeContent = (node: Node) => {
      if (node instanceof Element) {
        resize.observe(node);
        node.querySelectorAll("*").forEach(element => resize.observe(element));
      }
    };
    for (const child of viewport.children) observeContent(child);
    const mutation = new MutationObserver(records => {
      for (const record of records) record.addedNodes.forEach(observeContent);
      schedule();
    });
    mutation.observe(viewport, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["class", "hidden", "style"] });
    viewport.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", schedule);
    update();

    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      mutation.disconnect();
      viewport.removeEventListener("scroll", update);
      window.removeEventListener("resize", schedule);
    };
  }, []);

  return <div ref={regionRef} className={`project-plan-scroll-region ${className}`.trim()} data-edge-top="false" data-edge-bottom="false">
    <div
      {...viewportProps}
      ref={viewportRef}
      className={`project-plan-scroll-region__viewport ${viewportClassName}`.trim()}
      onScroll={event => {
        onScroll?.(event);
      }}
    >{children}</div>
    <span className="project-plan-scroll-region__edge project-plan-scroll-region__edge--top" aria-hidden="true" />
    <span className="project-plan-scroll-region__edge project-plan-scroll-region__edge--bottom" aria-hidden="true" />
  </div>;
});
