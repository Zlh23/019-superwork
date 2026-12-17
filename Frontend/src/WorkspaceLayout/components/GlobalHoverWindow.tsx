"use client";

import { useEffect } from "react";
import { runHoverProxyAction } from "../../shared/hoverProxyActions";

const HOVER_WINDOW_ID = "global-hover-window";
const SHOW_DELAY_MS = 450;
const HIDE_DELAY_MS = 800;

function migrateTitle(element: HTMLElement) {
  const title = element.getAttribute("title");
  if (title === null || !title.trim()) return;
  element.dataset.hoverWindow = title;
  element.removeAttribute("title");
}

export function GlobalHoverWindow() {
  useEffect(() => {
    const windowElement = document.createElement("div");
    windowElement.id = HOVER_WINDOW_ID;
    windowElement.className = "global-hover-window";
    windowElement.setAttribute("role", "tooltip");
    windowElement.hidden = true;
    document.body.append(windowElement);

    let activeElement: HTMLElement | null = null;
    let previousDescription: string | null = null;
    let showTimer = 0;
    let pinTimer = 0;
    let hideTimer = 0;
    let pointerX = 0;
    let pointerY = 0;
    let pinned = false;

    const clearTimer = (timer: number) => { if (timer) window.clearTimeout(timer); };
    const inHoverWindowRegion = (target: EventTarget | null) => target instanceof Node && windowElement.contains(target);
    const inTriggerRegion = (target: EventTarget | null) => Boolean(activeElement && target instanceof Node && activeElement.contains(target));
    const isActiveRegion = (target: EventTarget | null) => inHoverWindowRegion(target) || inTriggerRegion(target);

    const positionHoverWindow = (x: number, y: number) => {
      const margin = 10;
      const gap = 12;
      const bounds = windowElement.getBoundingClientRect();
      const left = Math.min(Math.max(margin, x + gap), window.innerWidth - bounds.width - margin);
      const top = y + gap + bounds.height <= window.innerHeight - margin
        ? y + gap
        : Math.max(margin, y - bounds.height - gap);
      windowElement.style.left = `${left}px`;
      windowElement.style.top = `${top}px`;
    };

    const hideHoverWindow = () => {
      clearTimer(showTimer); showTimer = 0;
      clearTimer(pinTimer); pinTimer = 0;
      clearTimer(hideTimer); hideTimer = 0;
      if (activeElement && previousDescription !== null) {
        if (previousDescription) activeElement.setAttribute("aria-describedby", previousDescription);
        else activeElement.removeAttribute("aria-describedby");
      }
      activeElement = null;
      previousDescription = null;
      pinned = false;
      windowElement.hidden = true;
      windowElement.classList.remove("is-rich");
      windowElement.style.removeProperty("--domain-accent");
      windowElement.replaceChildren();
    };

    const fillHoverWindow = (element: HTMLElement) => {
      const contentId = element.dataset.hoverContentId;
      if (contentId) {
        const source = document.getElementById(contentId);
        if (source) {
          const domainAccent = source.style.getPropertyValue("--domain-accent");
          if (domainAccent) windowElement.style.setProperty("--domain-accent", domainAccent);
          else windowElement.style.removeProperty("--domain-accent");
          const content = Array.from(source.childNodes, node => node.cloneNode(true));
          content.forEach(node => {
            if (node instanceof Element) {
              node.removeAttribute("data-hover-window");
              node.querySelectorAll("[data-hover-window]").forEach(child => child.removeAttribute("data-hover-window"));
            }
          });
          windowElement.replaceChildren(...content);
          windowElement.querySelectorAll<HTMLElement>("[data-hover-proxy-key]").forEach(proxy => {
            let activated = false;
            const activate = (event: Event) => {
              if (activated) return;
              const path = proxy.dataset.hoverProxyKey;
              const domainId = proxy.dataset.hoverProxyDomain;
              if (!path || !domainId) return;
              if (!runHoverProxyAction(domainId, path)) return;
              activated = true;
              event.preventDefault();
            };
            proxy.addEventListener("pointerdown", activate);
            proxy.addEventListener("click", activate);
          });
          windowElement.classList.add("is-rich");
          return true;
        }
      }
      const message = element.dataset.hoverWindow;
      if (!message) return false;
      windowElement.style.removeProperty("--domain-accent");
      windowElement.textContent = message;
      windowElement.classList.remove("is-rich");
      return true;
    };

    const scheduleHide = () => {
      clearTimer(hideTimer);
      hideTimer = window.setTimeout(() => {
        hideTimer = 0;
        if (!isActiveRegion(document.elementFromPoint(pointerX, pointerY))) hideHoverWindow();
      }, HIDE_DELAY_MS);
    };

    const showFor = (element: HTMLElement, x: number, y: number, fromPointer: boolean) => {
      if (!element.dataset.hoverWindow && !element.dataset.hoverContentId) return;
      clearTimer(hideTimer); hideTimer = 0;
      if (activeElement === element) {
        if (fromPointer) { pointerX = x; pointerY = y; }
        return;
      }

      hideHoverWindow();
      activeElement = element;
      pointerX = x;
      pointerY = y;
      previousDescription = element.getAttribute("aria-describedby");
      element.setAttribute("aria-describedby", [previousDescription, HOVER_WINDOW_ID].filter(Boolean).join(" "));
      showTimer = window.setTimeout(() => {
        showTimer = 0;
        if (activeElement !== element || !fillHoverWindow(element)) return;
        windowElement.hidden = false;
        pinned = windowElement.classList.contains("is-rich");
        positionHoverWindow(pointerX, pointerY);
      }, SHOW_DELAY_MS);
    };

    const findHoverTrigger = (target: EventTarget | null) => {
      if (!(target instanceof Element)) return null;
      return target.closest<HTMLElement>("[data-hover-window], [data-hover-content-id]");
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
      pointerX = event.clientX;
      pointerY = event.clientY;
      if (inHoverWindowRegion(event.target)) {
        clearTimer(hideTimer); hideTimer = 0;
        clearTimer(pinTimer); pinTimer = 0;
        if (!windowElement.hidden) pinned = true;
        return;
      }
      const element = findHoverTrigger(event.target);
      if (element) showFor(element, event.clientX, event.clientY, true);
      else if (isActiveRegion(event.target)) { clearTimer(hideTimer); hideTimer = 0; }
    };
    const onPointerOut = (event: PointerEvent) => {
      pointerX = event.clientX;
      pointerY = event.clientY;
      if (!activeElement || !isActiveRegion(event.target)) return;
      if (pinned && inHoverWindowRegion(event.target) && !inHoverWindowRegion(event.relatedTarget)) {
        hideHoverWindow();
        return;
      }
      if (isActiveRegion(event.relatedTarget)) return;
      clearTimer(pinTimer); pinTimer = 0;
      scheduleHide();
    };
    const onPointerMove = (event: PointerEvent) => {
      pointerX = event.clientX;
      pointerY = event.clientY;
    };
    const onFocusIn = (event: FocusEvent) => {
      const element = findHoverTrigger(event.target);
      if (!element) return;
      const bounds = element.getBoundingClientRect();
      showFor(element, bounds.left + Math.min(bounds.width / 2, 120), bounds.bottom, false);
    };
    const onFocusOut = (event: FocusEvent) => {
      if (!activeElement || findHoverTrigger(event.target) !== activeElement) return;
      if (windowElement.classList.contains("is-rich")) return;
      const trigger = activeElement;
      window.setTimeout(() => {
        if (activeElement !== trigger) return;
        const focused = document.activeElement;
        if (focused instanceof Node && (trigger.contains(focused) || windowElement.contains(focused))) return;
        hideHoverWindow();
      }, 0);
    };
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") hideHoverWindow(); };
    const onWindowBlur = () => hideHoverWindow();

    document.addEventListener("pointerover", onPointerOver);
    document.addEventListener("pointermove", onPointerMove);
    document.addEventListener("pointerout", onPointerOut);
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", onFocusOut);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("blur", onWindowBlur);

    return () => {
      hideHoverWindow();
      observer.disconnect();
      document.removeEventListener("pointerover", onPointerOver);
      document.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("pointerout", onPointerOut);
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", onFocusOut);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("blur", onWindowBlur);
      windowElement.remove();
    };
  }, []);

  return null;
}
