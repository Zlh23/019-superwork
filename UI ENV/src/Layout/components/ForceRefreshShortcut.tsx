"use client";

import { useEffect } from "react";

export function ForceRefreshShortcut() {
  useEffect(() => {
    const refresh = (event: KeyboardEvent) => {
      if (event.key !== "F5") return;
      event.preventDefault();
      window.location.reload();
    };

    window.addEventListener("keydown", refresh);
    return () => window.removeEventListener("keydown", refresh);
  }, []);

  return null;
}
