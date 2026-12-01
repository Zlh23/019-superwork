"use client";

import {useEffect, type RefObject} from "react";
import type {WorkspaceFocus} from "./focusModel";

export function useFocusPresentation(rootRef: RefObject<HTMLDivElement | null>, focus: WorkspaceFocus | null) {
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const applyFocus = () => {
      for (const element of root.querySelectorAll<HTMLElement | SVGElement>(
        "[data-env], [data-domain], [data-interface]",
      )) {
        const environmentScope = element.closest<HTMLElement | SVGElement>("[data-env]");
        const domainScope = element.closest<HTMLElement | SVGElement>("[data-domain]");
        const envName = element.getAttribute("data-env") || environmentScope?.getAttribute("data-env") || "";
        const domain = element.getAttribute("data-domain") || domainScope?.getAttribute("data-domain") || "";
        const interfaceId = element.getAttribute("data-interface") || "";
        const muted = Boolean(
          focus && (
            (envName && envName !== focus.envName) ||
            (envName === focus.envName && focus.domain && domain && domain !== focus.domain) ||
            (envName === focus.envName && domain === focus.domain && focus.interface && interfaceId && interfaceId !== focus.interface)
          )
        );
        if (muted) element.setAttribute("data-focus-muted", "1");
        else element.removeAttribute("data-focus-muted");
      }
    };
    applyFocus();
    const observer = new MutationObserver(applyFocus);
    observer.observe(root, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [rootRef, focus]);

}
