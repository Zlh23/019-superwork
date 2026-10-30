"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

export function DiagnosticsConsolePanel({ errors, warnings }: { errors: string[]; warnings: string[] }) {
  const summaryRef = useRef<HTMLElement>(null);
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState({ top: 0, right: 0 });
  const count = errors.length + warnings.length;

  useLayoutEffect(() => {
    if (!open) return;
    const updatePosition = () => {
      const rect = summaryRef.current?.getBoundingClientRect();
      if (!rect) return;
      const width = Math.min(520, window.innerWidth - 32);
      const maxRight = Math.max(8, window.innerWidth - width - 8);
      const maxHeight = Math.min(520, window.innerHeight * 0.55);
      setPosition({
        top: Math.max(8, Math.min(rect.bottom + 6, window.innerHeight - maxHeight - 8)),
        right: Math.min(maxRight, Math.max(8, window.innerWidth - rect.right)),
      });
    };
    updatePosition();
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [open]);

  const popover = open && typeof document !== "undefined" ? createPortal(
    <div id="workbench-diagnostics-content" className="workbench-problems-popover" style={{ top: position.top, right: position.right }} role="region" aria-label="警告详情" aria-live="polite">
      {!errors.length && !warnings.length ? <p className="workbench-diagnostics-empty">无警告，无报错</p> : <ul>
        {errors.map((error, index) => <li className="workbench-diagnostic-error" key={`error:${index}`}><span>错误</span>{error}</li>)}
        {warnings.map((warning, index) => <li className="workbench-diagnostic-warning" key={`warning:${index}`}><span>警告</span>{warning}</li>)}
      </ul>}
    </div>, document.body) : null;

  return <details className="workbench-problems-disclosure" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary ref={summaryRef} aria-label={`查看警告与错误，共 ${count} 条`} aria-controls="workbench-diagnostics-content" aria-live="polite">
      <span>警告</span><span className="workbench-diagnostics-count">{count}</span>
    </summary>
    {popover}
  </details>;
}
