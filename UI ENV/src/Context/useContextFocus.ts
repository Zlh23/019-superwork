"use client";

import {useEffect, type RefObject} from "react";
import type {WorkspaceFocus} from "./model";
import {interfaceSignature} from "./documentNavigation";

export function useContextFocus(rootRef: RefObject<HTMLDivElement | null>, focus: WorkspaceFocus | null) {
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const applyFocus = () => {
      for (const element of root.querySelectorAll<HTMLElement | SVGElement>(
        "[data-env], [data-domain], [data-internal-file], [data-interface]",
      )) {
        const envName = element.getAttribute("data-env") || "";
        const domain = element.getAttribute("data-domain") || "";
        const internalFile = element.getAttribute("data-internal-file") || "";
        const iface = element.getAttribute("data-interface") || "";
        const muted = Boolean(
          focus && (
            (envName && envName !== focus.envName) ||
            (envName === focus.envName && focus.domain && domain && domain !== focus.domain) ||
            (domain === focus.domain && focus.internalFile && internalFile && internalFile !== focus.internalFile) ||
            (envName === focus.envName && domain === focus.domain && focus.interface && iface && interfaceSignature(iface) !== interfaceSignature(focus.interface))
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
