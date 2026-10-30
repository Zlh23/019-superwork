"use client";

import { useEffect } from "react";

const TOOLTIP_ID = "global-hover-tooltip";
const SHOW_DELAY_MS = 100;

function migrateTitle(element: HTMLElement) {
  const title = element.getAttribute("title");
  if (title === null || !title.trim()) return;
  element.dataset.hoverTooltip = title;
  element.removeAttribute("title");
}

export function GlobalHoverTooltip() {
  useEffect(() => {
    const tooltip = document.createElement("div");
    tooltip.id = TOOLTIP_ID;
    tooltip.className = "global-hover-tooltip";
    tooltip.setAttribute("role", "tooltip");
    tooltip.hidden = true;
    document.body.append(tooltip);

    let activeElement: HTMLElement | null = null;
    let previousDescription: string | null = null;
    let showTimer = 0;
    let pointerX = 0;
    let pointerY = 0;
    let pointerActive = false;

    const clearTimer = () => {
      if (showTimer) window.clearTimeout(showTimer);
      showTimer = 0;
    };

    const positionTooltip = (x: number, y: number) => {
      const margin = 10;
      const gap = 14;
      const bounds = tooltip.getBoundingClientRect();
      const left = Math.min(Math.max(margin, x + gap), window.innerWidth - bounds.width - margin);
      const top = y + gap + bounds.height <= window.innerHeight - margin
        ? y + gap
        : Math.max(margin, y - bounds.height - gap);
      tooltip.style.left = `${left}px`;
      tooltip.style.top = `${top}px`;
    };

    const hideTooltip = () => {
      clearTimer();
      if (activeElement && previousDescription !== null) {
        if (previousDescription) activeElement.setAttribute("aria-describedby", previousDescription);
        else activeElement.removeAttribute("aria-describedby");
      }
      activeElement = null;
      previousDescription = null;
      pointerActive = false;
      tooltip.hidden = true;
    };

    const showFor = (element: HTMLElement, x: number, y: number, fromPointer: boolean) => {
      const message = element.dataset.hoverTooltip;
      if (!message) return;
      if (activeElement === element) {
        if (fromPointer) {
          pointerX = x;
          pointerY = y;
          pointerActive = true;
          if (!tooltip.hidden) positionTooltip(x, y);
        }
        return;
      }

      hideTooltip();
      activeElement = element;
      pointerActive = fromPointer;
      pointerX = x;
      pointerY = y;
      previousDescription = element.getAttribute("aria-describedby");
      const describedBy = [previousDescription, TOOLTIP_ID].filter(Boolean).join(" ");
      element.setAttribute("aria-describedby", describedBy);

      clearTimer();
      showTimer = window.setTimeout(() => {
        if (activeElement !== element) return;
        tooltip.textContent = message;
        tooltip.hidden = false;
        positionTooltip(pointerX || x, pointerY || y);
      }, SHOW_DELAY_MS);
    };

    const findTooltipElement = (target: EventTarget | null) => {
      if (!(target instanceof Element)) return null;
      return target.closest<HTMLElement>("[data-hover-tooltip]");
    };

    const migrateSubtree = (node: Node) => {
      if (!(node instanceof Element)) return;
      if (node instanceof HTMLElement) migrateTitle(node);
      node.querySelectorAll<HTMLElement>("[title]").forEach(migrateTitle);
    };

    document.querySelectorAll<HTMLElement>("[title]").forEach(migrateTitle);
    const observer = new MutationObserver(records => {
      for (const record of records) {
        if (record.type === "attributes" && record.target instanceof HTMLElement) migrateTitle(record.target);
        else record.addedNodes.forEach(migrateSubtree);
      }
    });
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["title"] });

    const onPointerOver = (event: PointerEvent) => {
      const element = findTooltipElement(event.target);
      if (element) showFor(element, event.clientX, event.clientY, true);
    };
    const onPointerMove = (event: PointerEvent) => {
      if (!pointerActive || !activeElement) return;
      pointerX = event.clientX;
      pointerY = event.clientY;
      if (!tooltip.hidden) positionTooltip(pointerX, pointerY);
    };
    const onPointerOut = (event: PointerEvent) => {
      if (!activeElement || !(event.target instanceof Node)) return;
      const related = event.relatedTarget;
      if (related instanceof Node && activeElement.contains(related)) return;
      if (findTooltipElement(event.target) === activeElement) hideTooltip();
    };
    const onFocusIn = (event: FocusEvent) => {
      const element = findTooltipElement(event.target);
      if (!element) return;
      const bounds = element.getBoundingClientRect();
      showFor(element, bounds.left + Math.min(bounds.width / 2, 120), bounds.bottom, false);
    };
    const onFocusOut = (event: FocusEvent) => {
      if (!activeElement) return;
      const related = event.relatedTarget;
      if (related instanceof Node && activeElement.contains(related)) return;
      if (findTooltipElement(event.target) === activeElement) hideTooltip();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") hideTooltip();
    };
    const onWindowBlur = () => hideTooltip();

    document.addEventListener("pointerover", onPointerOver);
    document.addEventListener("pointermove", onPointerMove);
    document.addEventListener("pointerout", onPointerOut);
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", onFocusOut);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("blur", onWindowBlur);

    return () => {
      hideTooltip();
      observer.disconnect();
      document.removeEventListener("pointerover", onPointerOver);
      document.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("pointerout", onPointerOut);
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", onFocusOut);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("blur", onWindowBlur);
      tooltip.remove();
    };
  }, []);

  return null;
}
