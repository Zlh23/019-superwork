"use client";

import { useEffect, type RefObject } from "react";

const VERTICAL_FADE_PX = 32;
const HORIZONTAL_FADE_PX = 18;
const SCROLLABLE = /auto|scroll/;

export function useWorkbenchScrollEdges(rootRef: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    const tracked = new Set<HTMLElement>();
    let frame = 0;
    const resize = new ResizeObserver(entries => {
      for (const entry of entries) update(entry.target as HTMLElement);
    });

    const update = (element: HTMLElement) => {
      const maxTop = element.scrollHeight - element.clientHeight;
      const maxLeft = element.scrollWidth - element.clientWidth;
      const style = getComputedStyle(element);
      const edges = {
        top: SCROLLABLE.test(style.overflowY) && maxTop > 1 && element.scrollTop > 1,
        bottom: SCROLLABLE.test(style.overflowY) && maxTop > 1 && element.scrollTop < maxTop - 1,
        left: SCROLLABLE.test(style.overflowX) && maxLeft > 1 && element.scrollLeft > 1,
        right: SCROLLABLE.test(style.overflowX) && maxLeft > 1 && element.scrollLeft < maxLeft - 1,
      };

      for (const [edge, visible] of Object.entries(edges)) {
        const size = edge === "top" || edge === "bottom" ? VERTICAL_FADE_PX : HORIZONTAL_FADE_PX;
        const value = visible ? `${size}px` : "0px";
        if (element.style.getPropertyValue(`--scroll-fade-${edge}`) !== value) {
          element.style.setProperty(`--scroll-fade-${edge}`, value);
        }
      }
    };

    const scan = () => {
      frame = 0;
      const candidates = new Set<HTMLElement>();
      for (const element of root.querySelectorAll<HTMLElement>("*")) {
        if (element.closest(".project-plan-scroll-region")) continue;
        const style = getComputedStyle(element);
        if (SCROLLABLE.test(`${style.overflowX} ${style.overflowY}`)) candidates.add(element);
      }

      for (const element of tracked) {
        if (candidates.has(element)) continue;
        resize.unobserve(element);
        element.removeAttribute("data-scroll-edges");
        for (const edge of ["top", "bottom", "left", "right"]) element.style.removeProperty(`--scroll-fade-${edge}`);
        tracked.delete(element);
      }
      for (const element of candidates) {
        if (!tracked.has(element)) {
          tracked.add(element);
          element.setAttribute("data-scroll-edges", "");
          resize.observe(element);
        }
        update(element);
      }
    };

    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(scan);
    };
    const mutation = new MutationObserver(schedule);
    mutation.observe(root, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["class", "hidden"] });
    const scroll = (event: Event) => {
      if (event.target instanceof HTMLElement && tracked.has(event.target)) update(event.target);
    };
    root.addEventListener("scroll", scroll, true);
    root.addEventListener("toggle", schedule, true);
    scan();

    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      mutation.disconnect();
      root.removeEventListener("scroll", scroll, true);
      root.removeEventListener("toggle", schedule, true);
      for (const element of tracked) {
        element.removeAttribute("data-scroll-edges");
        for (const edge of ["top", "bottom", "left", "right"]) element.style.removeProperty(`--scroll-fade-${edge}`);
      }
    };
  }, [rootRef]);
}
